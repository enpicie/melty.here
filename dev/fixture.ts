/**
 * Example events for `npm run dev` and the tests, in the events.json shape. Dates are worked
 * out from `now`, so the fixture never goes stale: there is always one event on now, a few
 * coming up across the next months, and one that has finished (which the page must hide).
 *
 * Every name, link and invite here is made up.
 */
import type { EventsFile, PublicEvent } from "../src/shared/events.ts";

const DAY_MS = 86_400_000;

/** A UTC time `days` from `now`'s UTC day, at `hour`:00 UTC, in teatime's form. */
function at(now: number, days: number, hour: number): string {
  const midnight = Math.floor(now / DAY_MS) * DAY_MS;
  return new Date(midnight + days * DAY_MS + hour * 3_600_000).toISOString().replace(".000Z", "Z");
}

export function fixtureEvents(now: number): PublicEvent[] {
  return [
    {
      id: "live01",
      game: "aacc",
      type: "online",
      region: "north-america",
      name: "Example Netplay Open",
      start_at: at(now, -1, 18),
      end_at: at(now, 1, 4),
      description: "A one-off online bracket running across two evenings. Open to everyone in the region.",
      event_url: "https://www.start.gg/tournament/example-netplay-open",
      discord: true,
    },
    {
      id: "maj001",
      game: "aacc",
      type: "major",
      region: "north-america",
      name: "Example Major 2027",
      start_at: at(now, 40, 15),
      end_at: at(now, 42, 23),
      description: "Three days of Melty, with AACC on the main stage. Registration closes a week before.",
      event_url: "https://www.start.gg/tournament/example-major-2027",
      community_url: "https://challonge.com/communities/example",
    },
    {
      id: "reg001",
      game: "tl",
      type: "regional",
      region: "emea",
      name: "Sample Lumina Regional",
      start_at: at(now, 9, 11),
      end_at: at(now, 9, 20),
      description: "Type Lumina regional, PC setups provided.",
      event_url: "https://www.start.gg/tournament/sample-lumina-regional",
      discord: true,
    },
    {
      id: "reg002",
      game: "aacc",
      type: "regional",
      region: "latam-north",
      name: "Winter Clash Example",
      start_at: at(now, 4, 17),
      event_url: "https://www.start.gg/tournament/winter-clash-example",
    },
    {
      id: "onl002",
      game: "tl",
      type: "online",
      region: "asia",
      name: "Lumina Online Cup Example",
      start_at: at(now, 70, 9),
      end_at: at(now, 70, 14),
      description:
        "A long description, to show how a card clamps it to one line and the modal shows it whole. It goes on for a while so that there is plenty of text to cut at the edge of the card on every screen size.",
      event_url: "https://www.start.gg/tournament/lumina-online-cup-example",
    },
    {
      id: "past01",
      game: "aacc",
      type: "major",
      region: "emea",
      name: "Finished Major Example",
      start_at: at(now, -10, 10),
      end_at: at(now, -8, 20),
      event_url: "https://www.start.gg/tournament/finished-major-example",
    },
    {
      id: "ser001",
      game: "aacc",
      type: "series",
      region: "north-america",
      name: "Example Monday Netplay",
      frequency: "Every Monday",
      organizer_discord_id: "123456789012345678",
      organizer_name: "Example Organizer",
      description: "Weekly netplay bracket, all levels welcome.",
      event_url: "https://www.start.gg/example-monday-netplay",
      discord: true,
    },
    {
      id: "ser002",
      game: "aacc",
      type: "series",
      region: "emea",
      name: "Sample Beginner Night",
      frequency: "First Wed. of the month",
      organizer_name: "Sample Host",
      description: "Casual sets and a small bracket for newer players.",
    },
    {
      id: "ser003",
      game: "tl",
      type: "series",
      region: "south-america",
      name: "Lumina Weekly Example",
      frequency: "Biweekly",
      discord: true,
    },
  ];
}

export function fixtureFile(now: number): EventsFile {
  return { events: fixtureEvents(now), generatedAt: new Date(now).toISOString() };
}

/** The invites the dev invite endpoint hands out, by event id. Made up. */
export const FIXTURE_INVITES: Readonly<Record<string, string>> = {
  live01: "https://discord.gg/example-open",
  reg001: "https://discord.gg/example-lumina",
  ser001: "https://discord.gg/example-monday",
  ser003: "https://discord.gg/example-weekly",
};
