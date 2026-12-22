// Our own test runs: scripted players, full rounds on devnet, saved as JSON.
//   SPONSOR=path/to/key.json node scripts/evidence.ts [rounds] [at once] [file]
// Safe to stop and run again: it adds to the file until it holds enough rounds.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Keypair, Transaction } from "@solana/web3.js";
import * as bank from "../src/chain.ts";
import { loadBank, payouts, verify } from "../src/replay.ts";
import { STAKE, base, finish, sponsor } from "./lib.ts";

const [want, lanes, file] = [Number(process.argv[2] ?? 104), Number(process.argv[3] ?? 8), process.argv[4] ?? "../evidence/rounds.json"];
const COUNTDOWN = 300;
const POT = STAKE * BigInt(bank.SEATS);
type Row = Awaited<ReturnType<typeof play>>;
const saved: { rounds: Row[]; failures: { at: string; why: string }[] } = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { rounds: [], failures: [] };
const { rounds, failures } = saved;
await loadBank(async () => readFileSync(new URL("../public/bank.wasm", import.meta.url)));

type Balance = { accountIndex: number; mint: string; owner: string; uiTokenAmount: { amount: string } };
type Paid = { blockTime: number; meta: { preTokenBalances: Balance[]; postTokenBalances: Balance[] } };

async function play(n: number) {
  // Most have one person. In every sixteen rounds there is also one each with two to six.
  const people = Array.from({ length: [2, 1, 1, 3, 1, 1, 4, 1, 1, 5, 1, 1, 6, 1, 1, 1][n % 16] }, () => Keypair.generate());
  const [me, ...others] = people;
  const id = BigInt(Math.floor(Math.random() * 2 ** 48));
  const at = bank.addressesOf(id);
  const tees = await Promise.all(people.map((p) => bank.teeRpc(p)));
  const t0 = Date.now();
  const first = [bank.faucet(sponsor.publicKey, me.publicKey), bank.open(sponsor.publicKey, me.publicKey, id, STAKE), bank.join(me.publicKey, me.publicKey, id)];
  const last = [bank.lock(me.publicKey, id), bank.sendIn(sponsor.publicKey, id)];
  let stakeTx: string;
  if (others.length) {
    stakeTx = await base.send(first, [sponsor, me]);
    for (const o of others) await base.send([bank.faucet(sponsor.publicKey, o.publicKey), bank.join(o.publicKey, o.publicKey, id)], [sponsor, o]);
    await base.send(last, [sponsor, me]);
  } else stakeTx = await base.send([...first, ...last], [sponsor, me]);
  const stakeMs = Date.now() - t0;
  const sealTx = await bank.setOut(tees[0], id, people.length, me);
  const dealMs = Date.now() - t0 - stakeMs;

  // Each player picks a moment before the doors open. One in ten never leaves.
  const plans = people.map(() => (Math.random() < 0.1 ? Infinity : 1200 + Math.random() * 3300));
  const asked = people.map(() => false);
  // Half of them shout, up to three times, whatever they feel like.
  const words = people.flatMap((_, i) => (Math.random() < 0.5 ? [] : Array.from({ length: 1 + Math.floor(Math.random() * 3) }, () => ({ i, at: 300 + Math.random() * 3000, run: Math.random() < 0.5, said: false }))));
  const say = async (w: (typeof words)[number], n: number) => {
    const ix = bank.shout(people[w.i].publicKey, id, w.i, w.run);
    ix.data = Uint8Array.of(...ix.data, n) as Buffer; // or the same word twice would be one transaction
    const tx = new Transaction({ feePayer: people[w.i].publicKey, recentBlockhash: hash }).add(ix);
    tx.sign(people[w.i]);
    await tees[w.i].sendRaw(tx.serialize());
  };
  const withdrawals: { ms: number; slots: number }[] = [];
  let hash = "";
  const press = async (i: number, start: number, due: number) => {
    const tx = new Transaction({ feePayer: people[i].publicKey, recentBlockhash: hash }).add(bank.withdraw(people[i].publicKey, id, i));
    tx.sign(people[i]);
    const sent = performance.now();
    await tees[i].sendRaw(tx.serialize());
    for (let k = 0; k < 40; k++) {
      const { data } = await tees[i].accounts([at.seat(i)]);
      if (!data[0]) return;
      const seat = bank.readSeat(data[0]);
      if (seat.exit !== bank.NEVER) return void withdrawals.push({ ms: Math.round(performance.now() - sent), slots: seat.exit - (due - start) });
      if (seat.late) return;
    }
  };
  let shutSeen = 0;
  for (let i = 0; ; i++) {
    const { slot, data } = await tees[0].accounts([at.table]);
    if (!data[0]) { if (i > 200) throw new Error("the table vanished"); await bank.sleep(150); continue; }
    const t = bank.readTable(data[0]);
    if (t.phase === bank.Phase.Shut || t.phase === bank.Phase.Void) { shutSeen = Date.now(); break; }
    if (t.phase === bank.Phase.Open) {
      if (i % 40 === 0 || !hash) hash = await tees[0].blockhash();
      const start = Number(t.startSlot);
      words.forEach((w, n) => { if (!w.said && slot - start >= w.at) { w.said = true; void say(w, n).catch(() => {}); } });
      plans.forEach((plan, p) => { if (!asked[p] && slot - start >= plan) { asked[p] = true; void press(p, start, slot).catch(() => {}); } });
    }
    await bank.sleep(150);
  }
  const end = await finish({ id, at, me });
  const payMs = Date.now() - shutSeen;
  const { books } = end;
  const raw = bank.recordFromLogs(end.logs)!.raw;
  const tx = await base.call<Paid>("getTransaction", [end.signature, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 1 }]);
  const moved = (list: Balance[], owner: string) => list.filter((b) => b.mint === bank.MINT.toBase58() && b.owner === owner).reduce((a, b) => a + BigInt(b.uiTokenAmount.amount), 0n);
  const due = books.round.shut === bank.NEVER ? books.round.exit.map(() => STAKE) : payouts(books.round, POT);
  const got = people.map((p) => moved(tx.meta.postTokenBalances, p.publicKey.toBase58()) - moved(tx.meta.preTokenBalances, p.publicKey.toBase58()));
  const s = (x: number) => (x === bank.NEVER ? null : x / 100);
  return {
    table: id.toString(), at: new Date(tx.blockTime * 1000).toISOString(), humans: people.length,
    stakeTx, sealTx, payoutTx: end.signature, automaticPayout: end.automatic,
    drawers: books.round.drawers, exits: books.round.exit.map(s), shut: s(books.round.shut), statements: books.round.statements.slice(0, books.round.posted),
    shouts: books.round.shouts.slice(0, books.round.said).map((x) => ({ seat: x.seat, word: x.run ? "run" : "safe", at: x.slot / 100, fromOutside: books.round.exit[x.seat] <= x.slot })),
    duePerSeat: due.map((d) => Number(d) / 100), paidToHumans: got.map((g) => Number(g) / 100),
    potPaidOut: Number(due.reduce((a, b) => a + b, 0n)) / 100,
    payoutsMatch: due.reduce((a, b) => a + b, 0n) === POT && got.every((g, i) => g === due[i]),
    replayMatches: await verify(books, raw),
    stakeMs, dealMs, withdrawals, shutToPaidMs: payMs,
    oracleAnsweredByTickMs: books.startSlot ? Number(books.startSlot - books.askedSlot - BigInt(COUNTDOWN)) * 10 : null,
  };
}

