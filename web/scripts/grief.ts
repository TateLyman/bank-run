// Try to spoil the money side of a round on devnet, as a bad loser would.
//   SPONSOR=path/to/key.json node scripts/grief.ts      writes ../evidence/money.json
import { writeFileSync } from "node:fs";
import { Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";
import * as bank from "../src/chain.ts";
import { payouts } from "../src/replay.ts";
import { STAKE, base, finish, sponsor, tableOf, waitFor } from "./lib.ts";

const checks: { what: string; expected: string; got: string; ok: boolean; tx?: string }[] = [];
const note = (what: string, expected: string, got: string, ok: boolean, tx?: string) => { checks.push({ what, expected, got, ok, tx }); console.log(ok ? "ok  " : "FAIL", what, "|", got); };
const held = async (who: PublicKey) => { const a = await base.account(who); return a && a.data.length ? new DataView(a.data.buffer, a.data.byteOffset).getBigUint64(64, true) : null; };
const refused = async (ixs: TransactionInstruction[], keys: Keypair[]) => base.send(ixs, keys).then((tx) => ({ no: false, why: tx }), (e: Error) => ({ no: true, why: /"Custom":\s*6006/.test(e.message + JSON.stringify(e)) ? "refused, TooEarly" : e.message.slice(0, 160) }));
const vaultOf = async (id: bigint) => { const a = await base.account(bank.addressesOf(id).vault); return a && bank.readVault(a.data); };
const TOKEN = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
/** SPL Token SetAuthority, account owner. */
const giveAway = (purse: PublicKey, from: PublicKey, to: PublicKey) => new TransactionInstruction({ programId: TOKEN, keys: [{ pubkey: purse, isSigner: false, isWritable: true }, { pubkey: from, isSigner: true, isWritable: false }], data: Buffer.from([6, 2, 1, ...to.toBytes()]) });
const newId = () => BigInt(Math.floor(Math.random() * 2 ** 48));

/** A player who left early gives their token account away before the payout. */
async function spoiler() {
  const [spoil, honest] = [Keypair.generate(), Keypair.generate()];
  const id = newId();
  const at = bank.addressesOf(id);
  await base.send([bank.faucet(sponsor.publicKey, spoil.publicKey), bank.faucet(sponsor.publicKey, honest.publicKey), bank.open(sponsor.publicKey, spoil.publicKey, id, STAKE), bank.join(spoil.publicKey, spoil.publicKey, id)], [sponsor, spoil]);
  await base.send([bank.join(honest.publicKey, honest.publicKey, id), bank.lock(spoil.publicKey, id), bank.sendIn(sponsor.publicKey, id)], [sponsor, spoil, honest]);
  const [t1, t2] = await Promise.all([bank.teeRpc(spoil), bank.teeRpc(honest)]);
  await t1.send([bank.seal(id), bank.takeSeat(id, 0), bank.takeSeat(id, 1), bank.deal(id)], [spoil]);
  const table = await waitFor("the doors to open", async () => { const t = await tableOf(t1, at.table); return t && t.phase === bank.Phase.Open && t; });
  await base.send([giveAway(bank.purseOf(spoil.publicKey), spoil.publicKey, Keypair.generate().publicKey)], [sponsor, spoil]);
  const slot = async () => Number(await t1.call<number>("getSlot", [{ commitment: "processed" }])) - Number(table.startSlot);
  while ((await slot()) < 600) await bank.sleep(200);
  await t1.send([bank.withdraw(spoil.publicKey, id, 0)], [spoil]);
  while ((await slot()) < 1000) await bank.sleep(200);
  await t2.send([bank.withdraw(honest.publicKey, id, 1)], [honest]);
  const before = await Promise.all([held(bank.purseOf(spoil.publicKey)), held(bank.purseOf(honest.publicKey))]);
  const done = await finish({ id, at, me: spoil });
  const books = done.books;
  const due = payouts(books.round, STAKE * 6n);
  const after = await Promise.all([held(bank.purseOf(spoil.publicKey)), held(bank.purseOf(honest.publicKey))]);
  note("A player gives their token account away mid-round. The honest player is still paid, by the rollup", `${due[1]} cents`, `${after[1]! - before[1]!} cents${done.automatic ? "" : ", paid by hand"}`, after[1]! - before[1]! === due[1] && done.automatic, done.signature);
  note("The spoiler forfeits their own share", "0 cents", `${after[0]! - before[0]!} cents of the ${due[0]} they were due`, after[0] === before[0]);
}

/** The stuck timer starts when the table locks, not when it opened. */
async function timers() {
  const host = Keypair.generate(), stranger = Keypair.generate(), id = newId();
  await base.send([bank.faucet(sponsor.publicKey, host.publicKey), bank.open(sponsor.publicKey, host.publicKey, id, STAKE), bank.join(host.publicKey, host.publicKey, id)], [sponsor, host]);
  const opened = (await vaultOf(id))!;
  const early = await refused([bank.refund(stranger.publicKey, id, opened.rentPayer, [host.publicKey])], [sponsor, stranger]);
  note("A stranger refunds somebody else's lobby", "refused", early.why, early.no);
  await bank.sleep(12_000);
  await base.send([bank.lock(host.publicKey, id)], [sponsor, host]);
  const locked = (await vaultOf(id))!;
  const gap = Number(locked.openedAt - opened.openedAt);
  note("Locking the table restarts the refund timer", "at least 10 s later", `${gap} s later`, gap >= 10);
  const mid = await refused([bank.refund(host.publicKey, id, locked.rentPayer, [host.publicKey])], [sponsor, host]);
  note("The host refunds a locked table", "refused for 15 minutes", mid.why, mid.no);
  // Finish it so that nothing is left behind.
  await base.send([bank.sendIn(sponsor.publicKey, id)], [sponsor]);
  const tee = await bank.teeRpc(host);
  await tee.send([bank.seal(id), bank.takeSeat(id, 0), bank.deal(id)], [host]);
  await finish({ id, at: bank.addressesOf(id), me: host });
}

/** A host may still close a lobby nobody joined. */
async function closing() {
  const host = Keypair.generate(), id = newId();
  await base.send([bank.faucet(sponsor.publicKey, host.publicKey), bank.open(sponsor.publicKey, host.publicKey, id, STAKE), bank.join(host.publicKey, host.publicKey, id)], [sponsor, host]);
  const tx = await base.send([bank.refund(host.publicKey, id, sponsor.publicKey, [host.publicKey])], [sponsor, host]);
  const back = await held(bank.purseOf(host.publicKey));
  note("A host closes their own lobby and gets the stake back", "100000 cents", `${back} cents`, back === 100000n, tx);
}

await Promise.all([spoiler(), timers(), closing()].map((p) => p.catch((e) => note("did not finish", "", String(e).slice(0, 300), false))));
writeFileSync("../evidence/money.json", JSON.stringify({ what: "Our own attempts to spoil a payout on devnet.", program: bank.PROGRAM.toBase58(), at: new Date().toISOString(), passed: checks.filter((c) => c.ok).length, of: checks.length, checks }, null, 1) + "\n");
