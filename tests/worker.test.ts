/**
 * The Worker's routing (server/site.ts, behind worker/index.ts): events.json from the private bucket, the invite
 * endpoint on POST /api/invite, 405 and 404 for the rest, and the static site for everything
 * else. The endpoint itself is tests/invite-endpoint.test.ts.
 */
import { describe, expect, it, vi } from "vitest";
import worker from "../worker/index.ts";
import { handle, type WorkerEnv } from "../server/site.ts";

const EVENTS = JSON.stringify({ events: [], generatedAt: "2026-12-02T00:00:00Z" });
const INVITES = JSON.stringify({ abc123: "https://discord.gg/secret-invite" });

function env(files: Record<string, string> = { "events.json": EVENTS, "invites.json": INVITES }): WorkerEnv & { assets: ReturnType<typeof vi.fn>; reads: string[] } {
  const assets = vi.fn(async () => new Response("asset", { status: 200 }));
  const reads: string[] = [];
  return {
    assets,
    reads,
    ASSETS: { fetch: assets },
    DATA: {
      get: async (key: string) => {
        reads.push(key);
        return Object.hasOwn(files, key) ? { text: async () => files[key]! } : null;
      },
    },
    TURNSTILE_SECRET_KEY: "",
  };
}

const at = (path: string, method = "GET", body?: string) => new Request(`https://melty.here${path}`, { method, body, headers: body ? { "content-type": "application/json" } : undefined });

describe("the Worker", () => {
  it("exports only its fetch handler from the entry, as the runtime requires", () => {
    expect(Object.keys(worker)).toEqual(["fetch"]);
    expect(worker.fetch).toBe(handle);
  });

  it("serves events.json from the bucket, cached for a minute", async () => {
    const e = env();
    const res = await handle(at("/events.json"), e);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(EVENTS);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    expect(e.reads).toEqual(["events.json"]);
    const head = await handle(at("/events.json", "HEAD"), env());
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
  });

  it("answers a brief R2 error with a 503 the page can retry, not a crash", async () => {
    const e = env();
    e.DATA = { get: async () => { throw new Error("R2 hiccup"); } };
    const logs = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handle(at("/events.json"), e);
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(logs).toHaveBeenCalledOnce();
    logs.mockRestore();
  });

  it("says 503 until the publisher has written events.json", async () => {
    const res = await handle(at("/events.json"), env({}));
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("never serves the invites file or anything else in the bucket", async () => {
    for (const path of ["/invites.json", "/events.json/../invites.json", "/api/invites.json", "/data/invites.json"]) {
      const e = env();
      const res = await handle(at(path), e);
      expect(await res.text()).not.toContain("secret-invite");
      expect(e.reads).not.toContain("invites.json");
    }
  });

  it("sends POST /api/invite to the invite endpoint", async () => {
    const e = env();
    // No secret configured: the endpoint says the setup is broken, and reads nothing.
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await handle(at("/api/invite", "POST", JSON.stringify({ id: "abc123", token: "t" })), e)).status).toBe(500);
    expect(e.reads).toEqual([]);
    expect(e.assets).not.toHaveBeenCalled();
  });

  it("allows only the right methods, and has nothing else under /api", async () => {
    const invite = await handle(at("/api/invite"), env());
    expect(invite.status).toBe(405);
    expect(invite.headers.get("allow")).toBe("POST");
    const events = await handle(at("/events.json", "POST", "{}"), env());
    expect(events.status).toBe(405);
    expect(events.headers.get("allow")).toBe("GET, HEAD");
    expect((await handle(at("/api/other"), env())).status).toBe(404);
    expect((await handle(at("/api"), env())).status).toBe(404);
  });

  it("hands every other path to the static site", async () => {
    const e = env();
    for (const path of ["/", "/aacc", "/lumina", "/apiary", "/invites.json"]) expect(await (await handle(at(path), e)).text()).toBe("asset");
    expect(e.assets).toHaveBeenCalledTimes(5);
  });
});
