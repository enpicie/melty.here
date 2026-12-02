/**
 * The contract rules (src/shared/events.ts), the page rules (src/events.ts), the invite
 * request (src/invite.ts) and the page's markup (src/Events.tsx). Opening a modal and the
 * keyboard are checked in the browser.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FIXTURE_INVITES, fixtureEvents } from "../dev/fixture.ts";
import { EventDetails, EventsView, pageTitle, RegionBand, type EventsLoad } from "../src/Events.tsx";
import { dateBlock, fetchEvents, formatDates, isOver, LoadError, proximityLine, regionEvents, whenLine } from "../src/events.ts";
import { gameFromPath, pathForGame } from "../src/games.ts";
import type { Game } from "../src/shared/events.ts";
import { InviteError, requestInvite } from "../src/invite.ts";
import { cleanEvent, discordInviteCode } from "../src/shared/events.ts";

// A visitor behind UTC, so a UTC date is never right by accident.
const ZONE = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "America/Chicago";
});
afterAll(() => {
  if (ZONE === undefined) delete process.env.TZ;
  else process.env.TZ = ZONE;
});
afterEach(() => vi.unstubAllGlobals());

const NOW = Date.parse("2026-12-01T18:00:00Z");
const events = fixtureEvents(NOW);
const byId = (id: string) => events.find((event) => event.id === id)!;

const dated = (extra: Record<string, unknown> = {}) => ({
  id: "abc123",
  game: "aacc",
  type: "major",
  region: "emea",
  name: "Example",
  start_at: "2027-03-14T15:00:00Z",
  end_at: "2027-03-16T23:00:00Z",
  event_url: "https://www.start.gg/tournament/example",
  ...extra,
});

describe("cleanEvent", () => {
  it("keeps every fixture event, unchanged on a second pass", () => {
    for (const event of events) {
      const once = cleanEvent(event);
      expect(once).not.toBeNull();
      expect(cleanEvent(once)).toEqual(once);
    }
  });

  it("leaves out unknown games, types and regions, and bad ids", () => {
    expect(cleanEvent(dated({ game: "melty" }))).toBeNull();
    expect(cleanEvent(dated({ type: "weekly" }))).toBeNull();
    expect(cleanEvent(dated({ region: "mars" }))).toBeNull();
    expect(cleanEvent(dated({ id: "has space" }))).toBeNull();
    expect(cleanEvent(dated({ id: undefined }))).toBeNull();
  });

  it("needs a start time and event link on every dated type, and a frequency on a series", () => {
    for (const type of ["online", "major", "regional"]) {
      expect(cleanEvent(dated({ type }))).not.toBeNull();
      expect(cleanEvent(dated({ type, start_at: undefined }))).toBeNull();
      expect(cleanEvent(dated({ type, event_url: undefined }))).toBeNull();
    }
    expect(cleanEvent({ id: "s1", game: "tl", type: "series", region: "asia", name: "S" })).toBeNull();
    const series = cleanEvent({ id: "s1", game: "tl", type: "series", region: "asia", name: "S", frequency: "Weekly", start_at: "2027-01-01T00:00:00Z" });
    expect(series).toEqual({ id: "s1", game: "tl", type: "series", region: "asia", name: "S", frequency: "Weekly" });
  });

  it("never lets a Discord invite through as a community link", () => {
    for (const url of ["https://discord.gg/abc", "https://discord.com/invite/abc", "https://discordapp.com/invite/abc"]) {
      expect(cleanEvent(dated({ community_url: url }))?.community_url).toBeUndefined();
    }
    expect(cleanEvent(dated({ community_url: "https://challonge.com/communities/x" }))?.community_url).toBe("https://challonge.com/communities/x");
  });

  it("keeps only a literal true discord flag, and drops unlisted fields and bad links", () => {
    expect(cleanEvent(dated({ discord: true }))?.discord).toBe(true);
    expect(cleanEvent(dated({ discord: "https://discord.gg/abc" }))).not.toHaveProperty("discord");
    const event = cleanEvent(dated({ PK: "ORG#d1", invite: "https://discord.gg/x", event_url: "https://www.start.gg/tournament/ok", icon_url: "https://evil.example/x.png" }));
    expect(event).not.toHaveProperty("PK");
    expect(event).not.toHaveProperty("invite");
    expect(event).not.toHaveProperty("icon_url");
    expect(cleanEvent(dated({ event_url: "http://www.start.gg/tournament/x" }))).toBeNull();
  });
});

describe("discordInviteCode", () => {
  it("reads the invite forms and nothing else", () => {
    expect(discordInviteCode("https://discord.gg/abc-1")).toBe("abc-1");
    expect(discordInviteCode("https://discord.com/invite/abc")).toBe("abc");
    expect(discordInviteCode("https://discord.com/users/123")).toBeNull();
    expect(discordInviteCode("https://start.gg/discord.gg/abc")).toBeNull();
  });
});

describe("regionEvents", () => {
  it("fills each slot with the soonest event of its type that isn't over", () => {
    const na = regionEvents(events, "north-america", null, NOW);
    expect(na.nextMajor?.id).toBe("maj001");
    expect(na.nextOnline?.id).toBe("live01");
    expect(na.nextRegional).toBeUndefined();
    expect(na.series.map((event) => event.id)).toEqual(["ser001"]);
    expect(na.count).toBe(3);
  });

  it("hides a finished event", () => {
    expect(isOver(byId("past01"), NOW)).toBe(true);
    expect(regionEvents(events, "emea", null, NOW).nextMajor).toBeUndefined();
  });

  it("filters by game", () => {
    expect(regionEvents(events, "emea", "tl", NOW).nextRegional?.id).toBe("reg001");
    expect(regionEvents(events, "emea", "aacc", NOW).nextRegional).toBeUndefined();
    expect(regionEvents(events, "emea", "aacc", NOW).series.map((event) => event.id)).toEqual(["ser002"]);
  });

});

describe("game paths", () => {
  it("opens /aacc and /lumina on their own tab, and anything else on AACC", () => {
    expect(gameFromPath("/aacc")).toBe("aacc");
    expect(gameFromPath("/lumina")).toBe("tl");
    expect(gameFromPath("/lumina/")).toBe("tl");
    expect(gameFromPath("/LUMINA")).toBe("tl");
    expect(gameFromPath("/")).toBe("aacc");
    expect(gameFromPath("/tl")).toBe("aacc");
    expect(gameFromPath("/nope/lumina")).toBe("aacc");
  });

  it("writes each game's path back", () => {
    expect(pathForGame("aacc")).toBe("/aacc");
    expect(pathForGame("tl")).toBe("/lumina");
    for (const game of ["aacc", "tl"] as const) expect(gameFromPath(pathForGame(game))).toBe(game);
  });
});

describe("dates, on the visitor's calendar", () => {
  it("writes ranges and the date block in Chicago time", () => {
    expect(formatDates("2027-03-14T15:00:00Z", "2027-03-16T23:00:00Z")).toBe("Mar 14–16, 2027");
    // 02:00 UTC on the 1st is still the 31st in Chicago.
    expect(formatDates("2027-09-01T02:00:00Z")).toBe("Aug 31, 2027");
    expect(dateBlock("2027-08-30T15:00:00Z", "2027-09-01T20:00:00Z")).toEqual({ month: "AUG", day: "30", through: "–SEP 01" });
  });

  it("says how close an event is", () => {
    expect(proximityLine("2026-12-01T20:00:00Z", "2026-12-01")).toBe("Today");
    expect(proximityLine("2026-12-02T20:00:00Z", "2026-12-01")).toBe("Tomorrow");
    expect(proximityLine("2026-12-22T20:00:00Z", "2026-12-01")).toBe("In 3 weeks");
  });

  it("leads the modal line with the type, as meltysite does", () => {
    expect(whenLine(byId("ser001"))).toBe("Series · Every Monday");
    expect(whenLine(cleanEvent(dated())!)).toBe("Major · Mar 14–16, 2027 · Starts 10:00 AM CDT");
  });
});

describe("fetchEvents", () => {
  it("cleans what it downloads", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ events: [dated(), { junk: true }] }), { status: 200 }));
    expect(await fetchEvents()).toHaveLength(1);
  });

  it("turns failures into a LoadError", async () => {
    vi.stubGlobal("fetch", async () => new Response("nope", { status: 503 }));
    await expect(fetchEvents()).rejects.toBeInstanceOf(LoadError);
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ nope: 1 }), { status: 200 }));
    await expect(fetchEvents()).rejects.toBeInstanceOf(LoadError);
  });
});

describe("requestInvite", () => {
  it("returns a Discord invite and refuses anything else", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ url: FIXTURE_INVITES.ser001 }), { status: 200 }));
    expect(await requestInvite("ser001")).toBe(FIXTURE_INVITES.ser001);
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ url: "https://evil.example/" }), { status: 200 }));
    await expect(requestInvite("ser001")).rejects.toBeInstanceOf(InviteError);
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "x" }), { status: 404 }));
    await expect(requestInvite("ser001")).rejects.toBeInstanceOf(InviteError);
  });
});

describe("the page's markup", () => {
  const html = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node);

  const view = (load: EventsLoad, game: Game = "aacc") => html(<EventsView load={load} game={game} onGame={() => {}} now={NOW} onRetry={() => {}} />);

  it("shows one game's page, on North America, with both games linked by path", () => {
    const page = view({ status: "ready", events });
    expect(page).toContain('<a class="navlink" href="/aacc" aria-current="page">AACC</a>');
    expect(page).toContain('<a class="navlink" href="/lumina">Lumina</a>');
    expect(page).toContain(">AACC Events</h1>");
    expect(page).toContain("Next Major");
    expect(page).toContain("Next Online");
    expect(page).toContain("Online Series");
    expect(page).toContain("Example Major 2027");
    // Lumina's events, in any region, aren't in the AACC tab.
    expect(page).not.toContain("Lumina Weekly Example");
  });

  it("shows only that game's events on the Lumina page", () => {
    const page = view({ status: "ready", events }, "tl");
    expect(page).toContain('<a class="navlink" href="/lumina" aria-current="page">Lumina</a>');
    expect(page).toContain(">Lumina Events</h1>");
    expect(page).toContain("No events listed for North America yet.");
    expect(page).not.toContain("Example Major 2027");
  });

  it("titles the page after its game", () => {
    expect(pageTitle("aacc")).toBe("AACC Events · melty.here");
    expect(pageTitle("tl")).toBe("Lumina Events · melty.here");
  });

  it("never puts an invite in the page", () => {
    const page = view({ status: "ready", events });
    for (const invite of Object.values(FIXTURE_INVITES)) expect(page).not.toContain(invite);
    const modal = html(<EventDetails event={byId("ser001")} titleId="t" onClose={() => {}} />);
    expect(modal).toContain(">Discord<");
    expect(modal).not.toContain("discord.gg");
  });

  it("shows a slot's label only when it has an event, and a line for an empty region", () => {
    const band = html(<RegionBand region="asia" name="Asia" shown={regionEvents(events, "asia", "aacc", NOW)} today="2026-12-01" />);
    expect(band).toContain("No events listed for Asia yet.");
    expect(band).not.toContain("Next Major");
  });

  it("shows the error and a retry when loading fails", () => {
    const page = view({ status: "error", message: "boom" });
    expect(page).toContain("Events couldn&#x27;t load.");
    expect(page).toContain("Try again");
  });
});
