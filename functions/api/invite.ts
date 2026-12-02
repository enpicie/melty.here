/**
 * Cloudflare Pages Function: POST /api/invite (server/invite.ts has the logic).
 * Only POST is defined, so Pages answers any other method with 405.
 *
 * Bindings, set in the Pages project (docs/cloudflare-runbook.md):
 *   INVITES               R2 bucket binding to meltyhere-private
 *   TURNSTILE_SECRET_KEY  secret
 */
import { handleInvite, type InviteEnv } from "../../server/invite.ts";

export const onRequestPost = (context: { request: Request; env: InviteEnv }): Promise<Response> => handleInvite(context.request, context.env);
