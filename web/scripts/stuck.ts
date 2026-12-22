// What if the rollup never answers? Lock a real table and never deal it. After
// ten minutes it is too late to deal, so nobody can be playing when, after
// fifteen, a stranger sends everyone their stake back.
//   SPONSOR=path/to/key.json node scripts/stuck.ts      writes ../evidence/stuck.json
import { writeFileSync } from "node:fs";
import { Keypair, PublicKey } from "@solana/web3.js";
import * as bank from "../src/chain.ts";
import { STAKE, base, sponsor } from "./lib.ts";

const held = async (who: PublicKey) => { const a = await base.account(bank.purseOf(who)); return a ? Number(new DataView(a.data.buffer, a.data.byteOffset).getBigUint64(64, true)) / 100 : 0; };
const [host, guest, stranger] = [Keypair.generate(), Keypair.generate(), Keypair.generate()];
const id = BigInt(Math.floor(Math.random() * 2 ** 48));
const people = [host.publicKey, guest.publicKey];
await base.send([bank.faucet(sponsor.publicKey, host.publicKey), bank.faucet(sponsor.publicKey, guest.publicKey), bank.open(sponsor.publicKey, host.publicKey, id, STAKE), bank.join(host.publicKey, host.publicKey, id)], [sponsor, host]);
const stake = await base.send([bank.join(guest.publicKey, guest.publicKey, id), bank.lock(host.publicKey, id), bank.sendIn(sponsor.publicKey, id)], [sponsor, host, guest]);
const from = Date.now();
const staked = await Promise.all(people.map(held));
console.log("locked and sent to the rollup", id.toString(), staked);
const refund = () => base.send([bank.refund(stranger.publicKey, id, sponsor.publicKey, people)], [sponsor, stranger]);
const early = await refund().then(() => "allowed", (e) => (/6006/.test(e.message) ? "refused, TooEarly" : e.message.slice(0, 160)));
await bank.sleep(620_000 - (Date.now() - from));
const tee = await bank.teeRpc(host);
await tee.send([bank.seal(id), bank.takeSeat(id, 0), bank.takeSeat(id, 1)], [host]);
const dealtLate = await tee.send([bank.deal(id)], [host]).then(() => "allowed", (e) => (/600\d/.test(e.message) ? "refused, WrongPhase" : e.message.slice(0, 160)));
console.log("dealing after ten minutes:", dealtLate);
let tx = "";
while (!tx && Date.now() - from < 1_200_000) {
  await bank.sleep(Math.max(3000, 901_000 - (Date.now() - from)));
  tx = await refund().catch((e) => (console.log(e.message.slice(0, 200)), ""));
}
const after = await Promise.all(people.map(held));
const out = {
  what: "A table with two stakes was locked and sent to the rollup, and nobody ever dealt it. A stranger refunded it.",
  program: bank.PROGRAM.toBase58(), at: new Date().toISOString(), table: id.toString(), stake, refund: tx,
  refundTriedAtOnce: early, dealtAfterTenMinutes: dealtLate, waitedSeconds: Math.round((Date.now() - from) / 1000),
  purses: { whileLocked: staked, afterRefund: after }, everyStakeCameBack: after.every((n, i) => n - staked[i] === Number(STAKE) / 100),
};
writeFileSync("../evidence/stuck.json", JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify(out));
