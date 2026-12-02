/**
 * The melty.here Worker (wrangler.jsonc). Static assets answer everything except /api/*,
 * which comes here first:
 *   POST /api/invite   the invite endpoint (server/invite.ts): Turnstile, then one invite
 *   anything else      under /api/: 404, or 405 for a method other than POST on /api/invite
 * Anything else reaching the Worker (it shouldn't, given run_worker_first) goes to the assets.
 */
import { handleInvite, type InvitesBucket } from "../server/invite.ts";

/** The slice of the static-assets binding this uses. */
interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface WorkerEnv {
  ASSETS: AssetsBinding;
  INVITES: InvitesBucket;
  TURNSTILE_SECRET_KEY: string;
}

export async function handle(request: Request, env: WorkerEnv): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === "/api/invite") {
    if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: { allow: "POST" } });
    return handleInvite(request, env);
  }
  if (pathname === "/api" || pathname.startsWith("/api/")) return new Response("Not Found", { status: 404 });
  return env.ASSETS.fetch(request);
}

export default { fetch: handle };
