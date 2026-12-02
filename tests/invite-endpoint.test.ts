/**
 * The invite endpoint (server/invite.ts, routed by server/site.ts), with R2 and
 * Turnstile faked: what it hands out, and every way it refuses.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleInvite, INVITES_KEY, verifyTurnstile, type InviteEnv, type VerifyToken } from "../server/invite.ts";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Every log line written during `run`, for checking what an outage leaves behind. */
async function logsOf(run: () => Promise<unknown>): Promise<string> {
  const lines: string[] = [];
  for (const level of ["log", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void lines.push(args.join(" ")));
  await run();
  return lines.join(" | ");
}

const INVITES = { ser001: "https://discord.gg/example-monday", odd001: "https://example.com/not-discord" };

function env(invites: unknown = INVITES, secret = "test-secret"): InviteEnv & { reads: string[] } {
  const reads: string[] = [];
  return {
    reads,
    TURNSTILE_SECRET_KEY: secret,
    DATA: {
      get: async (key: string) => {
        reads.push(key);
        return invites === null ? null : { text: async () => (typeof invites === "string" ? invites : JSON.stringify(invites)) };
      },
    },
  };
}

const post = (body: unknown, ip = "203.0.113.7") =>
  new Request("https://melty.here/api/invite", { method: "POST", headers: { "content-type": "application/json", "CF-Connecting-IP": ip }, body: typeof body === "string" ? body : JSON.stringify(body) });

const pass: VerifyToken = async () => ({ result: "pass" });
const fail: VerifyToken = async () => ({ result: "fail", codes: ["invalid-input-response"] });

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

  it("says the setup is broken, and logs why, when no secret is configured", async () => {
    const verify = vi.fn(pass);
    let res: Response | undefined;
    const logs = await logsOf(async () => (res = await handleInvite(post({ id: "ser001", token: "t" }), env(INVITES, ""), verify)));
    expect(res!.status).toBe(500);
    expect(logs).toContain("TURNSTILE_SECRET_KEY is not set");
    expect(verify).not.toHaveBeenCalled();
  });

  it("tells a Turnstile outage (503) apart from a failed check (403), and logs it", async () => {
    const down: VerifyToken = async () => ({ result: "unavailable", why: "siteverify unreachable: TimeoutError" });
    let res: Response | undefined;
    const logs = await logsOf(async () => (res = await handleInvite(post({ id: "ser001", token: "secret-token" }), env(), down)));
    expect(res!.status).toBe(503);
    expect(logs).toContain("unavailable: siteverify unreachable: TimeoutError");
    expect(logs).not.toContain("secret-token");
  });

  it("treats a wrong secret as a broken setup, not a bot", async () => {
    const wrongSecret: VerifyToken = async () => ({ result: "fail", codes: ["invalid-input-secret"] });
    let res: Response | undefined;
    const logs = await logsOf(async () => (res = await handleInvite(post({ id: "ser001", token: "t" }), env(), wrongSecret)));
    expect(res!.status).toBe(500);
    expect(logs).toContain("doesn't match the widget");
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

describe("verifyTurnstile", () => {
  const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it("passes, fails with Cloudflare's codes, or is unavailable", async () => {
    vi.stubGlobal("fetch", reply({ success: true }));
    expect(await verifyTurnstile("t", "s", null)).toEqual({ result: "pass" });
    vi.stubGlobal("fetch", reply({ success: false, "error-codes": ["timeout-or-duplicate"] }));
    expect(await verifyTurnstile("t", "s", null)).toEqual({ result: "fail", codes: ["timeout-or-duplicate"] });
    vi.stubGlobal("fetch", reply({}, 502));
    expect(await verifyTurnstile("t", "s", null)).toEqual({ result: "unavailable", why: "siteverify answered 502" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new DOMException("timed out", "TimeoutError"); }));
    expect(await verifyTurnstile("t", "s", null)).toEqual({ result: "unavailable", why: "siteverify unreachable: TimeoutError" });
  });

  it("gives up on Cloudflare after a time limit", async () => {
    const fetchMock = vi.fn(async (_url: string, init: { signal?: AbortSignal }) => {
      expect(init.signal).toBeInstanceOf(AbortSignal);
      return new Response(JSON.stringify({ success: true }));
    });
    vi.stubGlobal("fetch", fetchMock);
    await verifyTurnstile("t", "s", "203.0.113.7");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
