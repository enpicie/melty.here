/**
 * The publisher's Lambda entry (handler "index.handler" in the esbuild bundle): the real
 * DynamoDB scan, Secrets Manager and R2 clients around publisher.ts.
 *
 * Invoked two ways:
 *   - by teatime's DynamoDB stream (terraform/publisher: the event source mapping); the
 *     records are ignored, any change means "republish everything";
 *   - by hand: `aws lambda invoke --function-name meltyhere-publisher-prod ...` with
 *     `{"dryRun": true}` to scan and count without writing (needs no R2 credentials), or
 *     `{}` to publish now.
 * A failure throws, so the stream retries (terraform sets how many times).
 *
 * Environment (terraform/publisher/main.tf):
 *   TABLE_NAME, TABLE_REGION        teatime's table
 *   R2_SECRET_ID                    Secrets Manager secret: JSON {account_id, access_key_id,
 *                                   secret_access_key}, an R2 API token scoped to the buckets
 *   R2_PUBLIC_BUCKET, R2_PRIVATE_BUCKET
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";
import type { RawItem } from "../src/shared/publish.ts";
import { runPublisher, type PublishSummary } from "./publisher.ts";

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export interface R2Credentials {
  account_id: string;
  access_key_id: string;
  secret_access_key: string;
}

/** The R2 credentials out of the secret's JSON, or a clear error naming what is missing (never the values). */
export function parseR2Secret(text: string | undefined): R2Credentials {
  if (!text) throw new Error("the R2 secret has no value yet (see docs/cloudflare-runbook.md)");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("the R2 secret isn't JSON");
  }
  const record = (parsed ?? {}) as Record<string, unknown>;
  const missing = ["account_id", "access_key_id", "secret_access_key"].filter((key) => typeof record[key] !== "string" || record[key] === "");
  if (missing.length > 0) throw new Error(`the R2 secret is missing ${missing.join(", ")}`);
  return record as unknown as R2Credentials;
}

const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.TABLE_REGION || process.env.AWS_REGION }));
let r2: S3Client | undefined;

/** The R2 client, from the secret, made once per warm Lambda. */
async function r2Client(): Promise<S3Client> {
  if (r2) return r2;
  const secrets = new SecretsManagerClient({});
  const { SecretString } = await secrets.send(new GetSecretValueCommand({ SecretId: env("R2_SECRET_ID") }));
  const credentials = parseR2Secret(SecretString);
  r2 = new S3Client({
    region: "auto",
    endpoint: `https://${credentials.account_id}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: credentials.access_key_id, secretAccessKey: credentials.secret_access_key },
  });
  return r2;
}

async function scanTable(): Promise<RawItem[]> {
  const items: RawItem[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const page = await dynamo.send(new ScanCommand({ TableName: env("TABLE_NAME"), ExclusiveStartKey: startKey }));
    items.push(...((page.Items ?? []) as RawItem[]));
    startKey = page.LastEvaluatedKey;
  } while (startKey);
  return items;
}

export async function handler(event: unknown): Promise<PublishSummary> {
  const dryRun = typeof event === "object" && event !== null && (event as { dryRun?: unknown }).dryRun === true;
  const records = Array.isArray((event as { Records?: unknown } | null)?.Records) ? (event as { Records: unknown[] }).Records.length : 0;
  console.log(`[publisher] ${records > 0 ? `${records} stream record(s)` : "invoked by hand"}`);
  return runPublisher(
    {
      scan: scanTable,
      put: async (bucket, key, body, options) => {
        const client = await r2Client();
        await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: options.contentType, CacheControl: options.cacheControl }));
      },
      log: (line) => console.log(line),
    },
    { publicBucket: env("R2_PUBLIC_BUCKET"), privateBucket: env("R2_PRIVATE_BUCKET") },
    Date.now(),
    dryRun,
  );
}
