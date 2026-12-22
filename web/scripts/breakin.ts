// Try to cheat. A stranger with a valid rollup login attacks a live table, and
// so does a rival sitting at it who wants to know whether the other player has left. Every attempt can fail: `leaked` is worked out
// from the raw answer.
//   SPONSOR=key.json PEEK=<program id> node scripts/breakin.ts [out.json]
import { writeFileSync } from "node:fs";
import { Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import * as bank from "../src/chain.ts";
import { STAKE, base, finish, logger, sponsor, tableOf, waitFor } from "./lib.ts";

const log = logger();
const PEEK = new PublicKey(process.env.PEEK!);
const stranger = Keypair.generate();
const spy = await bank.teeRpc(stranger);

// Listen to everything the rollup will push, from before the table exists.
const heard: { feed: string; result: unknown }[] = [];
const socket = new WebSocket(spy.url.replace("https:", "wss:"));
await new Promise((ok, no) => {
  socket.onopen = ok;
  socket.onerror = no;
});
const feeds = new Map<number, string>();
const asked: string[] = [];
const subscribe = (feed: string, method: string, params: unknown[]) =>
  socket.send(JSON.stringify({ jsonrpc: "2.0", id: asked.push(feed), method, params }));
socket.onmessage = (m) => {
  const j = JSON.parse(String(m.data));
  if (j.id) feeds.set(j.result, asked[j.id - 1]);
  else heard.push({ feed: feeds.get(j.params.subscription) ?? "?", result: j.params.result });
};
const live = { encoding: "base64", commitment: "processed" };
/** Two people at the table: `me`, who will leave, and a rival who stays. */
async function twoPlayers() {
  const [me, rival] = [Keypair.generate(), Keypair.generate()];
  const id = BigInt(Math.floor(Math.random() * 2 ** 48));
  const [tee, theirs] = await Promise.all([bank.teeRpc(me), bank.teeRpc(rival)]);
  await base.send([bank.faucet(sponsor.publicKey, me.publicKey), bank.faucet(sponsor.publicKey, rival.publicKey), bank.open(sponsor.publicKey, me.publicKey, id, STAKE), bank.join(me.publicKey, me.publicKey, id)], [sponsor, me]);
  await base.send([bank.join(rival.publicKey, rival.publicKey, id), bank.lock(me.publicKey, id), bank.sendIn(sponsor.publicKey, id)], [sponsor, me, rival]);
  const dealTx = await tee.send([bank.seal(id), bank.takeSeat(id, 0), bank.takeSeat(id, 1), bank.deal(id)], [me]);
  return { me, rival, id, at: bank.addressesOf(id), tee, theirs, dealTx };
}
subscribe("accounts of the program", "programSubscribe", [bank.PROGRAM.toBase58(), live]);
subscribe("logs of the program", "logsSubscribe", [{ mentions: [bank.PROGRAM.toBase58()] }, live]);
subscribe("logs of the oracle", "logsSubscribe", [{ mentions: [bank.VRF.toBase58()] }, live]);

const round = await twoPlayers();
const { me, rival, id, at, tee, theirs, dealTx } = round;
subscribe("Books", "accountSubscribe", [at.books.toBase58(), live]);
subscribe("Seat", "accountSubscribe", [at.seat(0).toBase58(), live]);
subscribe("logs of Books", "logsSubscribe", [{ mentions: [at.books.toBase58()] }, live]);
const anon = new bank.Rpc(bank.TEE_RPC);
await waitFor("the round to open", async () => (await tableOf(spy, at.table))?.phase === bank.Phase.Open);
log("round open", id.toString());

/** A control is meant to work. `given` is something the attacker could not have known. */
type Attempt = { attack: string; as: string; kind: "attempt" | "control"; given?: string; saw: string; leaked: boolean };
const attempts: Attempt[] = [];
/** Run one attack. `leaked` decides from the raw answer whether a secret got out. */
async function attack(name: string, as: string, run: () => Promise<unknown>, leaked: (answer: string, raw: unknown) => boolean, more: { control?: boolean; given?: string } = {}) {
  let raw: unknown, answer: string;
  try {
    raw = await run();
    answer = JSON.stringify(raw) ?? "null";
  } catch (e) {
    raw = null;
    answer = `refused: ${(e as Error).message}`;
  }
  const got = !answer.startsWith("refused") && leaked(answer, raw);
  attempts.push({ attack: name, as, kind: more.control ? "control" : "attempt", given: more.given, saw: answer.slice(0, 700), leaked: more.control ? false : got });
  if (more.control && !got) throw new Error(`the control "${name}" did not work, so the tests prove nothing`);
  log(more.control ? "works " : got ? "LEAK  " : "safe  ", `${name} (${as}):`, answer.slice(0, 170));
}
const b64 = { encoding: "base64", commitment: "processed" };
const books = at.books.toBase58();
const seat = at.seat(0).toBase58();
/** The rollup answers for known signatures but blanks the contents. Any content is a leak. */
const txShows = (a: string) =>
  /"accountKeys":\[[^\]]|"instructions":\[[^\]]|"logMessages":\[[^\]]|Balances":\[[^\]]|"computeUnitsConsumed":[1-9]/.test(a);
/** Your own transaction names your own accounts. Logs and compute could say more than you know. */
const saysMore = (a: string) => /"logMessages":\[[^\]]|"logs":\[[^\]]|[uU]nitsConsumed":[1-9]|"innerInstructions":\[[^\]]/.test(a);
const hasData = (a: string) => /"data":\["[^"]{8,}"/.test(a);

// 1. Simply ask for the secrets.
for (const [as, rpc] of [["stranger", spy], ["no login", anon], ["a rival at the table", theirs]] as const) {
  await attack("getAccountInfo(Books)", as, () => rpc.call("getAccountInfo", [books, b64]), hasData);
}
await attack("getMultipleAccounts(Books, Seat)", "stranger", () => spy.call("getMultipleAccounts", [[books, seat], b64]), hasData);
await attack("getAccountInfo(Seat)", "stranger", () => spy.call("getAccountInfo", [seat, b64]), hasData);
await attack("getProgramAccounts", "stranger",
  () => spy.call("getProgramAccounts", [bank.PROGRAM.toBase58(), b64]), (a) => a.includes(books) || a.includes(seat));

// 2. Read the oracle's answer out of the ledger.
const historyOf = (rpc: bank.Rpc, a: PublicKey) =>
  rpc.call<{ signature: string; slot: number }[]>("getSignaturesForAddress", [a.toBase58(), { limit: 50, commitment: "confirmed" }]);
const readTx = (rpc: bank.Rpc, sig: string) =>
  rpc.call("getTransaction", [sig, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 1 }]);
