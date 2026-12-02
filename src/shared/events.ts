/**
 * The contract: what one event in the public events.json is, and the rules that decide what
 * may be shown. Ported from meltysite's site-shared/events.ts.
 *
 * Used twice, so neither side has to trust the other:
 *   - the publisher (the Lambda that turns teatime's table into events.json, not built yet)
 *     runs these rules before it writes the file;
 *   - the page runs them again on what it downloads.
 * Running cleanEvent on its own output gives the same output, so the second pass only ever
 * removes what a broken or tampered file added.
 *
 * Discord invites are never in the public file. An event with one carries `discord: true`,
 * and the page asks the invite endpoint for the link only when a visitor asks for it.
 *
 * The type and game values follow the handoff sent to teatime (2026-12-01). If teatime
 * reports different final names, they change here and nowhere else.
 */

/** "series" recurs and has a frequency; the others are one-off and dated from start.gg. */
export const EVENT_TYPES = ["series", "online", "major", "regional"] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export type DatedType = Exclude<EventType, "series">;

export const GAMES = ["aacc", "tl"] as const;
export type Game = (typeof GAMES)[number];

/** Pill and modal names. PLACEHOLDER: wording */
export const GAME_NAMES: Readonly<Record<Game, string>> = { aacc: "Actress Again Current Code", tl: "Type Lumina" };
/** Badge names, short enough for a card. PLACEHOLDER: wording */
export const GAME_SHORT: Readonly<Record<Game, string>> = { aacc: "AACC", tl: "TL" };

export const REGION_IDS = ["north-america", "latam-north", "south-america", "emea", "asia"] as const;
export type RegionId = (typeof REGION_IDS)[number];

export const REGION_NAMES: Readonly<Record<RegionId, string>> = {
  "north-america": "North America",
  "latam-north": "LATAM North",
  "south-america": "South America",
  emea: "EMEA",
  asia: "Asia",
};

/** Hosts a link may point at (a host or any subdomain of it), https only. */
export const LINK_HOSTS = ["start.gg", "challonge.com", "tonamel.com", "discord.gg", "discord.com", "discordapp.com"] as const;

/** Hosts an image link may point at, exactly (not subdomains), https only. */
export const IMAGE_HOSTS = ["images.start.gg"] as const;

/** The longest text each field keeps, in characters; longer text is cut. */
export const TEXT_CAPS = { name: 80, organizer_name: 80, frequency: 60, description: 500 } as const;

/** A link longer than this is dropped (cutting a link would break it). */
export const MAX_LINK_LENGTH = 2000;

/**
 * One event as events.json carries it. A series has `frequency` and may name an organizer;
 * a dated event has `start_at` (and usually `end_at`) and a start.gg `event_url`.
 */
export interface PublicEvent {
  /** teatime's event_id. The invite endpoint looks an event up by it. */
  id: string;
  game: Game;
  type: EventType;
  region: RegionId;
  name: string;
  frequency?: string;
  organizer_discord_id?: string;
  organizer_name?: string;
  /** UTC, YYYY-MM-DDTHH:MM:SSZ, from start.gg. */
  start_at?: string;
  /** The same form, on or after start_at. */
  end_at?: string;
  description?: string;
  event_url?: string;
  /** A community link that is not a Discord invite (those are behind `discord`). */
  community_url?: string;
  /** The event has a Discord invite, served only by the invite endpoint. */
  discord?: true;
  icon_url?: string;
  banner_url?: string;
}

export interface EventsFile {
  events: PublicEvent[];
  /** ISO 8601 time the table was read. */
  generatedAt: string;
}

export function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

export function isDated(type: EventType): type is DatedType {
  return type !== "series";
}

/** Trimmed text cut to `cap` characters (code points, so no emoji is split), or undefined when empty. */
export function cleanText(value: unknown, cap: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const chars = Array.from(value.trim());
  if (chars.length === 0) return undefined;
  return chars.length > cap ? chars.slice(0, cap).join("").trimEnd() : chars.join("");
}

function cleanHttpsLink(value: unknown, allowed: (host: string) => boolean): string | undefined {
  if (typeof value !== "string" || value.length > MAX_LINK_LENGTH) return undefined;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return undefined;
  return allowed(url.hostname) ? url.href : undefined;
}

/** The link, normalised, when it is https on one of LINK_HOSTS with no login or port. */
export function cleanLink(value: unknown): string | undefined {
  return cleanHttpsLink(value, (host) => LINK_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`)));
}

/** The image link, normalised, when it is https on one of IMAGE_HOSTS exactly with no login or port. */
export function cleanImageLink(value: unknown): string | undefined {
  return cleanHttpsLink(value, (host) => isOneOf(IMAGE_HOSTS, host));
}

/**
 * The invite code of a Discord invite link (discord.gg/<code>, discord.com/invite/<code>,
 * discordapp.com/invite/<code>), or null for anything else.
 */
export function discordInviteCode(url: string): string | null {
  const match = /^https?:\/\/(?:www\.)?(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)([A-Za-z0-9-]+)\/?(?:[?#].*)?$/.exec(url);
  return match ? match[1]! : null;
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

/**
 * The event as the page may show it, or null when it can't be listed:
 *   - left out: no usable id; an unknown game, type or region; no name; a series with no
 *     frequency; a dated event with no usable start_at or no usable event_url;
 *   - dropped from it: unlisted fields; the other kind's fields (a series' times, a dated
 *     event's frequency and organizer); bad links and image links; a community_url that is a
 *     Discord invite; an end_at before start_at;
 *   - cut: text longer than TEXT_CAPS.
 */
export function cleanEvent(raw: unknown): PublicEvent | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const id = cleanId(record.id);
  const { game, type, region } = record;
  if (!id || !isOneOf(GAMES, game) || !isOneOf(EVENT_TYPES, type) || !isOneOf(REGION_IDS, region)) return null;
  const name = cleanText(record.name, TEXT_CAPS.name);
  if (!name) return null;

  const event: PublicEvent = { id, game, type, region, name };
  const community = cleanLink(record.community_url);
  const optional: Partial<Record<keyof PublicEvent, string>> = {
    description: cleanText(record.description, TEXT_CAPS.description),
    event_url: cleanLink(record.event_url),
    community_url: community && discordInviteCode(community) === null ? community : undefined,
    icon_url: cleanImageLink(record.icon_url),
    banner_url: cleanImageLink(record.banner_url),
  };

  if (type === "series") {
    const frequency = cleanText(record.frequency, TEXT_CAPS.frequency);
    if (!frequency) return null;
    event.frequency = frequency;
    optional.organizer_discord_id = cleanDiscordId(record.organizer_discord_id);
    optional.organizer_name = cleanText(record.organizer_name, TEXT_CAPS.organizer_name);
  } else {
    const start = cleanTimestamp(record.start_at);
    if (!start || !optional.event_url) return null;
    event.start_at = start;
    const end = cleanTimestamp(record.end_at);
    if (end && end >= start) event.end_at = end;
  }

  for (const [key, value] of Object.entries(optional)) {
    if (value !== undefined) (event as unknown as Record<string, string>)[key] = value;
  }
  if (record.discord === true) event.discord = true;
  return event;
}
