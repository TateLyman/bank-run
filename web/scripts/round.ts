// Play one full round on devnet: stake, seal, deal, play, settle, payout.
//   SPONSOR=path/to/key.json node scripts/round.ts
import { readFileSync } from "node:fs";
import { Keypair } from "@solana/web3.js";
import * as bank from "../src/chain.ts";

const sponsor = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.SPONSOR!, "utf8"))));
const base = new bank.Rpc(bank.BASE_RPC);
const t0 = Date.now();
const log = (...x: unknown[]) => console.log(`${((Date.now() - t0) / 1000).toFixed(2).padStart(6)}s`, ...x);

if (!(await base.account(bank.MINT))) log("init_house", await base.send([bank.initHouse(sponsor.publicKey)], [sponsor]));

const me = Keypair.generate();
const id = BigInt(Math.floor(Math.random() * 2 ** 48));
const stake = 100_00n;
const at = bank.addressesOf(id);
log("table", id.toString(), "books", at.books.toBase58());

const tee = await bank.teeRpc(me);
log("logged in to the private rollup");
log("stake + delegate", await base.send([
  bank.faucet(sponsor.publicKey, me.publicKey),
  bank.open(sponsor.publicKey, me.publicKey, id, stake),
  bank.join(me.publicKey, me.publicKey, id),
  bank.lock(me.publicKey, id),
  bank.sendIn(sponsor.publicKey, id),
], [sponsor, me]));

for (const [name, ix] of [["seal", bank.seal(id)], ["take_seat", bank.takeSeat(id, 0)], ["deal", bank.deal(id)]] as const) {
  log(name, await tee.send([ix], [me]));
}

let seen = "";
let out = false;
for (;;) {
  const [table, seat] = await Promise.all([tee.account(at.table), tee.account(at.seat(0))]);
  if (!table) throw new Error("the table vanished");
  const t = bank.readTable(table.data);
  const mine = seat && bank.readSeat(seat.data);
  const now = `phase ${t.phase} drawer ${mine?.dealt ? mine.drawer : "?"} statements [${t.round.statements.slice(0, t.round.posted)}] shouts ${t.round.said}`;
  if (now !== seen) log((seen = now));
  if (t.phase === bank.Phase.Shut || t.phase === bank.Phase.Void) {
    const s = (x: number) => (x === bank.NEVER ? "ruined" : (x / 100).toFixed(2));
    log("shut at", s(t.round.shut), "drawers", t.round.drawers.join(" "), "exits", t.round.exit.map(s).join(" "));
    break;
  }
  if (t.phase === bank.Phase.Open && !out && t.round.posted >= 4) {
    out = true;
    log("withdraw", await tee.send([bank.withdraw(me.publicKey, id, 0)], [me]));
  }
  await bank.sleep(250);
}
for (;;) {
  const books = await base.account(at.books);
  if (books?.owner === bank.PROGRAM.toBase58()) break;
  await bank.sleep(500);
}
log("books are back on Solana");
const purse = async () => new DataView((await base.account(bank.purseOf(me.publicKey)))!.data.buffer).getBigUint64(64, true);
const before = await purse();
log("payout", await base.send([bank.payout(id, sponsor.publicKey, [me.publicKey])], [sponsor]));
log(`paid ${Number((await purse()) - before) / 100} for a stake of ${Number(stake) / 100}`);
