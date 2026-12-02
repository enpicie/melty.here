/**
 * Teatime's table items -> the public events.json, plus the invites kept out of it. The one
 * conversion every source goes through: the sample data in `npm run dev`, and the publisher
 * Lambda that rewrites events.json on every change to the table (teatime's stream is
 * KEYS_ONLY, so it rescans and publishes everything). A dummy event that breaks a rule
 * locally is left out exactly as it would be live.
 *
 * Per item (teatime's schema handoff, 2026-12-02):
 *   - only events: SK "EVENT#<id>"; anything else in the table is skipped;
 *   - `event_id` becomes `id`; keys, owner and timestamps never leave;
 *   - a Discord invite in `community_url` or `event_url` goes to `invites` and the event gets
 *     `discord: true`, so no invite is ever in the public file;
 *   - a record with no organizer (Discord id and name) is left out, as teatime's contract says;
 *   - then the shared rules (cleanEvent) decide what is shown. Nothing is guessed: a record
 *     with no `kind` or no known game is left out, never given a default.
 */
import { cleanEvent, cleanLink, discordInviteCode, type EventsFile, type PublicEvent } from "./events.ts";

export type RawItem = Record<string, unknown>;

export interface Published {
  file: EventsFile;
  /** Discord invites by event id, for the invite endpoint. Never public. */
  invites: Record<string, string>;
  /** Event items the rules left out (other records aren't counted). */
  skipped: number;
}

/** An event record: SK EVENT#<id>. */
export function isEventItem(item: RawItem): boolean {
  return typeof item.SK === "string" && item.SK.startsWith("EVENT#");
}

/**
 * teatime's rule: every valid record names its organizer (the person who added it), so one
 * without a Discord id and a name is left out. Checked here, on the table's item, and not in
 * cleanEvent: the public file drops the organizer from standalone events, so the page's second
 * pass would otherwise reject every one of them.
 */
export function hasOrganizer(item: RawItem): boolean {
  const { organizer_discord_id: id, organizer_name: name } = item;
  return typeof id === "string" && /^\d{17,20}$/.test(id) && typeof name === "string" && name.trim() !== "";
}

/** The link when it is an allowed Discord invite, else undefined. */
function inviteIn(value: unknown): string | undefined {
  const link = cleanLink(value);
  return link && discordInviteCode(link) !== null ? link : undefined;
}

/**
 * One teatime item's fields as events.json takes them, before the rules, and its invite. When
 * both links are invites, the community link is the one kept: it is the community's server.
 */
export function fromItem(item: RawItem): { event: RawItem; invite?: string } {
  const {
    PK: _pk,
    SK: _sk,
    event_id,
    owner_id: _owner,
    created_at: _created,
    updated_at: _updated,
    // `discord` is this file's to set, from a real invite: a stray one on an item is dropped.
    discord: _stray,
    ...fields
  } = item;
  const event: RawItem = { ...fields, id: event_id };
  const invite = inviteIn(item.community_url) ?? inviteIn(item.event_url);
  if (inviteIn(item.community_url)) delete event.community_url;
  if (inviteIn(item.event_url)) delete event.event_url;
  if (invite) event.discord = true;
  return invite ? { event, invite } : { event };
}

/** Every event the page may show, in a fixed order (region, name, start, id) so the file only changes when the data does. */
export function publish(items: readonly RawItem[], now: number): Published {
  const events: PublicEvent[] = [];
  const invites: Record<string, string> = {};
  let skipped = 0;
  for (const item of items) {
    if (!isEventItem(item)) continue;
    const { event: raw, invite } = fromItem(item);
    const event = hasOrganizer(item) ? cleanEvent(raw) : null;
    if (!event) {
      skipped += 1;
      continue;
    }
    events.push(event);
    if (invite && event.discord) invites[event.id] = invite;
  }
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  events.sort((a, b) => compare(a.region, b.region) || compare(a.name, b.name) || compare(a.start_at ?? "", b.start_at ?? "") || compare(a.id, b.id));
  return { file: { events, generatedAt: new Date(now).toISOString() }, invites, skipped };
}
