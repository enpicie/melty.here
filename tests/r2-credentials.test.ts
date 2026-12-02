/**
 * Deriving the publisher's R2 credentials from the token (scripts/r2-credentials.ts), with
 * Cloudflare's verify endpoints faked. The live check is the release run itself.
 */
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { deriveR2Credentials, encodeCredentials, secretAccessKey, tokenId } from "../scripts/r2-credentials.ts";

const ACCOUNT = "0123456789abcdef0123456789abcdef";
const TOKEN = "example-token-value";

/** A fake Cloudflare API: `answers` maps a path suffix to its JSON (missing: 404). */
function api(answers: Record<string, unknown>) {
  const calls: { url: string; auth: string }[] = [];
  const fetchImpl = vi.fn(async (url: string, init: { headers: Record<string, string> }) => {
    calls.push({ url, auth: init.headers.authorization ?? "" });
    const key = Object.keys(answers).find((suffix) => url.endsWith(suffix));
    return { ok: key !== undefined, json: async () => (key === undefined ? {} : answers[key]) };
  });
  return { calls, fetchImpl };
}

describe("secretAccessKey", () => {
  it("is the SHA-256 hex of the token value, as Cloudflare's docs give it", () => {
    expect(secretAccessKey(TOKEN)).toBe(createHash("sha256").update(TOKEN).digest("hex"));
    expect(secretAccessKey(TOKEN)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("encodeCredentials", () => {
  it("is base64 only, safe inside the Terraform action's double-quoted shell string, and decodes back", () => {
    const credentials = { account_id: ACCOUNT, access_key_id: 'id"with$quotes`and\\', secret_access_key: secretAccessKey(TOKEN) };
    const encoded = encodeCredentials(credentials);
    expect(encoded).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(JSON.parse(Buffer.from(encoded, "base64").toString("utf8"))).toEqual(credentials);
  });
});

describe("tokenId", () => {
  it("asks the account endpoint first, with the token as bearer", async () => {
    const { calls, fetchImpl } = api({ [`accounts/${ACCOUNT}/tokens/verify`]: { success: true, result: { id: "tok-account" } } });
    expect(await tokenId(TOKEN, ACCOUNT, "https://cf.test", fetchImpl)).toBe("tok-account");
    expect(calls).toEqual([{ url: `https://cf.test/accounts/${ACCOUNT}/tokens/verify`, auth: `Bearer ${TOKEN}` }]);
  });

  it("falls back to the user endpoint for a user token", async () => {
    const { fetchImpl } = api({ "user/tokens/verify": { success: true, result: { id: "tok-user" } } });
    expect(await tokenId(TOKEN, ACCOUNT, "https://cf.test", fetchImpl)).toBe("tok-user");
  });

  it("returns null when neither endpoint verifies it", async () => {
    const { fetchImpl } = api({ [`accounts/${ACCOUNT}/tokens/verify`]: { success: false, errors: [{ code: 1000 }] } });
    expect(await tokenId(TOKEN, ACCOUNT, "https://cf.test", fetchImpl)).toBeNull();
  });
});

describe("deriveR2Credentials", () => {
  it("gives the publisher's JSON: account id, token id, hashed token", async () => {
    const { fetchImpl } = api({ [`accounts/${ACCOUNT}/tokens/verify`]: { success: true, result: { id: "tok-account" } } });
    expect(await deriveR2Credentials(`  ${TOKEN}\n`, ACCOUNT, "https://cf.test", fetchImpl)).toEqual({
      account_id: ACCOUNT,
      access_key_id: "tok-account",
      secret_access_key: secretAccessKey(TOKEN),
    });
  });

  it("says which repo secret is wrong, without echoing any value", async () => {
    const { fetchImpl } = api({});
    await expect(deriveR2Credentials("", ACCOUNT, "https://cf.test", fetchImpl)).rejects.toThrow("R2_API_TOKEN is empty");
    await expect(deriveR2Credentials(TOKEN, "not-an-account", "https://cf.test", fetchImpl)).rejects.toThrow("R2_ACCOUNT_ID isn't a Cloudflare account id");
    const failure = deriveR2Credentials(TOKEN, ACCOUNT, "https://cf.test", fetchImpl);
    await expect(failure).rejects.toThrow("Cloudflare didn't verify R2_API_TOKEN");
    await failure.catch((error: Error) => expect(error.message).not.toContain(TOKEN));
  });
});
