/**
 * The contract: what one event in the public events.json is, and the rules that decide what
 * may be shown. It follows teatime's table schema (teatime docs/events-design.md, section 2;
 * the schema handoff of 2026-12-02), with the cleaning rules ported from meltysite.
 *
 * Used twice, so neither side has to trust the other:
 *   - the publisher (publish.ts, run by the Lambda that turns teatime's table into
 *     events.json) runs these rules before it writes the file;
 *   - the page runs them again on what it downloads.
 * Running cleanEvent on its own output gives the same output, so the second pass only ever
 * removes what a broken or tampered file added.
 *
 * Discord invites are never in the public file. An event with one carries `discord: true`,
 * and the page asks the invite endpoint for the link only when a visitor asks for it.
 */

/** What an event is: a kind and a type. Only these pairs are valid (teatime's schema). */
export const KINDS = ["series", "standalone"] as const;
export type Kind = (typeof KINDS)[number];
export const EVENT_TYPES = ["online", "major", "regional"] as const;
export type EventType = (typeof EVENT_TYPES)[number];
const VALID_PAIRS: Readonly<Record<Kind, readonly EventType[]>> = { series: ["online"], standalone: ["online", "major", "regional"] };

/** The games this site lists, in teatime's codes. Other codes (a future "twilumina") are dropped. */
export const GAMES = ["aacc", "lumina"] as const;
export type Game = (typeof GAMES)[number];

/** Full names. PLACEHOLDER: wording */
export const GAME_NAMES: Readonly<Record<Game, string>> = { aacc: "Actress Again Current Code", lumina: "Type Lumina" };

export const REGION_IDS = ["north-america", "latam-north", "south-america", "emea", "asia"] as const;
export type RegionId = (typeof REGION_IDS)[number];

export const REGION_NAMES: Readonly<Record<RegionId, string>> = {
  "north-america": "North America",
  "latam-north": "LATAM North",
  "south-america": "South America",
  emea: "EMEA",
  asia: "Asia",
};

/** Hosts a link may point at (a host or any subdomain of it), https only. teatime's list. */
export const LINK_HOSTS = ["start.gg", "challonge.com", "tonamel.com", "discord.gg", "discord.com", "discordapp.com"] as const;

/**
 * Where an image link may point, https only, the host exactly (not subdomains):
 *   - start.gg's image host, for icons and banners teatime reads from start.gg;
 *   - teatime's own CloudFront distribution, for images organizers upload through the bot,
 *     and only under its /events/ path (as in /events/<event_id>/icon-<hash>.png).
 * If teatime's distribution changes, its new hostname goes here.
 */
export const IMAGE_SOURCES: readonly { host: string; pathPrefix?: string }[] = [
  { host: "images.start.gg" },
  { host: "d3ldhhqrsu14uu.cloudfront.net", pathPrefix: "/events/" },
];

/** The longest text each field keeps, in characters; longer text is cut. teatime's caps. */
export const TEXT_CAPS = { name: 80, organizer_name: 80, frequency: 60, description: 500 } as const;

/** A link longer than this is dropped (cutting a link would break it). */
export const MAX_LINK_LENGTH = 2000;

/**
 * One event as events.json carries it. A series has `frequency` and its organizer; a
 * standalone event has `start_at` and `end_at`.
 */
export interface PublicEvent {
  /** teatime's event_id. The invite endpoint looks an event up by it. */
  id: string;
  kind: Kind;
  type: EventType;
  /** Every game it is for, known codes only, never empty: it shows on each game's page. */
  games: Game[];
  region: RegionId;
  name: string;
  /** Series only. */
  frequency?: string;
  /** Series only (on a standalone event teatime's organizer is whoever created the record). */
  organizer_discord_id?: string;
  organizer_name?: string;
  /**
   * Online events only (series or standalone), per game: the start of that game's soonest
   * upcoming event at the tournament the start.gg link leads to now, and the tournament's
   * end. Refreshed weekly by teatime, so a start in the past is normal: the page shows a
   * date only while it is still ahead. Keys are only this event's own games.
   */
  current_dates?: Partial<Record<Game, CurrentDate>>;
  /** Standalone only. UTC, YYYY-MM-DDTHH:MM:SSZ. */
  start_at?: string;
  /** The same form, on or after start_at. */
  end_at?: string;
  description?: string;
  /** Never a Discord invite (those are behind `discord`). */
  event_url?: string;
  /** Never a Discord invite (those are behind `discord`). */
  community_url?: string;
  /** The event has a Discord invite, served only by the invite endpoint. */
  discord?: true;
  icon_url?: string;
  banner_url?: string;
}

/** One game's entry in current_dates. UTC, YYYY-MM-DDTHH:MM:SSZ. */
export interface CurrentDate {
  start_at: string;
  /** The tournament's end, on or after start_at. */
  end_at?: string;
}

export interface EventsFile {
  events: PublicEvent[];
  /** ISO 8601 time the table was read. */
  generatedAt: string;
}

export function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

export function isStandalone(event: Pick<PublicEvent, "kind">): boolean {
  return event.kind === "standalone";
}

/** Trimmed text cut to `cap` characters (code points, so no emoji is split), or undefined when empty. */
export function cleanText(value: unknown, cap: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const chars = Array.from(value.trim());
  if (chars.length === 0) return undefined;
  return chars.length > cap ? chars.slice(0, cap).join("").trimEnd() : chars.join("");
}

function cleanHttpsLink(value: unknown, allowed: (url: URL) => boolean): string | undefined {
  if (typeof value !== "string" || value.length > MAX_LINK_LENGTH) return undefined;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return undefined;
  return allowed(url) ? url.href : undefined;
}

