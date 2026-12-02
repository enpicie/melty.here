// Bundles the publisher Lambda into publisher/dist/index.mjs (zipped and uploaded by CI,
// handler index.handler), as meltysite bundles its API. The AWS SDK is bundled rather than
// taken from the runtime, so the deployed version is the one pinned in package.json and
// tested here.
import { build } from "esbuild";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outdir = join(here, "dist");
await rm(outdir, { recursive: true, force: true });

const result = await build({
  entryPoints: [join(here, "lambda.ts")],
  outfile: join(outdir, "index.mjs"),
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  // Prefer the SDK's ESM builds; the banner covers any CommonJS that still calls require().
  mainFields: ["module", "main"],
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  minify: true,
  sourcemap: false,
  legalComments: "none",
  metafile: true,
  logLevel: "info",
});

const bytes = Object.values(result.metafile.outputs).reduce((sum, output) => sum + output.bytes, 0);
console.log(`publisher/dist/index.mjs: ${(bytes / 1024).toFixed(0)} KB`);
