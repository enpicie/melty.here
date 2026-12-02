import react from "@vitejs/plugin-react";
import { copyFileSync, mkdirSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import { defineConfig, type Connect, type Plugin } from "vite";
import { FIXTURE_INVITES, fixtureFile } from "./dev/fixture.ts";
import { GAME_PATHS } from "./src/games.ts";

/**
 * Local stand-ins for what production serves, so `npm run dev` and `npm run preview` work
 * offline with no AWS or Cloudflare:
 *   - GET  /events.json  the fixture (dev/fixture.ts), dated from the moment it is asked for;
 *   - POST /api/invite   {"id": "..."} -> {"url": "..."} from FIXTURE_INVITES, 404 otherwise.
 * Neither is in the build: production's events.json comes from the publisher, and its
 * invite endpoint checks Turnstile first.
 */
function localData(): Plugin {
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(body));
  };
  const middleware: Connect.NextHandleFunction = (req: IncomingMessage, res: ServerResponse, next) => {
    const path = req.url?.split("?")[0];
    if (path === "/events.json" && req.method === "GET") return json(res, 200, fixtureFile(Date.now()));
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
        const url = typeof id === "string" ? FIXTURE_INVITES[id] : undefined;
        return url ? json(res, 200, { url }) : json(res, 404, { error: "No invite for that event." });
      });
      return;
    }
    next();
  };
  return {
    name: "meltyhere-local-data",
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}

/**
 * Each game's page is the same index.html at its own path (dist/aacc/index.html,
 * dist/lumina/index.html), so /aacc and /lumina load on any static host, reload included,
 * with no single-page fallback. The page reads the path to pick its tab (src/games.ts).
 * `npm run dev` and `npm run preview` already serve index.html for any path.
 */
function gamePages(): Plugin {
  let outDir = "dist";
  return {
    name: "meltyhere-game-pages",
    apply: "build",
    configResolved: (config) => void (outDir = config.build.outDir),
    closeBundle: () => {
      for (const segment of Object.values(GAME_PATHS)) {
        mkdirSync(resolve(outDir, segment), { recursive: true });
        copyFileSync(resolve(outDir, "index.html"), resolve(outDir, segment, "index.html"));
      }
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
