/**
 * The page's data and rules, ported from meltysite's site/src/events.ts: loading events.json,
 * the regions, what each region's band shows, how close an event is, and the date and type
 * wording. Added here: the game filter and the one-off online slot. Times arrive in UTC and
 * are shown on the visitor's own calendar and clock.
 */
import { cleanEvent, isStandalone, REGION_IDS, REGION_NAMES, type EventType, type Game, type PublicEvent, type RegionId } from "./shared/events.ts";

/**
 * Where events.json lives: always the site's own /events.json, which the Worker serves from
 * the private bucket (server/site.ts), and `npm run dev` from the sample. Deliberately not a
 * build setting: a leftover VITE_EVENTS_URL build variable in Cloudflare once pointed the
 * live page at a domain that doesn't exist.
 */
export const EVENTS_URL = "/events.json";

export class LoadError extends Error {}

/** Every event in the file, each checked again by the shared rules. A failure is a LoadError the page shows. */
export async function fetchEvents(signal?: AbortSignal, url: string = EVENTS_URL): Promise<PublicEvent[]> {
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { accept: "application/json" } });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    // PLACEHOLDER: wording
    throw new LoadError("Couldn't reach the server. Check your connection and try again.");
  }
  // PLACEHOLDER: wording
  if (!res.ok) throw new LoadError(`The server answered ${res.status}.`);
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  const events = (body as { events?: unknown } | null)?.events;
  // PLACEHOLDER: wording
  if (!Array.isArray(events)) throw new LoadError("The events list came back in an unexpected shape.");
  return events.map(cleanEvent).filter((event): event is PublicEvent => event !== null);
}

// PLACEHOLDER: wording
export const TYPE_LABELS: Readonly<Record<EventType, string>> = { online: "Online", major: "Major", regional: "Regional" };

/** The word for what an event is, on its card and in its modal: "Series", or the standalone type. PLACEHOLDER: wording */
export function eventLabel(event: Pick<PublicEvent, "kind" | "type">): string {
  return isStandalone(event) ? TYPE_LABELS[event.type] : "Series";
}

/** A standalone event whose end (end_at, else start_at) has passed at `now`. Series never end. */
export function isOver(event: PublicEvent, now: number): boolean {
  if (!isStandalone(event)) return false;
  const last = event.end_at ?? event.start_at;
  return last !== undefined && Date.parse(last) < now;
}

const byName = (a: PublicEvent, b: PublicEvent) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/** A tournament series: its event link is on start.gg (a tournament page or a short link to one). */
export function isTournament(event: PublicEvent): boolean {
  if (!event.event_url) return false;
  try {
    const host = new URL(event.event_url).hostname;
    return host === "start.gg" || host.endsWith(".start.gg");
  } catch {
    return false;
  }
}

/**
 * The online series in the order the band lists them:
 *   1. tournaments with a session for this game still ahead, soonest first;
 *   2. the other tournaments;
 *   3. everything else.
 * By name within a group (and between equal dates).
 */
export function sortSeries(series: readonly PublicEvent[], game: Game, now: number): PublicEvent[] {
  const keyed = series.map((event) => {
    const next = isTournament(event) ? nextSeriesStart(event, game, now) : undefined;
    return { event, next, rank: next ? 0 : isTournament(event) ? 1 : 2 };
  });
  keyed.sort((a, b) => a.rank - b.rank || (a.next && b.next && a.next !== b.next ? (a.next < b.next ? -1 : 1) : 0) || byName(a.event, b.event));
  return keyed.map(({ event }) => event);
}

/** What one region's band shows (meltysite's events design, plus the one-off online slot). */
export interface RegionEvents {
  /** The soonest major that isn't over. The `Next Major` slot holds only this. */
  nextMajor?: PublicEvent;
  /** The same for regionals. */
  nextRegional?: PublicEvent;
  /** The regionals after that one, soonest first: shown under it on request ("Show more"). */
  moreRegionals: PublicEvent[];
  /** The same for one-off online events. */
  nextOnline?: PublicEvent;
  /** Every series in the region, by name. Series never end. */
  series: PublicEvent[];
  /** What the band shows, counted, so the region's pill and its band can't disagree. */
  count: number;
}

