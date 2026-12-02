/**
 * The publisher Lambda's logic (publisher/publisher.ts) and its secret parsing
 * (publisher/lambda.ts), with the table and R2 faked. The deployed run is checked with a
 * dry-run invoke (docs/cloudflare-runbook.md).
 */
import { describe, expect, it, vi } from "vitest";
import { fixtureItems } from "../dev/fixture.ts";
import { isAuthError, parseR2Secret, withFreshCredentialsOnAuthError } from "../publisher/lambda.ts";
import { EVENTS_KEY, INVITES_KEY, runPublisher, type PutOptions } from "../publisher/publisher.ts";

const NOW = Date.parse("2026-12-01T18:00:00Z");
const CONFIG = { bucket: "melty-here" };

function fakes() {
  const writes: { bucket: string; key: string; body: string; options: PutOptions }[] = [];
  const lines: string[] = [];
  return {
    writes,
    lines,
    deps: {
      scan: async () => fixtureItems(NOW),
      put: async (bucket: string, key: string, body: string, options: PutOptions) => void writes.push({ bucket, key, body, options }),
      log: (line: string) => void lines.push(line),
    },
  };
}

describe("runPublisher", () => {
  it("writes the invites first, then the events file, both to the private bucket", async () => {
    const { deps, writes } = fakes();
    const summary = await runPublisher(deps, CONFIG, NOW, false);
    expect(writes.map((write) => `${write.bucket}/${write.key}`)).toEqual([`melty-here/${INVITES_KEY}`, `melty-here/${EVENTS_KEY}`]);
    expect(summary).toEqual({ dryRun: false, items: 15, events: 11, skipped: 4, invites: 4 });

    const [invites, events] = writes;
    expect(Object.keys(JSON.parse(invites!.body)).sort()).toEqual(["live01", "reg001", "ser001", "ser003"]);
    expect(invites!.options.cacheControl).toBe("no-store");
    expect(JSON.parse(events!.body).events).toHaveLength(11);
    expect(events!.options).toEqual({ contentType: "application/json; charset=utf-8", cacheControl: "public, max-age=60" });
    // No invite in the public file.
    for (const invite of Object.values(JSON.parse(invites!.body) as Record<string, string>)) expect(events!.body).not.toContain(invite);
  });

  it("writes nothing on a dry run, and still counts", async () => {
    const { deps, writes, lines } = fakes();
    const summary = await runPublisher(deps, CONFIG, NOW, true);
    expect(writes).toEqual([]);
    expect(summary).toEqual({ dryRun: true, items: 15, events: 11, skipped: 4, invites: 4 });
    expect(lines[0]).toContain("dry run: nothing written");
  });

  it("logs counts only, never an invite, a name or an id", async () => {
    const { deps, lines } = fakes();
    await runPublisher(deps, CONFIG, NOW, false);
    const text = lines.join("\n");
    expect(text).not.toMatch(/discord\.gg|discord\.com\/invite|Example|ser001|1234567890/);
  });

  it("fails the run when a write fails, so the stream retries", async () => {
    const { deps } = fakes();
    deps.put = vi.fn(async () => {
      throw new Error("R2 down");
    });
    await expect(runPublisher(deps, CONFIG, NOW, false)).rejects.toThrow("R2 down");
  });
});

describe("parseR2Secret", () => {
  const good = { account_id: "a", access_key_id: "k", secret_access_key: "s" };

  it("reads the three values", () => {
    expect(parseR2Secret(JSON.stringify(good))).toEqual(good);
  });

  it("says what is wrong without echoing any value", () => {
    expect(() => parseR2Secret(undefined)).toThrow("has no value yet");
    expect(() => parseR2Secret("not json")).toThrow("isn't JSON");
    expect(() => parseR2Secret(JSON.stringify({ ...good, secret_access_key: "" }))).toThrow("missing secret_access_key");
    try {
      parseR2Secret(JSON.stringify({ account_id: "visible-account", access_key_id: "visible-key" }));
    } catch (error) {
      expect((error as Error).message).not.toContain("visible");
    }
  });
});

describe("a credential change while the Lambda is warm", () => {
  it("recognises R2's auth errors, by name or status", () => {
    expect(isAuthError({ name: "InvalidAccessKeyId" })).toBe(true);
    expect(isAuthError({ name: "SignatureDoesNotMatch" })).toBe(true);
    expect(isAuthError({ name: "Whatever", $metadata: { httpStatusCode: 403 } })).toBe(true);
    expect(isAuthError({ name: "InternalError", $metadata: { httpStatusCode: 500 } })).toBe(false);
    expect(isAuthError(new Error("socket hang up"))).toBe(false);
    expect(isAuthError(null)).toBe(false);
  });

  it("rereads the secret and retries once after an auth error", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const reset = vi.fn();
    let calls = 0;
    const attempt = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw Object.assign(new Error("old key"), { name: "InvalidAccessKeyId" });
      return "written";
    });
    expect(await withFreshCredentialsOnAuthError(attempt, reset)).toBe("written");
    expect(reset).toHaveBeenCalledOnce();
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("doesn't retry other errors, and gives up after a second auth error", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const reset = vi.fn();
    await expect(withFreshCredentialsOnAuthError(async () => { throw new Error("R2 down"); }, reset)).rejects.toThrow("R2 down");
    expect(reset).not.toHaveBeenCalled();
    const denied = vi.fn(async () => { throw Object.assign(new Error("denied"), { name: "AccessDenied" }); });
    await expect(withFreshCredentialsOnAuthError(denied, reset)).rejects.toThrow("denied");
    expect(denied).toHaveBeenCalledTimes(2);
  });
});
