// Prints the tab icon, the link preview and the README header from the same
// engravings and the same code the game uses. Needs the dev server running.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
// Playwright is not a dependency of the game: PLAYWRIGHT names the folder it is in.
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const [at = "http://localhost:5173/", out = "public"] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(at);
for (const [name, bytes] of Object.entries(await page.evaluate(async () => (await import("/src/print.ts" as string)).pictures()) as Record<string, string>)) {
  writeFileSync(name.startsWith("docs/") ? `../${name}` : `${out}/${name}`, Buffer.from(bytes, "base64"));
  console.log(name);
}
await browser.close();