/**
 * One region's band for one game: the next standalone major, regional and online event, and
 * the series by name. An event listed for several games is in each game's band. Standalone
 * events that are over at `now` are left out, and so is one with no start_at, which the rules
 * never let through. Past events, and the majors and online events behind each slot's next,
 * are not shown, as on meltysite. The regionals behind the next one are kept, soonest first,
 * for the band's "Show more", and counted, since the band can show them.
 */
export function regionEvents(events: readonly PublicEvent[], region: RegionId, game: Game, now: number): RegionEvents {
  const here = events.filter((event) => event.region === region && event.games.includes(game) && !isOver(event, now));
  const upcoming = (type: EventType) =>
    here
      .filter((event) => isStandalone(event) && event.type === type && event.start_at !== undefined)
      .sort((a, b) => (a.start_at! < b.start_at! ? -1 : a.start_at! > b.start_at! ? 1 : byName(a, b)));
  const nextMajor = upcoming("major")[0];
  const [nextRegional, ...moreRegionals] = upcoming("regional");
  const nextOnline = upcoming("online")[0];
  const series = sortSeries(here.filter((event) => !isStandalone(event)), game, now);
  const slots = [nextMajor, nextRegional, nextOnline].filter(Boolean).length;
  return { nextMajor, nextRegional, moreRegionals, nextOnline, series, count: slots + moreRegionals.length + series.length };
}

export interface RegionTab {
  id: RegionId;
  name: string;
}

/** One tab per region, in meltysite's order. */
export function regionTabs(): RegionTab[] {
  return REGION_IDS.map((id) => ({ id, name: REGION_NAMES[id] }));
}

/** A region's tab with what its band shows. */
export interface RegionBandEvents extends RegionTab {
  shown: RegionEvents;
}

/**
 * Every region's band for one game, the busiest first (most events shown), so the active
 * regions are the first pills and the page opens on the busiest. Regions with as many events
 * as each other keep meltysite's order, so the order holds still when the counts tie.
 */
export function regionBands(events: readonly PublicEvent[], game: Game, now: number): RegionBandEvents[] {
  return regionTabs()
    .map((tab) => ({ ...tab, shown: regionEvents(events, tab.id, game, now) }))
    .sort((a, b) => b.shown.count - a.shown.count);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The date, YYYY-MM-DD, a moment falls on in the visitor's own time zone. Undefined when `at` isn't a time. */
export function localDate(at: string | Date): string | undefined {
  const time = typeof at === "string" ? new Date(at) : at;
  if (Number.isNaN(time.getTime())) return undefined;
  const parts = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(time);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year").padStart(4, "0")}-${part("month")}-${part("day")}`;
}

export function localToday(now: Date = new Date()): string {
  return localDate(now) ?? "";
}

const DAY_MS = 86_400_000;

function daysBetween(today: string, date: string): number | undefined {
  const utc = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const [year, month, day] = value.split("-").map(Number) as [number, number, number];
    return Date.UTC(year, month - 1, day);
  };
  const from = utc(today);
  const to = utc(date);
  if (from === undefined || to === undefined) return undefined;
  return Math.round((to - from) / DAY_MS);
}

function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

// PLACEHOLDER: wording
const away = (count: number, unit: string) => `In ${count} ${unit}${count === 1 ? "" : "s"}`;

/**
 * How close a dated event is: `Today`, `Tomorrow`, `This weekend`, then days, weeks, months
 * and years away, from the visitor's date of `startAt` against `today` (theirs).
 */
export function proximityLine(startAt: string | undefined, today: string): string | undefined {
  const start = startAt === undefined ? undefined : localDate(startAt);
  const days = start === undefined ? undefined : daysBetween(today, start);
  if (days === undefined) return undefined;
  if (days <= 0) return "Today";
  if (days === 1) return "Tomorrow";
  if ((weekday(start!) === 6 || weekday(start!) === 0) && days <= (7 - weekday(today)) % 7) return "This weekend";
  if (days <= 6) return away(days, "day");
  if (days <= 27) return away(Math.round(days / 7), "week");
  const months = Math.round(days / 30.44);
  if (months < 12) return away(months, "month");
  return away(Math.max(1, Math.round(days / 365.25)), "year");
}

