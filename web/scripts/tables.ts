// List every table whose stakes are still held on Solana, and finish the ones
// that got stuck. Every step here is permissionless.
//   SPONSOR=path/to/key.json node scripts/tables.ts [finish]
import { Keypair, PublicKey } from "@solana/web3.js";
import * as bank from "../src/chain.ts";
import { ACCOUNT } from "../src/discriminators.ts";
import { base, sponsor } from "./lib.ts";

const mend = process.argv[2] === "finish";
const tag = bank.base58(Uint8Array.from(ACCOUNT.Vault));
const found = await base.call<{ pubkey: string; account: { data: [string, string] } }[]>("getProgramAccounts",
  [bank.PROGRAM.toBase58(), { encoding: "base64", commitment: "confirmed", filters: [{ memcmp: { offset: 0, bytes: tag } }] }]);
const me = Keypair.generate();
const tee = await bank.teeRpc(me);
console.log(`${found.length} tables hold stakes; sponsor has ${(await base.account(sponsor.publicKey))!.lamports / 1e9} SOL`);
await Promise.all(found.map(async (f) => {
  const v = bank.readVault(Uint8Array.from(Buffer.from(f.account.data[0], "base64")));
  const at = bank.addressesOf(v.id);
  const [books, table] = await Promise.all([base.account(at.books), tee.account(at.table)]);
  const home = books?.owner === bank.PROGRAM.toBase58();
  const phase = table ? bank.readTable(table.data).phase : home ? bank.readBooks(books!.data).phase : -1;
  const age = Math.round(Date.now() / 1000 - Number(v.openedAt));
  const say = (...x: unknown[]) => console.log(v.id.toString(), `age ${age} s`, `seated ${v.seated}`, v.locked ? "locked" : "open", home ? "home" : books ? "delegated" : "no books", `phase ${phase}`, ...x);
  if (!mend) return say();
  const wallets = v.wallets.slice(0, v.seated).map((x) => new PublicKey(x));
  try {
    if (home) return say("paid", await base.send([bank.payout(v.id, v.rentPayer, wallets)], [sponsor]));
    if (books && !table) {
      const seats = Array.from({ length: v.seated }, (_, i) => bank.takeSeat(v.id, i));
      return say("dealt", await tee.send([bank.seal(v.id), ...seats, bank.deal(v.id)], [me]));
    }
    say("left alone");
  } catch (e) {
    say("failed", String(e).slice(0, 300));
  }
}));
