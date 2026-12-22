// Play whole rounds through the real page in Chrome, the way a visitor would,
// and keep the timings. Every player here is this script.
//   PLAYWRIGHT=path/to/playwright node scripts/browser.ts <address> [rounds=10] [at once=2] [out.json]
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const [site, count = "10", lanes = "2", out = "../evidence/browser.json"] = process.argv.slice(2);
if (!site) throw new Error("Which address?");
const SIZES = [[390, 844], [1440, 810], [360, 640], [768, 1024], [844, 390]];
type Row = Record<string, unknown>;
const rounds: Row[] = [];
const failures: Row[] = [];

const middle = (key: string) => {
  const x = rounds.map((r) => r[key]).filter((v): v is number => typeof v === "number").sort((a, b) => a - b);
  return x.length ? { median: x[Math.floor(x.length / 2)], worst: x[x.length - 1], of: x.length } : null;
};
function save() {
  writeFileSync(out, JSON.stringify({
    what: "Our own test runs, played through the real page in headless Chrome. Every player is this script and the other five are NPCs.",
    site, measuredFrom: "a cloud machine behind a proxy",
    summary: {
      rounds: rounds.length, paidOnSolana: rounds.filter((r) => r.payout).length, replayMatched: rounds.filter((r) => r.replayMatched).length,
      pageErrors: rounds.reduce((n, r) => n + (r.errors as string[]).length, 0),
      loadMs: middle("loadMs"), clickToRoundMs: middle("clickToRoundMs"), clickToDoorsOpenMs: middle("clickToDoorsOpenMs"), withdrawShownMs: middle("withdrawShownMs"),
      attemptsThatFailed: failures.length,
    }, failures, rounds,
  }, null, 1) + "\n");
}

async function play(n: number) {
  const [width, height] = SIZES[n % SIZES.length];
  const browser = await chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined, args: ["--autoplay-policy=no-user-gesture-required"] });
  try {
    const page = await (await browser.newContext({ viewport: { width, height }, ignoreHTTPSErrors: !!process.env.HTTPS_PROXY })).newPage();
    const errors: string[] = [];
    page.on("pageerror", (e: Error) => errors.push(e.message.slice(0, 200)));
    const from = Date.now();
    await page.goto(site);
    await page.waitForSelector(".go");
    const loadMs = Date.now() - from;
    await page.waitForTimeout(1200);
    const click = Date.now();
    await page.click(".go");
    await page.waitForSelector(".play", { timeout: 60_000 });
    const clickToRoundMs = Date.now() - click;
    await page.waitForSelector(".withdraw:not([disabled])", { timeout: 60_000 });
    const clickToDoorsOpenMs = Date.now() - click;
    // Leave somewhere between 12 and 36 seconds. One round in five, never.
    const hold = n % 5 === 4 ? null : 12 + ((n * 7) % 25);
    let pressed = false, withdrawShownMs: number | null = null;
    if (hold) {
      await Promise.race([page.waitForTimeout(hold * 1000), page.waitForSelector(".reveal", { timeout: 120_000 })]);
      pressed = await page.click(".withdraw", { timeout: 1500 }).then(() => true, () => false);
      // The page itself says how long it took. Read it before the doors can shut.
      const said = pressed && await page.waitForFunction(() => /took ([\d.]+\sm?s)/.exec(document.querySelector(".outside, .loud")?.textContent ?? "")?.[1], null, { timeout: 4000, polling: 50 }).catch(() => null);
      if (said) withdrawShownMs = parseFloat(await said.jsonValue()) * (/ms$/.test(await said.jsonValue()) ? 1 : 1000);
    }
    await page.waitForSelector(".end", { timeout: 120_000 });
    await page.waitForFunction(() => /Every byte matches|does not match/.test(document.body.innerText), null, { timeout: 60_000 }).catch(() => {});
    const text: string = await page.evaluate(() => document.body.innerText);
    const payout = /#round=([^&]+)/.exec(page.url())?.[1] ?? null;
    rounds.push({ at: new Date(from).toISOString(), screen: `${width}x${height}`, pressedAfterS: pressed ? hold : null, loadMs, clickToRoundMs, clickToDoorsOpenMs, withdrawShownMs, got: /^\$[\d,]+\.\d\d$/m.exec(text)?.[0] ?? null, payout, replayMatched: /Every byte matches/.test(text), errors });
  } catch (e) {
    failures.push({ at: new Date().toISOString(), why: String((e as Error).message).slice(0, 200) });
  } finally {
    await browser.close();
  }
  save();
  console.log(rounds.length, "played", failures.length, "failed", JSON.stringify(rounds[rounds.length - 1]));
}
let next = 0;
await Promise.all(Array.from({ length: Number(lanes) }, async () => { while (next < Number(count)) await play(next++); }));
