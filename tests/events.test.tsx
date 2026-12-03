/**
 * The contract rules (src/shared/events.ts), the conversion from teatime's table
 * (src/shared/publish.ts), the page rules (src/events.ts), the game paths (src/games.ts), the
 * invite request (src/invite.ts) and the page's markup (src/Events.tsx). Opening a modal,
 * the keyboard and the phone layout are checked in the browser.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fixtureItems, fixturePublished } from "../dev/fixture.ts";
import { EventDetails, EventsView, pageTitle, RegionBand, SeriesCard, type EventsLoad } from "../src/Events.tsx";
import { dateBlock, eventLabel, fetchEvents, formatDates, isOver, LoadError, isTournament, nextSeriesStart, proximityLine, regionBands, regionEvents, sortSeries, whenLine } from "../src/events.ts";
import { gameFromPath, pathForGame } from "../src/games.ts";
import { InviteError, requestInvite } from "../src/invite.ts";
import { cleanEvent, discordInviteCode, type Game } from "../src/shared/events.ts";
import { fromItem, publish } from "../src/shared/publish.ts";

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
const published = fixturePublished(NOW);
const events = published.file.events;
const byId = (id: string) => events.find((event) => event.id === id)!;

/** A valid standalone major, as events.json carries it, with `extra` laid over it. */
const major = (extra: Record<string, unknown> = {}) => ({
  id: "abc123",
  kind: "standalone",
  type: "major",
  games: ["aacc"],
  region: "emea",
  name: "Example",
  start_at: "2027-03-14T15:00:00Z",
  end_at: "2027-03-16T23:00:00Z",
  event_url: "https://www.start.gg/tournament/example",
  ...extra,
});
const series = (extra: Record<string, unknown> = {}) => ({ id: "s00001", kind: "series", type: "online", games: ["lumina"], region: "asia", name: "S", frequency: "Weekly", ...extra });

describe("cleanEvent: teatime's kind and type pairs", () => {
  it("keeps the four valid pairs", () => {
    expect(cleanEvent(series())).not.toBeNull();
    for (const type of ["online", "major", "regional"]) expect(cleanEvent(major({ type }))).not.toBeNull();
  });

  it("leaves out any other pair, and a missing kind, never guessing it from the type", () => {
    expect(cleanEvent(series({ type: "major" }))).toBeNull();
    expect(cleanEvent(series({ kind: undefined }))).toBeNull();
    expect(cleanEvent(major({ kind: undefined }))).toBeNull();
    expect(cleanEvent(major({ kind: "weekly" }))).toBeNull();
    expect(cleanEvent(major({ type: "series" }))).toBeNull();
  });

  it("needs a frequency on a series and a start time on a standalone event", () => {
    expect(cleanEvent(series({ frequency: undefined }))).toBeNull();
    expect(cleanEvent(major({ start_at: undefined }))).toBeNull();
    // A standalone event doesn't need an event link (teatime's online events may have none).
    expect(cleanEvent(major({ type: "online", event_url: undefined }))).not.toBeNull();
  });

  it("drops the other kind's fields", () => {
    expect(cleanEvent(series({ start_at: "2027-01-01T00:00:00Z", end_at: "2027-01-02T00:00:00Z" }))).toEqual({ id: "s00001", kind: "series", type: "online", games: ["lumina"], region: "asia", name: "S", frequency: "Weekly" });
    const standalone = cleanEvent(major({ frequency: "Weekly", organizer_name: "Creator", organizer_discord_id: "123456789012345678" }));
    expect(standalone).not.toHaveProperty("frequency");
    expect(standalone).not.toHaveProperty("organizer_name");
    expect(cleanEvent(major({ type: "online", community_url: "https://challonge.com/communities/x" }))).not.toHaveProperty("community_url");
    expect(cleanEvent(major({ community_url: "https://challonge.com/communities/x" }))?.community_url).toBe("https://challonge.com/communities/x");
  });
});

