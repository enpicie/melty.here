/**
 * The invite endpoint (server/invite.ts, served by functions/api/invite.ts), with R2 and
 * Turnstile faked: what it hands out, and every way it refuses.
 */
import { describe, expect, it, vi } from "vitest";
import { handleInvite, INVITES_KEY, type InviteEnv, type VerifyToken } from "../server/invite.ts";

const INVITES = { ser001: "https://discord.gg/example-monday", odd001: "https://example.com/not-discord" };

function env(invites: unknown = INVITES, secret = "test-secret"): InviteEnv & { reads: string[] } {
  const reads: string[] = [];
  return {
    reads,
    TURNSTILE_SECRET_KEY: secret,
    INVITES: {
      get: async (key: string) => {
        reads.push(key);
        return invites === null ? null : { text: async () => (typeof invites === "string" ? invites : JSON.stringify(invites)) };
      },
    },
  };
}

const post = (body: unknown, ip = "203.0.113.7") =>
  new Request("https://melty.here/api/invite", { method: "POST", headers: { "content-type": "application/json", "CF-Connecting-IP": ip }, body: typeof body === "string" ? body : JSON.stringify(body) });

const pass: VerifyToken = async () => true;
const fail: VerifyToken = async () => false;

async function answer(res: Response) {
  return { status: res.status, body: (await res.json()) as Record<string, unknown>, cache: res.headers.get("cache-control") };
}

describe("handleInvite", () => {
  it("hands out one event's invite once Turnstile passes", async () => {
    const verify = vi.fn(pass);
    const e = env();
    expect(await answer(await handleInvite(post({ id: "ser001", token: "t" }), e, verify))).toEqual({ status: 200, body: { url: INVITES.ser001 }, cache: "no-store" });
    expect(verify).toHaveBeenCalledWith("t", "test-secret", "203.0.113.7");
    expect(e.reads).toEqual([INVITES_KEY]);
  });

  it("refuses a failed check, and doesn't read the invites at all", async () => {
    const e = env();
    expect((await answer(await handleInvite(post({ id: "ser001", token: "t" }), e, fail))).status).toBe(403);
    expect(e.reads).toEqual([]);
  });

  it("refuses everything when no secret is configured", async () => {
    const verify = vi.fn(pass);
    expect((await handleInvite(post({ id: "ser001", token: "t" }), env(INVITES, ""), verify)).status).toBe(403);
    expect(verify).not.toHaveBeenCalled();
  });

  it("rejects a malformed request before checking any token", async () => {
    const verify = vi.fn(pass);
    for (const body of ["not json", {}, { id: "ser001" }, { token: "t" }, { id: "has space", token: "t" }, { id: "ser001", token: "" }, { id: "ser001", token: "x".repeat(2049) }, { id: 5, token: "t" }]) {
      expect((await handleInvite(post(body), env(), verify)).status).toBe(400);
    }
    expect(verify).not.toHaveBeenCalled();
  });

  it("says 404 for an event with no invite, or one that isn't a Discord invite", async () => {
    expect((await handleInvite(post({ id: "nope01", token: "t" }), env(), pass)).status).toBe(404);
    expect((await handleInvite(post({ id: "odd001", token: "t" }), env(), pass)).status).toBe(404);
    // Not an own property: an inherited name is not an invite.
    expect((await handleInvite(post({ id: "constructor", token: "t" }), env(), pass)).status).toBe(404);
  });

  it("says 503 when the invites file is missing or broken", async () => {
    expect((await handleInvite(post({ id: "ser001", token: "t" }), env(null), pass)).status).toBe(503);
    expect((await handleInvite(post({ id: "ser001", token: "t" }), env("{broken"), pass)).status).toBe(503);
  });
});
