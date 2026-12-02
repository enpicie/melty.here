/**
 * The publisher: teatime's table -> the site's files in Cloudflare R2. It runs on every
 * record of teatime's DynamoDB stream (KEYS_ONLY: the records say only which item changed,
 * so it ignores them, rescans the whole small table and republishes everything) and on demand.
 *
 * into one private R2 bucket (melty-here), never public itself:
 *   events.json    what the page reads; the site's Worker serves it at /events.json
 *   invites.json   Discord invites by event id; read only by the invite endpoint
 *                  (server/invite.ts), never served
 *
 * The conversion is src/shared/publish.ts, the one the dev site and the tests run.
 *
 * Everything outside (the table, R2) comes in as `PublisherDeps`, so the logic is tested
 * without AWS or Cloudflare; lambda.ts wires the real clients.
 */
import { publish, type RawItem } from "../src/shared/publish.ts";

export const EVENTS_KEY = "events.json";
export const INVITES_KEY = "invites.json";

export interface PublisherConfig {
  /** The private R2 bucket both files go in. */
  bucket: string;
}

export interface PutOptions {
  contentType: string;
  cacheControl: string;
}

export interface PublisherDeps {
  /** Every item in the table (the scan follows LastEvaluatedKey). */
  scan: () => Promise<RawItem[]>;
  /** Writes one object to R2. Only called when not a dry run. */
  put: (bucket: string, key: string, body: string, options: PutOptions) => Promise<void>;
  log: (line: string) => void;
}

export interface PublishSummary {
  dryRun: boolean;
  items: number;
  events: number;
  skipped: number;
  invites: number;
}

/**
 * Scan, publish, and (unless `dryRun`) write the two files. The invites go first, so an
 * event never appears with a Discord button whose invite isn't there yet. Logs counts
 * only: never an invite, a name or an id.
 */
export async function runPublisher(deps: PublisherDeps, config: PublisherConfig, now: number, dryRun: boolean): Promise<PublishSummary> {
  const items = await deps.scan();
  const { file, invites, skipped } = publish(items, now);
  const summary: PublishSummary = { dryRun, items: items.length, events: file.events.length, skipped, invites: Object.keys(invites).length };
  if (!dryRun) {
    await deps.put(config.bucket, INVITES_KEY, JSON.stringify(invites), { contentType: "application/json; charset=utf-8", cacheControl: "no-store" });
    // A minute's cache (the Worker passes it on): an edit reaches visitors within about a minute.
    await deps.put(config.bucket, EVENTS_KEY, JSON.stringify(file), { contentType: "application/json; charset=utf-8", cacheControl: "public, max-age=60" });
  }
  deps.log(`[publisher] ${dryRun ? "dry run: nothing written; " : ""}scanned ${summary.items} item(s); ${summary.events} event(s) published, ${summary.skipped} left out by the rules, ${summary.invites} invite(s) kept private`);
  return summary;
}
