/**
 * The Worker's routing (worker/index.ts): the invite endpoint on POST /api/invite, 405 and
 * 404 for the rest of /api, and the static site for everything else. The endpoint itself is
 * tests/invite-endpoint.test.ts.
 */
import { describe, expect, it, vi } from "vitest";
import { handle, type WorkerEnv } from "../worker/index.ts";

function env(): WorkerEnv & { assets: ReturnType<typeof vi.fn> } {
  const assets = vi.fn(async () => new Response("asset", { status: 200 }));
  return {
    assets,
    ASSETS: { fetch: assets },
    INVITES: { get: async () => null },
    TURNSTILE_SECRET_KEY: "",
  };
}

const at = (path: string, method = "GET", body?: string) => new Request(`https://melty.here${path}`, { method, body, headers: body ? { "content-type": "application/json" } : undefined });

describe("the Worker", () => {
  it("sends POST /api/invite to the invite endpoint", async () => {
    const e = env();
    // No secret configured: the endpoint refuses, and never touches the site's files.
    expect((await handle(at("/api/invite", "POST", JSON.stringify({ id: "abc123", token: "t" })), e)).status).toBe(403);
    expect(e.assets).not.toHaveBeenCalled();
  });

  it("allows only POST on /api/invite, and has nothing else under /api", async () => {
    const res = await handle(at("/api/invite"), env());
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
    expect((await handle(at("/api/other"), env())).status).toBe(404);
    expect((await handle(at("/api"), env())).status).toBe(404);
  });

  it("hands every other path to the static site", async () => {
    const e = env();
    for (const path of ["/", "/aacc", "/lumina", "/apiary"]) expect(await (await handle(at(path), e)).text()).toBe("asset");
    expect(e.assets).toHaveBeenCalledTimes(4);
  });
});
