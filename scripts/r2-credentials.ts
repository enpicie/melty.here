/**
 * The publisher's R2 credentials, derived from the Cloudflare R2 API token at deploy time
 * (workflow-deploy-publisher.yml), so the repo keeps one secret, R2_API_TOKEN (the token
 * value), plus R2_ACCOUNT_ID.
 *
 * Cloudflare's R2 docs, "Get S3 API credentials from an API token"
 * (https://developers.cloudflare.com/r2/api/tokens/):
 *   - Access Key ID: the token's `id`
 *   - Secret Access Key: the SHA-256 hash of the token's `value`
 * The id comes from Cloudflare's token verify endpoint, called with the token itself: the
 * account endpoint for an account token, the user endpoint for a user token.
 *
 * In CI it masks the derived secret and the JSON in the log, then writes the JSON
 * {account_id, access_key_id, secret_access_key}, base64-encoded, to the step output
 * `r2_credentials`; Terraform decodes it into the Secrets Manager secret the Lambda reads
 * (lambda.ts parseR2Secret). It never prints a credential.
 *
 *   R2_API_TOKEN, R2_ACCOUNT_ID   required
 *   CF_API_BASE                   optional, for tests (default Cloudflare's API)
 */
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";

export interface R2Credentials {
  account_id: string;
  access_key_id: string;
  secret_access_key: string;
}

type Fetch = (url: string, init: { headers: Record<string, string> }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";

/** The token's id from Cloudflare's verify endpoints, or null when neither accepts it. */
export async function tokenId(token: string, accountId: string, apiBase: string = CLOUDFLARE_API, fetchImpl: Fetch = fetch): Promise<string | null> {
  for (const path of [`accounts/${encodeURIComponent(accountId)}/tokens/verify`, "user/tokens/verify"]) {
    try {
      const res = await fetchImpl(`${apiBase}/${path}`, { headers: { authorization: `Bearer ${token}` } });
      if (!res.ok) continue;
      const body = (await res.json()) as { success?: unknown; result?: { id?: unknown } };
      if (body.success === true && typeof body.result?.id === "string" && body.result.id) return body.result.id;
    } catch {
      // Try the next endpoint.
    }
  }
  return null;
}

export function secretAccessKey(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export async function deriveR2Credentials(token: string, accountId: string, apiBase?: string, fetchImpl?: Fetch): Promise<R2Credentials> {
  if (!token.trim()) throw new Error("R2_API_TOKEN is empty: set the repo secret to the R2 token's value");
  if (!/^[0-9a-f]{32}$/i.test(accountId.trim())) throw new Error("R2_ACCOUNT_ID isn't a Cloudflare account id (32 hex characters): set the repo secret");
  const id = await tokenId(token.trim(), accountId.trim(), apiBase, fetchImpl);
  if (!id) throw new Error("Cloudflare didn't verify R2_API_TOKEN for R2_ACCOUNT_ID: check both repo secrets (the token's value, and the account it belongs to)");
  return { account_id: accountId.trim(), access_key_id: id, secret_access_key: secretAccessKey(token.trim()) };
}

/**
 * The step output: the credentials JSON, base64-encoded. The org's Terraform action pastes
 * tf_vars inside a double-quoted shell string, which a JSON value's quotes would break (or a
 * crafted one could escape); base64 is only [A-Za-z0-9+/=]. Terraform decodes it.
 */
export function encodeCredentials(credentials: R2Credentials): string {
  return Buffer.from(JSON.stringify(credentials), "utf8").toString("base64");
}

async function main(): Promise<void> {
  try {
    const credentials = await deriveR2Credentials(process.env.R2_API_TOKEN ?? "", process.env.R2_ACCOUNT_ID ?? "", process.env.CF_API_BASE || undefined);
    const encoded = encodeCredentials(credentials);
    // Masked before anything could print them.
    console.log(`::add-mask::${credentials.secret_access_key}`);
    console.log(`::add-mask::${JSON.stringify(credentials)}`);
    console.log(`::add-mask::${encoded}`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `r2_credentials=${encoded}\n`);
    console.log("R2 credentials derived from R2_API_TOKEN.");
  } catch (error) {
    console.log(`::error::${(error as Error).message}`);
    // Not process.exit: let open connections close first (an abrupt exit can crash Node on Windows).
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop()!)) await main();
