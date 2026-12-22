// Read every round named in the evidence files back from Solana and play it
// again with the program's own code. Needs no key and sends nothing.
//   node scripts/replay.ts [payout transaction ...]
import { readFileSync } from "node:fs";
import * as bank from "../src/chain.ts";
import { loadBank, payouts, verify } from "../src/replay.ts";

type Logged = { meta: { err: unknown; logMessages: string[] } } | null;
const base = new bank.Rpc(bank.BASE_RPC);
const named = (file: string) => (JSON.parse(readFileSync(`../evidence/${file}`, "utf8")).rounds as { payout?: string; payoutTx?: string }[]).map((r) => (r.payout ?? r.payoutTx)!);
const list = process.argv.length > 2 ? process.argv.slice(2) : [...named("rounds.json"), ...named("browser.json")];
await loadBank(async () => readFileSync("public/bank.wasm"));

const wrong: string[] = [];
const todo = [...list];
let same = 0;
async function one(signature: string) {
  for (let tries = 0; ; tries++) {
    try {
      const tx = await base.call<Logged>("getTransaction", [signature, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 1 }]);
      const found = tx && !tx.meta.err && bank.recordFromLogs(tx.meta.logMessages);
      if (!found) throw new Error("no round in that transaction");
      const pot = found.books.stake * BigInt(bank.SEATS);
      const whole = payouts(found.books.round, pot).reduce((a, b) => a + b, 0n) === pot;
      if (whole && (await verify(found.books, found.raw))) same++;
      else wrong.push(signature);
      return;
    } catch (e) {
      if (tries === 4) return void wrong.push(`${signature} (${(e as Error).message})`);
      await bank.sleep(600 * (tries + 1));
    }
  }
}
await Promise.all(Array.from({ length: 6 }, async () => { while (todo.length) await one(todo.pop()!); }));
console.log(`${same} of ${list.length} rounds replay byte for byte`);
if (wrong.length) { console.log(wrong.join("\n")); process.exit(1); }
