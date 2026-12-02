/**
 * npm run sample:pull — copies teatime's table into dev/events.local.json, so `npm run dev`
 * shows the events you have actually entered, through the same publish step as production.
 *
 * Read-only: one Scan of the table (following LastEvaluatedKey), with your own AWS login
 * (`aws login`, or AWS_PROFILE set to a profile that can read the table). Nothing is written
 * anywhere but the local file, which is git-ignored: it holds real records, Discord invites
 * included, so it must never be committed.
 *
 *   TEATIME_TABLE   table name   (default teatime-data-prod)
 *   AWS_REGION      its region   (default us-east-2)
 */
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isEventItem, publish, type RawItem } from "../src/shared/publish.ts";

const TABLE = process.env.TEATIME_TABLE?.trim() || "teatime-data-prod";
const REGION = process.env.AWS_REGION?.trim() || "us-east-2";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "dev", "events.local.json");

const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));
const items: RawItem[] = [];
let startKey: Record<string, unknown> | undefined;
try {
  do {
    const page = await client.send(new ScanCommand({ TableName: TABLE, ExclusiveStartKey: startKey }));
    items.push(...((page.Items ?? []) as RawItem[]));
    startKey = page.LastEvaluatedKey;
  } while (startKey);
} catch (error) {
  const why = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.error(`Couldn't read ${TABLE} in ${REGION}: ${why}`);
  console.error("Are you logged in to AWS (aws login, or AWS_PROFILE), with read access to the table?");
  process.exit(1);
}

const events = items.filter(isEventItem);
writeFileSync(OUT, `${JSON.stringify(events, null, 2)}\n`);

const { file, skipped } = publish(events, Date.now());
console.log(`Read ${items.length} item(s) from ${TABLE}; wrote ${events.length} event item(s) to dev/events.local.json.`);
console.log(`The page will list ${file.events.length}; the rules leave out ${skipped} (no kind or games, an invalid pair, or no dates yet).`);
console.log("Delete dev/events.local.json to go back to the made-up sample.");
