/**
 * The invite endpoint's logic (POST /api/invite), kept apart from the Worker that routes to it
 * (server/site.ts) so it is tested without Cloudflare.
 *
 * A visitor's browser sends {"id": "<event id>", "token": "<Turnstile token>"}. The token is
 * checked with Cloudflare first; only then is that one event's invite read from the private
 * R2 bucket (invites.json, written by the publisher) and returned. So a bot that scrapes the
 * page or events.json finds no invites, and one that calls this endpoint has to pass
 * Turnstile for every single invite.
 *
 * Answers: 200 {"url"}; 400 a malformed request; 403 the check failed (a bot, or an expired
 * or reused token); 404 no invite for that event; 500 the Worker has no TURNSTILE_SECRET_KEY;
 * 503 Turnstile can't be reached, or the invites file can't be read. The 500 and 503s are
 * logged (Worker Observability) so a broken setup shows why; a 403 logs Cloudflare's error
 * codes. Never logs a token or an invite.
 */
import { discordInviteCode } from "../src/shared/events.ts";

/** The slice of Cloudflare's R2 binding this uses. */
export interface DataBucket {
  get(key: string): Promise<{ text(): Promise<string> } | null>;
}

export interface InviteEnv {
  /** R2 binding to the private bucket (melty-here) the publisher writes to. */
  DATA: DataBucket;
  /** Turnstile secret key (a Worker secret). */
  TURNSTILE_SECRET_KEY: string;
}

/**
 * A Turnstile check's outcome: "pass"; "fail" (Cloudflare said no; `codes` are its
 * error-codes, safe to log); "unavailable" (Cloudflare couldn't be reached or answered oddly).
 */
export type Verdict = { result: "pass" } | { result: "fail"; codes: string[] } | { result: "unavailable"; why: string };

/** Checks a Turnstile token with Cloudflare. */
export type VerifyToken = (token: string, secret: string, ip: string | null) => Promise<Verdict>;

/** How long siteverify may take before the check counts as unavailable. */
export const SITEVERIFY_TIMEOUT_MS = 5_000;

export const INVITES_KEY = "invites.json";
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Cloudflare's siteverify call (https://developers.cloudflare.com/turnstile/get-started/server-side-validation/). */
export const verifyTurnstile: VerifyToken = async (token, secret, ip) => {
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  let body: { success?: unknown; "error-codes"?: unknown };
  try {
    const res = await fetch(SITEVERIFY, { method: "POST", body: form, signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS) });
    if (!res.ok) return { result: "unavailable", why: `siteverify answered ${res.status}` };
    body = (await res.json()) as typeof body;
  } catch (error) {
    return { result: "unavailable", why: `siteverify unreachable: ${(error as Error).name}` };
  }
  if (body.success === true) return { result: "pass" };
  const codes = Array.isArray(body["error-codes"]) ? body["error-codes"].filter((code): code is string => typeof code === "string") : [];
  return { result: "fail", codes };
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
  if (!env.TURNSTILE_SECRET_KEY) {
    console.error("[invite] TURNSTILE_SECRET_KEY is not set on the Worker: every invite is refused until it is (Settings → Variables and Secrets)");
    return json(500, { error: "The bot check isn't set up." });
  }
  const verdict = await verify(token, env.TURNSTILE_SECRET_KEY, request.headers.get("CF-Connecting-IP"));
  if (verdict.result === "unavailable") {
    console.error(`[invite] Turnstile check unavailable: ${verdict.why}`);
    return json(503, { error: "The bot check is unavailable right now." });
  }
  if (verdict.result === "fail") {
    // Cloudflare's codes say why (invalid-input-secret means the Worker's secret is wrong).
    console.warn(`[invite] Turnstile check failed: ${verdict.codes.join(", ") || "no codes"}`);
    if (verdict.codes.includes("invalid-input-secret") || verdict.codes.includes("missing-input-secret")) {
      console.error("[invite] TURNSTILE_SECRET_KEY doesn't match the widget: every invite is refused until it does");
      return json(500, { error: "The bot check isn't set up." });
    }
    return json(403, { error: "Verification failed." });
  }

  let invites: Record<string, unknown>;
  try {
    const object = await env.DATA.get(INVITES_KEY);
    if (!object) {
      console.error("[invite] invites.json isn't in the bucket: has the publisher run?");
      return json(503, { error: "Invites aren't available yet." });
    }
    invites = JSON.parse(await object.text()) as Record<string, unknown>;
  } catch (error) {
    console.error(`[invite] invites.json couldn't be read: ${(error as Error).name}`);
    return json(503, { error: "Invites aren't available right now." });
  }
  const url = Object.hasOwn(invites, id) ? invites[id] : undefined;
  if (typeof url !== "string" || discordInviteCode(url) === null) return json(404, { error: "No invite for that event." });
  return json(200, { url });
}
