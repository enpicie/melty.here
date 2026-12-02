import react from "@vitejs/plugin-react";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import { defineConfig, type Connect, type Plugin } from "vite";
import { fixtureItems } from "./dev/fixture.ts";
import { publish, type Published, type RawItem } from "./src/shared/publish.ts";
import type { EventsFile } from "./src/shared/events.ts";
import { GAME_PATHS } from "./src/games.ts";

/**
 * Local stand-ins for what production serves, so `npm run dev` and `npm run preview` work
 * offline with no AWS or Cloudflare:
 *   - GET  /events.json  sample table items, published by src/shared/publish.ts exactly as
 *                        the publisher Lambda will: dev/events.local.json (yours, git-ignored,
 *                        a JSON list of teatime items) when it exists, read on every request so
 *                        edits show on reload; otherwise dev/fixture.ts, dated from now. The
 *                        local file may instead be an events.json as published (saved from
 *                        melty.here/events.json): served as it is, with no invites;
 *   - POST /api/invite   {"id": "..."} -> {"url": "..."} from the same publish, 404 otherwise.
 * Neither is in the build: production's events.json comes from the publisher, and its
 * invite endpoint checks Turnstile first.
 */
const LOCAL_EVENTS = "dev/events.local.json";

/**
 * The sample, published: your local file when it exists, else the committed fixture. A local
 * list of teatime items is published here; a local events.json that is already published
 * (an object with an `events` list) is served unchanged, and has no invites to hand out.
 */
function sample(): Published {
  const now = Date.now();
  const local = resolve(import.meta.dirname, LOCAL_EVENTS);
  if (!existsSync(local)) return publish(fixtureItems(now), now);
  const data = JSON.parse(readFileSync(local, "utf8")) as unknown;
  if (Array.isArray(data)) return publish(data as RawItem[], now);
  if (data && typeof data === "object" && Array.isArray((data as { events?: unknown }).events)) return { file: data as EventsFile, invites: {}, skipped: 0 };
  throw new Error("it must be a JSON list of teatime items, or a published events.json");
}

function localData(): Plugin {
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(body));
  };
  const middleware: Connect.NextHandleFunction = (req: IncomingMessage, res: ServerResponse, next) => {
    const path = req.url?.split("?")[0];
    if (path === "/events.json" && req.method === "GET") {
      try {
        return json(res, 200, sample().file);
      } catch (error) {
        console.error(`[meltyhere] ${LOCAL_EVENTS} couldn't be read: ${(error as Error).message}`);
        return json(res, 500, { error: `${LOCAL_EVENTS} couldn't be read.` });
      }
    }
    if (path === "/api/invite" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk: Buffer) => {
        body += chunk.toString();
        if (body.length > 1_000) req.destroy();
      });
      req.on("end", () => {
        let id: unknown;
        try {
          id = (JSON.parse(body) as { id?: unknown }).id;
        } catch {
          return json(res, 400, { error: "Bad request." });
        }
        let invites: Record<string, string> = {};
        try {
          invites = sample().invites;
        } catch {
          // Reported by /events.json.
        }
        const url = typeof id === "string" && Object.hasOwn(invites, id) ? invites[id] : undefined;
        return url ? json(res, 200, { url }) : json(res, 404, { error: "No invite for that event." });
      });
      return;
    }
    next();
  };
  return {
    name: "meltyhere-local-data",
    configureServer: (server) => {
      server.middlewares.use(middleware);
      console.log(`[meltyhere] sample data: ${existsSync(resolve(import.meta.dirname, LOCAL_EVENTS)) ? LOCAL_EVENTS : "dev/fixture.ts"}`);
    },
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}

/**
 * Each game's page is the same index.html under its own name (dist/aacc.html,
 * dist/lumina.html), so /aacc and /lumina load on Cloudflare (Workers static assets serve
 * /aacc from aacc.html with no redirect), reload included. The page reads the path to pick
 * its game (src/games.ts). `npm run dev` and `npm run preview` serve index.html for any path.
 */
function gamePages(): Plugin {
  let outDir = "dist";
  return {
    name: "meltyhere-game-pages",
    apply: "build",
    configResolved: (config) => void (outDir = config.build.outDir),
    closeBundle: () => {
      for (const segment of Object.values(GAME_PATHS)) copyFileSync(resolve(outDir, "index.html"), resolve(outDir, `${segment}.html`));
    },
  };
}

export default defineConfig({
  base: "/",
  plugins: [react(), localData(), gamePages()],
  build: { outDir: "dist", emptyOutDir: true },
  server: { host: "127.0.0.1", port: 5190, strictPort: true },
  preview: { host: "127.0.0.1", port: 5191, strictPort: true },
});
