/**
 * The invite endpoint's logic (POST /api/invite), kept apart from the Pages Function wrapper
 * (functions/api/invite.ts) so it is tested without Cloudflare. It lives outside functions/
 * because Pages turns every file in there into a route.
 *
 * A visitor's browser sends {"id": "<event id>", "token": "<Turnstile token>"}. The token is
 * checked with Cloudflare first; only then is that one event's invite read from the private
 * R2 bucket (invites.json, written by the publisher) and returned. So a bot that scrapes the
 * page or events.json finds no invites, and one that calls this endpoint has to pass
 * Turnstile for every single invite.
 *
 * Answers: 200 {"url"}; 400 a malformed request; 403 the check failed; 404 no invite for that
 * event; 503 the invites file can't be read. Never says why a token failed, and never logs
 * a token or an invite.
 */
import { discordInviteCode } from "../src/shared/events.ts";

/** The slice of Cloudflare's R2 binding this uses. */
export interface InvitesBucket {
  get(key: string): Promise<{ text(): Promise<string> } | null>;
}

export interface InviteEnv {
  /** R2 binding to the private bucket (meltyhere-private). */
  INVITES: InvitesBucket;
  /** Turnstile secret key (a Pages secret). */
  TURNSTILE_SECRET_KEY: string;
}

/** Checks a Turnstile token with Cloudflare; true only when it passed. */
export type VerifyToken = (token: string, secret: string, ip: string | null) => Promise<boolean>;

export const INVITES_KEY = "invites.json";
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Cloudflare's siteverify call (https://developers.cloudflare.com/turnstile/get-started/server-side-validation/). */
export const verifyTurnstile: VerifyToken = async (token, secret, ip) => {
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  try {
    const res = await fetch(SITEVERIFY, { method: "POST", body: form });
    const body = (await res.json()) as { success?: unknown };
    return body.success === true;
  } catch {
    return false;
  }
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

// PLACEHOLDER: wording (the page shows its own message; these are for the network log)
export async function handleInvite(request: Request, env: InviteEnv, verify: VerifyToken = verifyTurnstile): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "Bad request." });
  }
  const { id, token } = (body ?? {}) as { id?: unknown; token?: unknown };
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(id) || typeof token !== "string" || token.length === 0 || token.length > 2048) {
    return json(400, { error: "Bad request." });
  }
  if (!env.TURNSTILE_SECRET_KEY || !(await verify(token, env.TURNSTILE_SECRET_KEY, request.headers.get("CF-Connecting-IP")))) {
    return json(403, { error: "Verification failed." });
  }

  let invites: Record<string, unknown>;
  try {
    const object = await env.INVITES.get(INVITES_KEY);
    if (!object) return json(503, { error: "Invites aren't available yet." });
    invites = JSON.parse(await object.text()) as Record<string, unknown>;
  } catch {
    return json(503, { error: "Invites aren't available right now." });
  }
  const url = Object.hasOwn(invites, id) ? invites[id] : undefined;
  if (typeof url !== "string" || discordInviteCode(url) === null) return json(404, { error: "No invite for that event." });
  return json(200, { url });
}