describe("cleanEvent: games", () => {
  it("keeps known codes in a fixed order without repeats, and drops unknown ones", () => {
    expect(cleanEvent(major({ games: ["lumina", "aacc", "lumina"] }))?.games).toEqual(["aacc", "lumina"]);
    expect(cleanEvent(major({ games: ["twilumina", "lumina"] }))?.games).toEqual(["lumina"]);
  });

  it("leaves out a record with no known game, never defaulting to AACC", () => {
    expect(cleanEvent(major({ games: [] }))).toBeNull();
    expect(cleanEvent(major({ games: ["twilumina"] }))).toBeNull();
    expect(cleanEvent(major({ games: undefined }))).toBeNull();
    expect(cleanEvent(major({ games: "aacc" }))).toBeNull();
  });
});

describe("cleanEvent: links and the rest", () => {
  it("never lets a Discord invite through as a link", () => {
    for (const url of ["https://discord.gg/abc", "https://discord.com/invite/abc", "https://discordapp.com/invite/abc"]) {
      expect(cleanEvent(major({ community_url: url }))?.community_url).toBeUndefined();
      expect(cleanEvent(major({ event_url: url }))?.event_url).toBeUndefined();
    }
  });

  it("keeps only a literal true discord flag, and drops unlisted fields and bad links", () => {
    expect(cleanEvent(major({ discord: true }))?.discord).toBe(true);
    expect(cleanEvent(major({ discord: "https://discord.gg/abc" }))).not.toHaveProperty("discord");
    const event = cleanEvent(major({ PK: "ORG#d1", invite: "https://discord.gg/x", icon_url: "https://evil.example/x.png" }));
    expect(event).not.toHaveProperty("PK");
    expect(event).not.toHaveProperty("invite");
    expect(event).not.toHaveProperty("icon_url");
    expect(cleanEvent(major({ event_url: "http://www.start.gg/tournament/x" }))).not.toHaveProperty("event_url");
    expect(cleanEvent(major({ icon_url: "https://images.start.gg/images/x.png" }))?.icon_url).toBe("https://images.start.gg/images/x.png");
  });

  it("keeps images from start.gg and from teatime's CloudFront uploads, and no other host", () => {
    const upload = "https://d3ldhhqrsu14uu.cloudfront.net/events/e0geii/icon-8ea827103a4280fe.png";
    expect(cleanEvent(major({ icon_url: upload, banner_url: upload }))).toMatchObject({ icon_url: upload, banner_url: upload });
    expect(cleanEvent(major({ icon_url: "https://images.start.gg/images/tournament/1/image-x.png" }))?.icon_url).toBe("https://images.start.gg/images/tournament/1/image-x.png");
    for (const bad of [
      "https://d3ldhhqrsu14uu.cloudfront.net/other/icon.png", // outside /events/
      "http://d3ldhhqrsu14uu.cloudfront.net/events/e0geii/icon.png", // not https
      "https://evil.cloudfront.net/events/e0geii/icon.png", // another distribution
      "https://x.d3ldhhqrsu14uu.cloudfront.net/events/e0geii/icon.png", // a subdomain
    ]) expect(cleanEvent(major({ icon_url: bad }))).not.toHaveProperty("icon_url");
  });

  it("gives the same output on a second pass", () => {
    for (const event of events) expect(cleanEvent(event)).toEqual(event);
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

describe("publish: teatime's items to events.json", () => {
  it("publishes the valid sample events and leaves out the invalid ones", () => {
    expect(events.map((event) => event.id).sort()).toEqual(["live01", "maj001", "onl002", "past01", "reg001", "reg002", "reg003", "reg004", "ser001", "ser002", "ser003"]);
    // Pre-migration (no kind, no games), an unknown pair, no dates yet, an unknown game only.
    expect(published.skipped).toBe(4);
  });

  it("leaves out a record with no organizer, and keeps the organizer off standalone events", () => {
    const [frosty] = fixtureItems(NOW).filter((item) => item.event_id === "maj001");
    for (const missing of [{ organizer_discord_id: undefined }, { organizer_name: undefined }, { organizer_name: "  " }, { organizer_discord_id: "not-an-id" }]) {
      expect(publish([{ ...frosty, ...missing }], NOW).file.events).toEqual([]);
    }
    const kept = publish([frosty!], NOW).file.events[0]!;
    expect(kept).not.toHaveProperty("organizer_name");
    // The page's own pass must not reject it for that.
    expect(cleanEvent(kept)).toEqual(kept);
  });

  it("reads only EVENT# items", () => {
    const result = publish([{ PK: "ORG#d1", SK: "PROFILE", name: "x" }, ...fixtureItems(NOW)], NOW);
    expect(result.file.events).toHaveLength(events.length);
    expect(result.skipped).toBe(4);
  });

  it("never lets keys, owner or timestamps out", () => {
    const text = JSON.stringify(published.file);
    for (const field of ["PK", "SK", "owner_id", "event_id", "created_at", "updated_at"]) expect(text).not.toContain(`"${field}"`);
  });

  it("moves Discord invites, from either link, out of the public file", () => {
    expect(published.invites).toEqual({
      live01: "https://discord.gg/example-open",
      reg001: "https://discord.gg/example-lumina",
      ser001: "https://discord.gg/example-monday",
      ser003: "https://discord.com/invite/example-weekly",
    });
    const text = JSON.stringify(published.file);
    for (const invite of Object.values(published.invites)) expect(text).not.toContain(invite);
    expect(byId("live01").discord).toBe(true);
    expect(byId("live01")).not.toHaveProperty("event_url");
    expect(byId("maj001")).not.toHaveProperty("discord");
  });

  it("keeps the community invite when both links are invites, and ignores a stray discord flag", () => {
    const both = fromItem({ SK: "EVENT#x", event_id: "x", event_url: "https://discord.gg/event", community_url: "https://discord.gg/community" });
    expect(both.invite).toBe("https://discord.gg/community");
    expect(both.event).not.toHaveProperty("event_url");
    expect(fromItem({ SK: "EVENT#y", event_id: "y", discord: true }).event).not.toHaveProperty("discord");
  });

  it("orders events the same whatever order the scan returned", () => {
    const reversed = publish([...fixtureItems(NOW)].reverse(), NOW);
    expect(reversed.file).toEqual(published.file);
  });
});

describe("regionEvents", () => {
  it("fills each slot with the soonest standalone event of its type that isn't over", () => {
    const na = regionEvents(events, "north-america", "aacc", NOW);
    expect(na.nextMajor?.id).toBe("maj001");
    expect(na.nextOnline?.id).toBe("live01");
    expect(na.nextRegional).toBeUndefined();
    expect(na.series.map((event) => event.id)).toEqual(["ser001"]);
    expect(na.count).toBe(3);
  });

  it("puts an event listed for both games on both pages", () => {
    expect(regionEvents(events, "north-america", "lumina", NOW).nextMajor?.id).toBe("maj001");
  });

  it("hides a finished event", () => {
    expect(isOver(byId("past01"), NOW)).toBe(true);
    expect(regionEvents(events, "emea", "aacc", NOW).nextMajor).toBeUndefined();
  });

  it("keeps the regionals after the next one, soonest first, and counts them", () => {
    const latam = regionEvents(events, "latam-north", "aacc", NOW);
    expect(latam.nextRegional?.id).toBe("reg002");
    expect(latam.moreRegionals.map((event) => event.id)).toEqual(["reg004", "reg003"]);
    expect(latam.count).toBe(3);
    expect(regionEvents(events, "latam-north", "lumina", NOW).moreRegionals).toEqual([]);
    expect(regionEvents(events, "north-america", "aacc", NOW).moreRegionals).toEqual([]);
  });

  it("shows only the page's game", () => {
    expect(regionEvents(events, "emea", "lumina", NOW).nextRegional?.id).toBe("reg001");
    expect(regionEvents(events, "emea", "aacc", NOW).nextRegional).toBeUndefined();
    expect(regionEvents(events, "emea", "aacc", NOW).series.map((event) => event.id)).toEqual(["ser002"]);
  });
});

describe("regionBands", () => {
  it("puts the busiest regions first, keeping meltysite's order where the counts tie", () => {
    const bands = regionBands(events, "aacc", NOW);
    expect(bands.map((band) => [band.id, band.shown.count])).toEqual([
      ["north-america", 3],
      ["latam-north", 3],
      ["emea", 1],
      ["south-america", 0],
      ["asia", 0],
    ]);
  });

  it("moves a region up as soon as it has more events", () => {
    // Every series counts (only the next one-off of each type does), so four series make Asia the busiest.
    const asia = (id: string) => ({ ...byId("ser001"), id, region: "asia" as const });
    const bands = regionBands([...events, asia("a1"), asia("a2"), asia("a3"), asia("a4")], "aacc", NOW);
    expect(bands[0]!.id).toBe("asia");
    expect(bands.map((band) => band.id).slice(1)).toEqual(["north-america", "latam-north", "emea", "south-america"]);
  });
});

describe("the order of online series", () => {
  const make = (id: string, name: string, extra: Record<string, unknown> = {}) => cleanEvent(series({ id, name, games: ["aacc"], ...extra }))!;
  const tournament = { event_url: "https://www.start.gg/tournament/x" };
  const ahead = (iso: string) => ({ ...tournament, current_dates: { aacc: { start_at: iso } } });

  it("lists tournaments with a session ahead first (soonest first), then other tournaments, then the rest", () => {
    const list = [
      make("o00001", "Alpha Casuals"),
      make("t00001", "Beta Weekly", tournament),
      make("u00002", "Gamma Monthly", ahead("2026-12-20T00:00:00Z")),
      make("u00001", "Zeta Nights", ahead("2026-12-05T00:00:00Z")),
      make("p00001", "Delta Past", ahead("2026-11-20T00:00:00Z")),
      make("c00001", "Epsilon Community", { event_url: "https://challonge.com/communities/x" }),
    ];
    expect(sortSeries(list, "aacc", NOW).map((event) => event.name)).toEqual([
      "Zeta Nights", // upcoming, soonest
      "Gamma Monthly", // upcoming
      "Beta Weekly", // tournament, nothing ahead
      "Delta Past", // tournament, its session has passed
      "Alpha Casuals", // not a tournament
      "Epsilon Community", // a link, but not start.gg
    ]);
  });

  it("judges \"upcoming\" by the page's game", () => {
    const both = cleanEvent(series({ id: "b00001", name: "Both", games: ["aacc", "lumina"], ...tournament, current_dates: { lumina: { start_at: "2026-12-20T00:00:00Z" } } }))!;
    const other = make("a00001", "Another", ahead("2026-12-10T00:00:00Z"));
    expect(sortSeries([both, other], "aacc", NOW).map((event) => event.name)).toEqual(["Another", "Both"]);
    expect(isTournament(both)).toBe(true);
    expect(isTournament(make("n00001", "No link"))).toBe(false);
  });
});

describe("game paths", () => {
  it("opens /aacc and /lumina on their own game, and anything else on AACC", () => {
    expect(gameFromPath("/aacc")).toBe("aacc");
    expect(gameFromPath("/lumina")).toBe("lumina");
    expect(gameFromPath("/lumina/")).toBe("lumina");
    expect(gameFromPath("/LUMINA")).toBe("lumina");
    expect(gameFromPath("/")).toBe("aacc");
    expect(gameFromPath("/tl")).toBe("aacc");
    expect(gameFromPath("/nope/lumina")).toBe("aacc");
  });

  it("writes each game's path back", () => {
    expect(pathForGame("aacc")).toBe("/aacc");
    expect(pathForGame("lumina")).toBe("/lumina");
    for (const game of ["aacc", "lumina"] as const) expect(gameFromPath(pathForGame(game))).toBe(game);
  });
});

describe("dates, on the visitor's calendar", () => {
  it("writes ranges and the date block in Chicago time", () => {
    expect(formatDates("2027-03-14T15:00:00Z", "2027-03-16T23:00:00Z")).toBe("Mar 14–16, 2027");
    // 02:00 UTC on the 1st is still the 31st in Chicago.
    expect(formatDates("2027-09-01T02:00:00Z")).toBe("Aug 31, 2027");
    expect(formatDates("2027-09-01T15:00:00Z", "2027-09-01T15:00:00Z")).toBe("Sep 1, 2027");
    expect(dateBlock("2027-08-30T15:00:00Z", "2027-09-01T20:00:00Z")).toEqual({ month: "AUG", day: "30", through: "–SEP 01" });
  });

  it("says how close an event is", () => {
    expect(proximityLine("2026-12-01T20:00:00Z", "2026-12-01")).toBe("Today");
    expect(proximityLine("2026-12-02T20:00:00Z", "2026-12-01")).toBe("Tomorrow");
    expect(proximityLine("2026-12-22T20:00:00Z", "2026-12-01")).toBe("In 3 weeks");
  });

  it("names the event the way meltysite does, then when it is", () => {
    expect(eventLabel(byId("ser001"))).toBe("Series");
    expect(eventLabel(byId("live01"))).toBe("Online");
    expect(whenLine(byId("ser002"), NOW)).toBe("Series · First Wed. of the month");
    expect(whenLine(cleanEvent(major())!)).toBe("Major · Mar 14–16, 2027 · Starts 10:00 AM CDT");
  });
});

describe("a series' next session (teatime's current_dates, per game)", () => {
  const both = (dates: unknown) => cleanEvent(series({ games: ["aacc", "lumina"], current_dates: dates }));

  it("keeps entries for the event's own games, with a real start and an end not before it", () => {
    expect(byId("ser001").current_dates).toEqual({ aacc: { start_at: "2026-12-07T01:00:00Z", end_at: "2026-12-07T05:00:00Z" } });
    // ser001 is AACC only: its lumina entry was dropped.
    expect(byId("ser001").current_dates).not.toHaveProperty("lumina");
    expect(both({ aacc: { start_at: "2027-01-02T00:00:00Z", end_at: "2027-01-01T00:00:00Z" } })?.current_dates).toEqual({ aacc: { start_at: "2027-01-02T00:00:00Z" } });
    expect(both({ aacc: { start_at: "not a time" }, twilumina: { start_at: "2027-01-01T00:00:00Z" } })).not.toHaveProperty("current_dates");
    expect(both("nope")).not.toHaveProperty("current_dates");
  });

  it("keeps them on online events only, and drops the old flat fields", () => {
    const dates = { aacc: { start_at: "2027-01-01T00:00:00Z" } };
    expect(cleanEvent(major({ type: "online", current_dates: dates }))?.current_dates).toEqual(dates);
    expect(cleanEvent(major({ current_dates: dates }))).not.toHaveProperty("current_dates");
    expect(cleanEvent(series({ current_start_at: "2027-01-01T00:00:00Z" }))).not.toHaveProperty("current_start_at");
    // teatime's synced_at is not shown, so not published.
    expect(JSON.stringify(published.file)).not.toContain("synced_at");
  });

  it("is the date only while that game's start is still ahead", () => {
    expect(nextSeriesStart(byId("ser001"), "aacc", NOW)).toBe("2026-12-07T01:00:00Z");
    // Once it has started it's no longer "next", whatever the tournament's end.
    expect(nextSeriesStart(byId("ser001"), "aacc", Date.parse("2026-12-07T01:00:00Z"))).toBeUndefined();
    // The link still on a finished edition.
    expect(nextSeriesStart(byId("ser003"), "lumina", NOW)).toBeUndefined();
    // No current dates, or none for this game.
    expect(nextSeriesStart(byId("ser002"), "aacc", NOW)).toBeUndefined();
    expect(nextSeriesStart(byId("ser001"), "lumina", NOW)).toBeUndefined();
  });

  it("follows the page's game when the series is for both", () => {
    // Midweek Melting's shape: each game on its own day.
    const midweek = both({ aacc: { start_at: "2026-12-03T01:30:00Z", end_at: "2026-12-04T04:30:00Z" }, lumina: { start_at: "2026-12-04T01:30:00Z", end_at: "2026-12-04T04:30:00Z" } })!;
    expect(nextSeriesStart(midweek, "aacc", NOW)).toBe("2026-12-03T01:30:00Z");
    expect(nextSeriesStart(midweek, "lumina", NOW)).toBe("2026-12-04T01:30:00Z");
    // Between the two: AACC has started, Lumina is still ahead.
    const between = Date.parse("2026-12-03T12:00:00Z");
    expect(nextSeriesStart(midweek, "aacc", between)).toBeUndefined();
    expect(nextSeriesStart(midweek, "lumina", between)).toBe("2026-12-04T01:30:00Z");
  });

  it("puts it in the modal line for the page's game, in the visitor's time", () => {
    expect(whenLine(byId("ser001"), NOW, "aacc")).toBe("Series · Every Monday · Next Dec 6, 2026 · Starts 7:00 PM CST");
    expect(whenLine(byId("ser001"), NOW)).toBe("Series · Every Monday");
    expect(whenLine(byId("ser003"), NOW, "lumina")).toBe("Series · Biweekly");
  });
});

describe("fetchEvents", () => {
  it("cleans what it downloads", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ events: [major(), { junk: true }] }), { status: 200 }));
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
    const invite = published.invites.ser001!;
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ url: invite }), { status: 200 }));
    expect(await requestInvite("ser001")).toBe(invite);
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
    expect(page).toContain('<a class="game-tab" href="/aacc" aria-current="page">AACC</a>');
    expect(page).toContain('<a class="game-tab" href="/lumina">Lumina</a>');
    expect(page).toContain(">AACC Events</h1>");
    expect(page).toContain("Next Major");
    expect(page).toContain("Next Online");
    expect(page).toContain("Online Series");
    expect(page).toContain("Example Major 2027");
    expect(page).not.toContain("Lumina Weekly Example");
  });

  it("shows only that game's events on the Lumina page, a shared event included", () => {
    const page = view({ status: "ready", events }, "lumina");
    expect(page).toContain('<a class="game-tab" href="/lumina" aria-current="page">Lumina</a>');
    expect(page).toContain(">Lumina Events</h1>");
    expect(page).toContain("Example Major 2027");
    expect(page).not.toContain("Example Netplay Open");
  });

  it("titles the page after its game", () => {
    expect(pageTitle("aacc")).toBe("AACC Events · melty.here");
    expect(pageTitle("lumina")).toBe("Lumina Events · melty.here");
  });

  it("never puts an invite in the page", () => {
    const page = view({ status: "ready", events });
    for (const invite of Object.values(published.invites)) expect(page).not.toContain(invite);
    const modal = html(<EventDetails event={byId("ser001")} titleId="t" onClose={() => {}} />);
    expect(modal).toContain(">Discord<");
    expect(modal).not.toContain("discord.gg");
  });

  const seriesCard = (event: ReturnType<typeof byId>, game: Game = event.games[0]!) => html(<SeriesCard event={event} game={game} titleId="t" today="2026-12-01" now={NOW} />);

  it("draws a series as a card: icon box, name, description, and how often it runs", () => {
    const card = seriesCard(byId("ser002"));
    expect(card).toContain('class="item-card series-card"');
    expect(card).toContain('<span class="event-box"><img src="/notfound.png"');
    expect(card).toContain("Sample Beginner Night");
    expect(card).toContain('<span class="item-sub item-blurb">Casual sets and a small bracket for newer players.\nBring a friend.</span>');
    expect(card).toContain('<span class="item-sub">First Wed. of the month</span>');
    // No date box: the card's right side carries the current edition instead.
    expect(card).not.toContain("date-block");
    expect(seriesCard({ ...byId("ser002"), icon_url: "https://images.start.gg/images/x.png" })).toContain('<img src="https://images.start.gg/images/x.png"');
  });

  it("labels the next session plainly: \"Next event\", then the date in a box, then how close it is", () => {
    const card = seriesCard(byId("ser001"));
    const aside = card.slice(card.indexOf('class="item-meta item-aside"'));
    expect(aside).toMatch(/<span class="next-label">Next<span class="next-label-rest"> event<\/span><\/span><span class="next-when"><span class="event-box date-block"><span class="date-month">DEC<\/span><span class="date-day">06<\/span><\/span><span class="item-note">This weekend<\/span><\/span>/);
    // The frequency moves under the name.
    expect(card).toContain('<span class="item-sub">Every Monday</span>');
  });

  it("shows the frequency, and no next event, when that game's session isn't ahead", () => {
    for (const card of [seriesCard(byId("ser003")), seriesCard(byId("ser002")), seriesCard(byId("ser001"), "lumina")]) {
      expect(card).not.toContain("next-label");
      expect(card).not.toContain("date-block");
      // No last row on a phone: the card isn't marked as having a next session.
      expect(card).toContain('class="item-card series-card"');
    }
    expect(seriesCard(byId("ser001"))).toContain('class="item-card series-card has-next"');
    expect(seriesCard(byId("ser003"))).toContain('<span class="item-sub">Biweekly</span>');
  });

  it("puts the start.gg banner across the top of the modal, above the name, when there is one", () => {
    const banner = "https://images.start.gg/images/tournament/1/image-banner.png";
    const modal = html(<EventDetails event={{ ...byId("maj001"), banner_url: banner }} titleId="t" onClose={() => {}} />);
    expect(modal).toContain(`<img class="modal-banner" src="${banner}" alt=""/>`);
    expect(modal.indexOf("modal-banner")).toBeLessThan(modal.indexOf("<h2"));
    expect(html(<EventDetails event={byId("maj001")} titleId="t" onClose={() => {}} />)).not.toContain("modal-banner");
  });

  it("names a series' organizer, and no organizer on a standalone event", () => {
    expect(html(<EventDetails event={byId("ser001")} titleId="t" onClose={() => {}} />)).toContain("Organized by");
    expect(html(<EventDetails event={byId("maj001")} titleId="t" onClose={() => {}} />)).not.toContain("Organized by");
  });

  it("shows a slot's label only when it has an event, and a line for an empty region", () => {
    const band = html(<RegionBand region="asia" name="Asia" shown={regionEvents(events, "asia", "aacc", NOW)} game="aacc" today="2026-12-01" now={NOW} />);
    expect(band).toContain(">Asia Events</h2>");
    expect(band).toContain("No events listed for Asia yet.");
    expect(band).not.toContain("Next Major");
  });

  it("folds the later regionals under the next one, behind a Show more button", () => {
    const band = html(<RegionBand region="latam-north" name="Latin America North" shown={regionEvents(events, "latam-north", "aacc", NOW)} game="aacc" today="2026-12-01" now={NOW} />);
    expect(band).toContain("Show more (2)");
    expect(band).toMatch(/<button type="button" class="show-more-button" aria-expanded="false" aria-controls="([^"]+)"/);
    const controls = /aria-controls="([^"]+)"/.exec(band)![1];
    expect(band).toContain(`<div id="${controls}" class="reveal" inert=""`);
    // The folded cards come after the next regional and before the button.
    expect(band.indexOf("Winter Clash Example")).toBeLessThan(band.indexOf("Example Regional Showdown"));
    expect(band.indexOf("Spring Clash Example")).toBeLessThan(band.indexOf("Show more (2)"));
    // No button where there is only one regional.
    expect(html(<RegionBand region="north-america" name="North America" shown={regionEvents(events, "north-america", "aacc", NOW)} game="aacc" today="2026-12-01" now={NOW} />)).not.toContain("show-more");
  });

  it("shows the error and a retry when loading fails", () => {
    const page = view({ status: "error", message: "boom" });
    expect(page).toContain("Events couldn&#x27;t load.");
    expect(page).toContain("Try again");
  });
});
