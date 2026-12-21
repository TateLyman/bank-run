// Lay the site and its one server route out the way Vercel deploys them.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { build as bundle } from "esbuild";
import { build as site } from "vite";

const out = ".vercel/output";
rmSync(out, { recursive: true, force: true });
await site();
cpSync("dist", `${out}/static`, { recursive: true });
const fn = `${out}/functions/api.func`;
mkdirSync(fn, { recursive: true });
await bundle({
  entryPoints: ["server/api.ts"], outfile: `${fn}/index.mjs`, bundle: true, platform: "node", target: "node22", format: "esm",
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  logLevel: "warning",
});
writeFileSync(`${fn}/.vc-config.json`, JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", maxDuration: 60 }));
writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    { src: "/assets/(.*)", headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
    { handle: "filesystem" },
  ],
}));
console.log(`Ready in web/${out}`);
