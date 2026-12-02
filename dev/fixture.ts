/**
 * Sample data for `npm run dev`, `npm run preview` and the tests: items shaped exactly as
 * teatime stores them in its table (the schema handoff of 2026-12-02), run through the same
 * conversion the publisher uses (src/shared/publish.ts). Dates are worked out from `now`, so
 * the sample never goes stale: there is always one event on now, a few coming up, and one
 * that has finished (which the page must hide).
 *
 * A few items are invalid on purpose, the way a real table can be, and must never show: a
 * pre-migration record with no kind or games, an unknown pair, and a standalone event with no
 * dates yet.
 *
 * Every name, id, link and invite here is made up.
 */
import { publish, type Published, type RawItem } from "../src/shared/publish.ts";

const DAY_MS = 86_400_000;
const OWNER = "123456789012345678";

/** A UTC time `days` from `now`'s UTC day, at `hour`:00 UTC, in teatime's form. */
function at(now: number, days: number, hour: number): string {
  const midnight = Math.floor(now / DAY_MS) * DAY_MS;
  return new Date(midnight + days * DAY_MS + hour * 3_600_000).toISOString().replace(".000Z", "Z");
}

/** The fields teatime puts on every record. */
function item(eventId: string, fields: RawItem): RawItem {
  return {
    PK: `ORG#d${OWNER}`,
    SK: `EVENT#${eventId}`,
    event_id: eventId,
    owner_id: `d${OWNER}`,
    organizer_discord_id: OWNER,
    organizer_name: "Example Organizer",
    created_at: "2026-12-01T03:12:44Z",
    updated_at: "2026-12-01T03:12:44Z",
    ...fields,
  };
}

export function fixtureItems(now: number): RawItem[] {
  return [
    item("live01", {
      kind: "standalone",
      type: "online",
      games: ["aacc"],
      region: "north-america",
      name: "Example Netplay Open",
      start_at: at(now, -1, 18),
      end_at: at(now, 1, 4),
      description: "A one-off online bracket running across two evenings. Open to everyone in the region.",
      event_url: "https://discord.gg/example-open",
    }),
    item("maj001", {
      kind: "standalone",
      type: "major",
      games: ["aacc", "lumina"],
      region: "north-america",
      name: "Example Major 2027",
      start_at: at(now, 40, 15),
      end_at: at(now, 42, 23),
      description: "Three days of Melty, with AACC and Lumina both on the main stage. Registration closes a week before.",
      event_url: "https://www.start.gg/tournament/example-major-2027",
      community_url: "https://challonge.com/communities/example",
    }),
    item("reg001", {
      kind: "standalone",
      type: "regional",
      games: ["lumina"],
      region: "emea",
      name: "Sample Lumina Regional",
      start_at: at(now, 9, 11),
      end_at: at(now, 9, 20),
      description: "Type Lumina regional, PC setups provided.",
      event_url: "https://www.start.gg/tournament/sample-lumina-regional",
      community_url: "https://discord.gg/example-lumina",
    }),
    item("reg002", {
      kind: "standalone",
      type: "regional",
      games: ["aacc"],
      region: "latam-north",
      name: "Winter Clash Example",
      start_at: at(now, 4, 17),
      end_at: at(now, 4, 17),
      event_url: "https://www.start.gg/tournament/winter-clash-example",
    }),
    // Two more Latin America North regionals, after reg002: the band's "Show more" folds them.
    item("reg003", {
      kind: "standalone",
      type: "regional",
      games: ["aacc"],
      region: "latam-north",
      name: "Spring Clash Example",
      start_at: at(now, 30, 17),
      end_at: at(now, 31, 2),
      description: "The next regional after Winter Clash, same venue.",
      event_url: "https://www.start.gg/tournament/spring-clash-example",
    }),
    item("reg004", {
      kind: "standalone",
      type: "regional",
      games: ["aacc", "lumina"],
      region: "latam-north",
      name: "Example Regional Showdown",
      start_at: at(now, 18, 16),
      end_at: at(now, 19, 23),
      event_url: "https://www.start.gg/tournament/example-regional-showdown",
    }),
    item("onl002", {
      kind: "standalone",
      type: "online",
      games: ["lumina", "twilumina"],
      region: "asia",
      name: "Lumina Online Cup Example",
      start_at: at(now, 70, 9),
      end_at: at(now, 70, 14),
      description:
        "A long description, to show how a card clamps it to one line and the modal shows it whole. It goes on for a while so that there is plenty of text to cut at the edge of the card on every screen size.",
      event_url: "https://www.start.gg/tournament/lumina-online-cup-example",
    }),
    item("past01", {
      kind: "standalone",
      type: "major",
      games: ["aacc"],
      region: "emea",
      name: "Finished Major Example",
      start_at: at(now, -10, 10),
      end_at: at(now, -8, 20),
      event_url: "https://www.start.gg/tournament/finished-major-example",
    }),
    item("ser001", {
      kind: "series",
      type: "online",
      games: ["aacc"],
      region: "north-america",
      name: "Example Monday Netplay",
      frequency: "Every Monday",
      description: "Weekly netplay bracket, all levels welcome.",
      event_url: "https://www.start.gg/example-monday-netplay",
      community_url: "https://discord.gg/example-monday",
      // Its next AACC session is ahead: the AACC page shows its date. The lumina entry is
      // for a game this series isn't listed under, so it is dropped.
      current_dates: {
        aacc: { start_at: at(now, 6, 1), end_at: at(now, 6, 5) },
        lumina: { start_at: at(now, 7, 1), end_at: at(now, 7, 5) },
      },
      synced_at: at(now, 0, 9),
    }),
    item("ser002", {
      kind: "series",
      type: "online",
      games: ["aacc"],
      region: "emea",
      name: "Sample Beginner Night",
      frequency: "First Wed. of the month",
      organizer_name: "Sample Host",
      description: "Casual sets and a small bracket for newer players.\nBring a friend.",
    }),
    item("ser003", {
      kind: "series",
      type: "online",
      games: ["lumina"],
      region: "south-america",
      name: "Lumina Weekly Example",
      frequency: "Biweekly",
      community_url: "https://discord.com/invite/example-weekly",
      event_url: "https://www.start.gg/lumina-weekly-example",
      // The link still leads to a finished edition: the card falls back to the frequency.
      current_dates: { lumina: { start_at: at(now, -3, 22), end_at: at(now, -2, 2) } },
      synced_at: at(now, 0, 9),
    }),
    // Invalid on purpose: none of these may show.
    item("old001", { type: "online", region: "north-america", name: "Pre-migration Record", frequency: "Every Friday" }),
    item("bad001", { kind: "series", type: "major", games: ["aacc"], region: "north-america", name: "Unknown Pair", frequency: "Weekly" }),
    item("nodate", { kind: "standalone", type: "major", games: ["aacc"], region: "north-america", name: "No Dates Yet", event_url: "https://www.start.gg/tournament/no-dates-yet" }),
    item("unk001", { kind: "series", type: "online", games: ["twilumina"], region: "asia", name: "Unknown Game Only", frequency: "Weekly" }),
  ];
}

/** The sample as the publisher would publish it. */
export function fixturePublished(now: number): Published {
  return publish(fixtureItems(now), now);
}