const middle = (list: number[], q = 0.5) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : null; };
function save() {
  const w = rounds.flatMap((r) => r.withdrawals);
  const spread = (list: number[]) => ({ median: middle(list), p95: middle(list, 0.95), of: list.length });
  writeFileSync(file, JSON.stringify({
    what: "Our own test runs. Every player here is a script of ours, and every empty seat is an NPC. Nobody else played these.",
    program: bank.PROGRAM.toBase58(), cluster: "devnet", rollup: bank.TEE_RPC,
    measuredFrom: "a cloud machine behind a proxy, so times include its distance from the rollup",
    summary: {
      rounds: rounds.length, humansInAll: rounds.reduce((a, r) => a + r.humans, 0),
      roundsByHumans: [1, 2, 3, 4, 5, 6].map((h) => rounds.filter((r) => r.humans === h).length),
      shoutsByPeople: rounds.reduce((a, r) => a + r.shouts.filter((x) => x.seat < r.humans).length, 0),
      payoutsMatchedStakesExactly: rounds.filter((r) => r.payoutsMatch).length,
      replayMatchedByteForByte: rounds.filter((r) => r.replayMatches).length,
      paidAutomatically: rounds.filter((r) => r.automaticPayout).length,
      withdrawalConfirmedMs: spread(w.map((x) => x.ms)), withdrawalLandedSlots: spread(w.map((x) => x.slots)),
      oracleAnsweredByTickMs: spread(rounds.flatMap((r) => (r.oracleAnsweredByTickMs === null ? [] : [r.oracleAnsweredByTickMs]))),
      stakeMs: spread(rounds.map((r) => r.stakeMs)), shutToPaidOnSolanaMs: spread(rounds.map((r) => r.shutToPaidMs)),
      roundSeconds: spread(rounds.flatMap((r) => (r.shut === null ? [] : [r.shut]))), attemptsThatFailed: failures.length,
    },
    failures, rounds,
  }, null, 1));
}

let next = rounds.length;
const bad = failures.length;
await Promise.all(Array.from({ length: lanes }, async (_, lane) => {
  await bank.sleep(lane * 900);
  while (next < want && failures.length - bad < 20) {
    const n = next++;
    try {
      rounds.push(await play(n));
      const r = rounds.at(-1)!;
      console.log(rounds.length, r.table, `shut ${r.shut}`, r.payoutsMatch && r.replayMatches ? "ok" : "MISMATCH", r.automaticPayout ? "" : "paid by hand", r.withdrawals.map((w) => w.ms).join(" "));
    } catch (e) {
      next--;
      failures.push({ at: new Date().toISOString(), why: String((e as Error).message).slice(0, 300) });
      console.log("failed:", (e as Error).message.slice(0, 300));
      await bank.sleep(3000);
    }
    save();
  }
}));
console.log(JSON.stringify(JSON.parse(readFileSync(file, "utf8")).summary, null, 1));