await attack("history of Books", "stranger", () => historyOf(spy, at.books), (a) => a !== "[]" && a !== "null");
await attack("history of Seat", "stranger", () => historyOf(spy, at.seat(0)), (a) => a !== "[]" && a !== "null");
await attack("read the deal transaction", "stranger", () => readTx(spy, dealTx), txShows);
for (const [name, address] of [["the oracle program", bank.VRF], ["the oracle queue", bank.ORACLE_QUEUE], ["the player", me.publicKey], ["the crank", at.crank]] as const) {
  await attack(`find the oracle's answer through the history of ${name}`, "stranger", async () => {
    const list = await historyOf(spy, address);
    return (await Promise.all(list.slice(0, 20).map((x) => readTx(spy, x.signature)))).map((x) => JSON.stringify(x));
  }, (a) => a.includes(books));
}

// 3. Hand Books to a hostile program and have it published.
const peekIx = (target: PublicKey) =>
  new TransactionInstruction({ programId: PEEK, keys: [{ pubkey: target, isSigner: false, isWritable: false }], data: Buffer.alloc(0) });
const simulate = async (ix: TransactionInstruction, watch: PublicKey[], who = stranger, rpc = spy) => {
  const tx = new Transaction({ feePayer: who.publicKey, recentBlockhash: await rpc.blockhash() }).add(ix);
  tx.sign(who);
  return rpc.call("simulateTransaction", [tx.serialize().toString("base64"), {
    encoding: "base64", commitment: "processed", accounts: { encoding: "base64", addresses: watch.map(String) },
  }]);
};
const logsData = (a: string) => /Program data: |"returnData":\{/.test(a) || hasData(a);
const simulationSays = (a: string) => saysMore(a) || /"accounts":\[[^\]n]/.test(a) || logsData(a);
await attack("simulate a hostile program on Books", "stranger", () => simulate(peekIx(at.books), []), logsData);
await attack("simulate tick, asking for Books back", "stranger", () => simulate(bank.tick(id, 2), [at.books]),
  simulationSays);
await attack("run a hostile program on Books and read its log", "stranger", async () => {
  const sig = await spy.send([peekIx(at.books)], [stranger]);
  return readTx(spy, sig);
}, logsData);
await attack("the same hostile program on the public Table", "stranger", async () => {
  return simulate(peekIx(at.table), []);
}, (a) => a.includes("Program data: "), { control: true });

// A rival at the same table is the one with something to gain. Same questions, from the inside.
const RIVAL = "a rival at the table";
await attack("getMultipleAccounts(Books, the other Seat)", RIVAL, () => theirs.call("getMultipleAccounts", [[books, seat], b64]), hasData);
await attack("getProgramAccounts", RIVAL, () => theirs.call("getProgramAccounts", [bank.PROGRAM.toBase58(), b64]), (a) => a.includes(books) || a.includes(seat));
await attack("read the deal transaction", RIVAL, () => readTx(theirs, dealTx), txShows);
await attack("simulate a hostile program on Books", RIVAL, () => simulate(peekIx(at.books), [], rival, theirs), logsData);
await attack("simulate tick, asking for Books back", RIVAL, () => simulate(bank.tick(id, 2), [at.books], rival, theirs), simulationSays);
await attack("simulate withdraw, asking for Books back", RIVAL, () => simulate(bank.withdraw(rival.publicKey, id, 1), [at.books], rival, theirs), simulationSays);
await attack("simulate shout, asking for Books back", RIVAL, () => simulate(bank.shout(rival.publicKey, id, 1, true), [at.books], rival, theirs), simulationSays);

// 4. Notice a withdrawal by watching everything public around the moment it happens.
const listening: { feed: string; result: unknown }[] = [];
const ear = new WebSocket(theirs.url.replace("https:", "wss:"));
await new Promise((ok, no) => { ear.onopen = ok; ear.onerror = no; });
const asks = ["Books", "the other Seat", "logs of Books", "logs of the other Seat", "logs of the other player", "logs of the program"];
const ears = new Map<number, string>();
ear.onmessage = (m) => {
  const j = JSON.parse(String(m.data));
  if (j.id) ears.set(j.result, asks[j.id - 1]);
  else listening.push({ feed: ears.get(j.params.subscription) ?? "?", result: j.params.result });
};
[["accountSubscribe", books], ["accountSubscribe", seat], ...[books, seat, me.publicKey.toBase58(), bank.PROGRAM.toBase58()].map((x) => ["logsSubscribe", { mentions: [x] }] as const)]
  .forEach(([method, what], i) => ear.send(JSON.stringify({ jsonrpc: "2.0", id: i + 1, method, params: [what, live] })));
const look = async () => {
  const [table, prog, tableHistory, playerHistory] = await Promise.all([
    spy.call<{ value: unknown }>("getAccountInfo", [at.table.toBase58(), b64]).then((x) => JSON.stringify(x.value)),
    historyOf(spy, bank.PROGRAM).catch(() => []), historyOf(spy, at.table).catch(() => []), historyOf(spy, me.publicKey).catch(() => []),
  ]);
  return { table, prog, tableHistory, playerHistory };
};
await waitFor("the first statement", async () => ((await tableOf(spy, at.table))?.round.posted ?? 0) >= 1);
const exitTx = await tee.send([bank.withdraw(me.publicKey, id, 0)], [me]);
log("player withdrew", exitTx);
const after = await look();
for (const [where, list] of [["program", after.prog], ["Table", after.tableHistory], ["player", after.playerHistory]] as const) {
  await attack(`withdrawal in the ${where}'s history`, "stranger", async () => list.map((x) => x.signature), (a) => a.includes(exitTx));
}
for (const [where, address] of [["Books", at.books], ["the other Seat", at.seat(0)], ["the other player", me.publicKey], ["the Table", at.table], ["the program", bank.PROGRAM], ["the crank", at.crank]] as const) {
  await attack(`withdrawal in the history of ${where}`, RIVAL, async () => (await historyOf(theirs, address)).map((x) => x.signature), (a) => a.includes(exitTx));
}
await attack("count exits by the compute used by my own tick", RIVAL, async () => readTx(theirs, await theirs.send([bank.tick(id, 2)], [rival])), saysMore);
await attack("live feeds of Books, the other Seat and every log", RIVAL, async () => { await bank.sleep(500); return listening.filter((h) => !/"value":null/.test(JSON.stringify(h.result))); },
  (a) => a.includes(exitTx) || a.includes(books) || a.includes(seat) || hasData(a));
await attack("read back the withdrawal they signed", "the player who left", () => readTx(tee, exitTx), saysMore);
const handed = { given: "the withdrawal's signature, which only the player's browser has" };
await attack("read the withdrawal's contents", "stranger", () => readTx(spy, exitTx), txShows, handed);
await attack("learn when the withdrawal landed", "stranger", () => spy.call("getSignatureStatuses", [[exitTx]]), (a) => /"slot":\d+,"confirmations"/.test(a), handed);
await attack("count exits by the compute used by my own tick", "stranger", async () => readTx(spy, await spy.send([bank.tick(id, 2)], [stranger])), txShows);
await attack("live feeds of Books, Seat, logs and the oracle", "stranger",
  async () => {
    // Other projects share this oracle, and other tables this program: their last tick is
    // public. So look each event up, and keep what touches this table or cannot be read.
    const here = [books, seat, at.table, at.crank, at.vault].map(String);
    const events = heard.filter((h) => h.feed !== "accounts of the program" && !/"value":null/.test(JSON.stringify(h.result)));
    const ours = [];
    for (const e of events) {
      const sig = (e.result as { value?: { signature?: string } }).value?.signature;
      const tx = sig ? await readTx(spy, sig).catch(() => null) : null;
      const text = JSON.stringify(e.result) + JSON.stringify(tx);
      if (!sig || here.some((x) => text.includes(x)) || (!tx && text.includes(bank.PROGRAM.toBase58()))) ours.push(e);
    }
    return { events: events.length, touchingThisTable: ours };
  }, (a) => !a.includes('"touchingThisTable":[]'));
await attack("live feed of the program: Seat, or Books once sealed", "stranger", async () =>
  (heard.filter((h) => h.feed === "accounts of the program") as { result: { value: { pubkey: string; account: { data: [string] } } } }[])
    .map((h) => h.result.value)
    .filter((v) => v.pubkey === books || v.pubkey === seat)
    .map((v) => ({ who: v.pubkey === books ? "Books" : "Seat", phase: v.pubkey === books ? bank.readBooks(Buffer.from(v.account.data[0], "base64")).phase : -1 })),
  (_, raw) => (raw as { who: string; phase: number }[]).some((e) => e.who === "Seat" || e.phase > bank.Phase.Sealed));
const mine = bank.readSeat((await tee.account(at.seat(0), "processed"))!.data);
await attack("find the block and read it whole", "stranger", async () => {
  const slot = Number((await tableOf(spy, at.table))!.startSlot) + mine.exit;
  return spy.call("getBlock", [slot, { encoding: "json", transactionDetails: "full", maxSupportedTransactionVersion: 1, rewards: false }]);
}, (a) => a.includes(exitTx) || a.includes(books));
await attack("the player who left can read their own seat", "the player who left", async () => ({ drawer: "(hidden here)", exit: mine.exit }), () => mine.exit !== bank.NEVER, { control: true });

socket.close();
ear.close();
const end = await finish(round);
log("settled and paid", end.signature);
const count = (f: (a: Attempt) => boolean) => attempts.filter((a) => a.kind === "attempt" && f(a)).length;
const summary = {
  attempts: count((a) => !a.given), leaked: count((a) => !a.given && a.leaked),
  byStrangers: count((a) => !a.given && a.as === "stranger"), withNoLogin: count((a) => !a.given && a.as === "no login"), byARival: count((a) => !a.given && a.as === RIVAL), byThePlayerWhoLeft: count((a) => !a.given && a.as === "the player who left"),
  givenTheSignature: count((a) => !!a.given), givenTheSignatureLeaked: count((a) => !!a.given && a.leaked), controls: attempts.filter((a) => a.kind === "control").length,
};
console.log(JSON.stringify(summary));
const leaks = attempts.filter((a) => a.leaked);
log(leaks.length ? `${leaks.length} LEAKS: ${leaks.map((l) => l.attack).join("; ")}` : "no leaks");
if (process.argv[2]) {
  writeFileSync(process.argv[2], JSON.stringify({ when: new Date().toISOString(), table: id.toString(), program: bank.PROGRAM.toBase58(), stranger: stranger.publicKey.toBase58(), summary, attempts }, null, 2) + "\n");
}
