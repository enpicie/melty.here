/**
 * Asking for an event's Discord invite. The invite is never in events.json or the page; the
 * endpoint hands it out one event at a time, and in production only after a Turnstile check
 * (not wired yet: the token parameter is where it goes).
 */
import { discordInviteCode } from "./shared/events.ts";

export const INVITE_URL: string = import.meta.env.VITE_INVITE_URL || "/api/invite";

export class InviteError extends Error {}

/** The invite link for event `id`, checked to be a Discord invite before the page shows it. */
export async function requestInvite(id: string, token?: string, url: string = INVITE_URL): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(token === undefined ? { id } : { id, token }),
    });
  } catch {
    // PLACEHOLDER: wording
    throw new InviteError("Couldn't reach the server. Try again.");
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Not JSON: handled below.
  }
  const invite = (body as { url?: unknown } | null)?.url;
  // PLACEHOLDER: wording
  if (!res.ok || typeof invite !== "string" || discordInviteCode(invite) === null) throw new InviteError("The invite isn't available right now.");
  return invite;
}
