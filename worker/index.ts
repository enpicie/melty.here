/**
 * The Worker entry (wrangler.jsonc "main"). Only the default export lives here: the Workers
 * runtime treats every export of this module as an entry point, so the routing and its
 * constants are in server/site.ts.
 */
import { handle } from "../server/site.ts";

export default { fetch: handle };
