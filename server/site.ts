/**
 * The melty.here Worker's routing (worker/index.ts is the entry, wrangler.jsonc the config).
 * It lives here, not in the entry, because the Workers runtime treats every export of the
 * entry module as an entry point and refuses one that isn't a handler.
 *
 * Static assets answer everything except the two
 * paths that come here first:
 *   GET/HEAD /events.json   events.json from the private bucket (DATA), as the publisher
 *                           wrote it; the bucket is never public, and this is the only file
 *                           served from it (invites.json never is)
 *   POST /api/invite        the invite endpoint (server/invite.ts): Turnstile, then one invite
 *   anything else under /api/: 404; other methods on those two paths: 405
 * Anything else reaching the Worker (it shouldn't, given run_worker_first) goes to the assets.
 */
import { handleInvite, type DataBucket } from "./invite.ts";

/** The slice of the static-assets binding this uses. */
interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface WorkerEnv {
  ASSETS: AssetsBinding;
  DATA: DataBucket;
  TURNSTILE_SECRET_KEY: string;
}

export const EVENTS_KEY = "events.json";

function methodNotAllowed(allow: string): Response {
  return new Response("Method Not Allowed", { status: 405, headers: { allow } });
}

/**
 * events.json, cached for a minute by browsers (the same max-age the publisher sets), so an
 * edit in teatime reaches visitors within about a minute. 503 until the publisher has run once.
 */
async function events(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed("GET, HEAD");
  const headers = { "content-type": "application/json; charset=utf-8" };
  const unavailable = (error: string) => new Response(JSON.stringify({ error }), { status: 503, headers: { ...headers, "cache-control": "no-store" } });
  let body: string | null;
  try {
    const object = await env.DATA.get(EVENTS_KEY);
    if (!object) {
      console.error("[events] events.json isn't in the bucket: has the publisher run?");
      return unavailable("Events aren't published yet.");
    }
    body = request.method === "HEAD" ? null : await object.text();
  } catch (error) {
    // A brief R2 error: the page shows its own "couldn't load" with a retry, not a raw 500.
    console.error(`[events] events.json couldn't be read: ${(error as Error).name}`);
    return unavailable("Events couldn't be read right now.");
  }
  return new Response(body, { status: 200, headers: { ...headers, "cache-control": "public, max-age=60" } });
}

export async function handle(request: Request, env: WorkerEnv): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === "/events.json") return events(request, env);
  if (pathname === "/api/invite") {
    if (request.method !== "POST") return methodNotAllowed("POST");
    return handleInvite(request, env);
  }
  if (pathname === "/api" || pathname.startsWith("/api/")) return new Response("Not Found", { status: 404 });
  return env.ASSETS.fetch(request);
}