/** The link, normalised, when it is https on one of LINK_HOSTS with no login or port. */
export function cleanLink(value: unknown): string | undefined {
  return cleanHttpsLink(value, ({ hostname }) => LINK_HOSTS.some((allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`)));
}

/** The image link, normalised, when it is https on one of IMAGE_SOURCES (host exactly, under its path) with no login or port. */
export function cleanImageLink(value: unknown): string | undefined {
  return cleanHttpsLink(value, ({ hostname, pathname }) => IMAGE_SOURCES.some((source) => hostname === source.host && (!source.pathPrefix || pathname.startsWith(source.pathPrefix))));
}

/**
 * The invite code of a Discord invite link (discord.gg/<code>, discord.com/invite/<code>,
 * discordapp.com/invite/<code>), or null for anything else.
 */
export function discordInviteCode(url: string): string | null {
  const match = /^https?:\/\/(?:www\.)?(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)([A-Za-z0-9-]+)\/?(?:[?#].*)?$/.exec(url);
  return match ? match[1]! : null;
}

/** A link the page may show as a button: allowed, and not a Discord invite. */
function cleanPublicLink(value: unknown): string | undefined {
  const link = cleanLink(value);
  return link && discordInviteCode(link) === null ? link : undefined;
}

/** A real UTC time in teatime's one form, YYYY-MM-DDTHH:MM:SSZ, or undefined. Kept strings sort as the times do. */
export function cleanTimestamp(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)) return undefined;
  const time = new Date(value);
  return !Number.isNaN(time.getTime()) && time.toISOString() === value.replace("Z", ".000Z") ? value : undefined;
}

function cleanDiscordId(value: unknown): string | undefined {
  return typeof value === "string" && /^\d{17,20}$/.test(value) ? value : undefined;
}

function cleanId(value: unknown): string | undefined {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(value) ? value : undefined;
}

/** The known game codes in `value`, in this site's order, without repeats; unknown codes dropped. */
export function cleanGames(value: unknown): Game[] {
  if (!Array.isArray(value)) return [];
  return GAMES.filter((game) => value.includes(game));
}

/**
 * teatime's current_dates, kept only for `games` (the event's own known games), each with a
 * real start_at and an end_at on or after it (else no end). Undefined when nothing is left.
 */
export function cleanCurrentDates(value: unknown, games: readonly Game[]): Partial<Record<Game, CurrentDate>> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const map = value as Record<string, unknown>;
  const kept: Partial<Record<Game, CurrentDate>> = {};
  for (const game of games) {
    const entry = Object.hasOwn(map, game) ? map[game] : undefined;
    if (typeof entry !== "object" || entry === null) continue;
    const start = cleanTimestamp((entry as Record<string, unknown>).start_at);
    if (!start) continue;
    const end = cleanTimestamp((entry as Record<string, unknown>).end_at);
    kept[game] = end && end >= start ? { start_at: start, end_at: end } : { start_at: start };
  }
  return Object.keys(kept).length > 0 ? kept : undefined;
}

/**
 * The event as the page may show it, or null when it can't be listed:
 *   - left out: no usable id; a kind and type that aren't a valid pair (a missing kind
 *     included: never guessed from the type); no known game; an unknown region; no name; a
 *     series with no frequency; a standalone event with no usable start_at (no dates yet);
 *   - dropped from it: unlisted fields (teatime's synced_at and timezone among them); the
 *     other kind's fields (a series' start_at and end_at, a standalone event's frequency,
 *     and organizer, a major's or regional's current_dates, a standalone online event's
 *     community link); current_dates for games the event isn't for; bad links
 *     and image links; a link that is a Discord invite; an end before its start;
 *   - cut: text longer than TEXT_CAPS.
 */
export function cleanEvent(raw: unknown): PublicEvent | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const id = cleanId(record.id);
  const { kind, type, region } = record;
  if (!id || !isOneOf(KINDS, kind) || !isOneOf(EVENT_TYPES, type) || !VALID_PAIRS[kind].includes(type) || !isOneOf(REGION_IDS, region)) return null;
  const games = cleanGames(record.games);
  if (games.length === 0) return null;
  const name = cleanText(record.name, TEXT_CAPS.name);
  if (!name) return null;

  const event: PublicEvent = { id, kind, type, games, region, name };
  const optional: Partial<Record<keyof PublicEvent, string>> = {
    description: cleanText(record.description, TEXT_CAPS.description),
    event_url: cleanPublicLink(record.event_url),
    community_url: cleanPublicLink(record.community_url),
    icon_url: cleanImageLink(record.icon_url),
    banner_url: cleanImageLink(record.banner_url),
  };

  if (kind === "series") {
    const frequency = cleanText(record.frequency, TEXT_CAPS.frequency);
    if (!frequency) return null;
    event.frequency = frequency;
    optional.organizer_discord_id = cleanDiscordId(record.organizer_discord_id);
    optional.organizer_name = cleanText(record.organizer_name, TEXT_CAPS.organizer_name);
  } else {
    const start = cleanTimestamp(record.start_at);
    if (!start) return null;
    event.start_at = start;
    const end = cleanTimestamp(record.end_at);
    if (end && end >= start) event.end_at = end;
    if (type === "online") optional.community_url = undefined;
  }

  for (const [key, value] of Object.entries(optional)) {
    if (value !== undefined) (event as unknown as Record<string, string>)[key] = value;
  }
  if (type === "online") {
    const currentDates = cleanCurrentDates(record.current_dates, games);
    if (currentDates) event.current_dates = currentDates;
  }
  if (record.discord === true) event.discord = true;
  return event;
}