function localDay(at: string): [number, number, number] | undefined {
  const date = localDate(at);
  return date === undefined ? undefined : (date.split("-").map(Number) as [number, number, number]);
}

/** The days an event runs on the visitor's calendar: "Mar 14, 2030", "Mar 14–16, 2030", "Aug 30 – Sep 1, 2030". */
export function formatDates(startAt: string, endAt?: string): string | undefined {
  const start = localDay(startAt);
  if (!start) return undefined;
  const [sy, sm, sd] = start;
  const month = (m: number) => MONTHS[m - 1] ?? "";
  const end = endAt === undefined ? undefined : localDay(endAt);
  if (!end || end.join() === start.join()) return `${month(sm)} ${sd}, ${sy}`;
  const [ey, em, ed] = end;
  if (sy !== ey) return `${month(sm)} ${sd}, ${sy} – ${month(em)} ${ed}, ${ey}`;
  if (sm !== em) return `${month(sm)} ${sd} – ${month(em)} ${ed}, ${sy}`;
  return `${month(sm)} ${sd}–${ed}, ${sy}`;
}

/** When it starts on the visitor's clock, with their zone's short name: "10:00 AM CDT". */
export function startTime(startAt: string): string | undefined {
  const time = new Date(startAt);
  if (Number.isNaN(time.getTime())) return undefined;
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(time).replace(/\s+/g, " ");
}

/** The card's date block: `MAR` over `14`, with `–16` (or `–SEP 01`) beneath for a range. */
export interface DateBlock {
  month: string;
  day: string;
  through?: string;
}

export function dateBlock(startAt: string, endAt?: string): DateBlock | undefined {
  const start = localDay(startAt);
  if (!start) return undefined;
  const [, sm, sd] = start;
  const month = (m: number) => (MONTHS[m - 1] ?? "").toUpperCase();
  const day = (d: number) => String(d).padStart(2, "0");
  const block: DateBlock = { month: month(sm), day: day(sd) };
  const end = endAt === undefined ? undefined : localDay(endAt);
  if (!end || end.join() === start.join()) return block;
  const [, em, ed] = end;
  return { ...block, through: em === sm ? `–${day(ed)}` : `–${month(em)} ${day(ed)}` };
}

/**
 * When a series' next `game` session starts (teatime's current_dates[game].start_at), only
 * while that is still ahead of `now`; undefined when there is none or it has started, and
 * the card shows the frequency instead. Per game: Midweek Melting's AACC and Lumina sessions
 * fall on different days.
 */
export function nextSeriesStart(event: PublicEvent, game: Game, now: number): string | undefined {
  if (isStandalone(event)) return undefined;
  const start = event.current_dates?.[game]?.start_at;
  return start !== undefined && Date.parse(start) > now ? start : undefined;
}

/**
 * The modal's second line, as on meltysite, plus a series' next session for the page's game
 * while it is still ahead: "Series · Every Monday · Next Dec 10, 2026 · Starts 7:00 PM CST".
 * Otherwise as on meltysite: the type, then the frequency or the days and
 * start time: "Series · Every Monday", "Major · Mar 14–16, 2030 · Starts 10:00 AM CDT".
 */
export function whenLine(event: PublicEvent, now: number = Date.now(), game?: Game): string {
  const lead = eventLabel(event);
  if (!isStandalone(event)) {
    const line = event.frequency ? `${lead} · ${event.frequency}` : lead;
    const next = game && nextSeriesStart(event, game, now);
    const day = next && formatDates(next);
    // PLACEHOLDER: wording ("Next", "Starts")
    return day ? `${line} · Next ${day} · Starts ${startTime(next)}` : line;
  }
  const days = event.start_at === undefined ? undefined : formatDates(event.start_at, event.end_at);
  if (days === undefined) return lead;
  // PLACEHOLDER: wording ("Starts")
  return `${lead} · ${days} · Starts ${startTime(event.start_at!)}`;
}

/** The organizer's Discord profile, which opens in Discord. */
export function organizerProfileUrl(organizerDiscordId: string): string {
  return `https://discord.com/users/${organizerDiscordId}`;
}
