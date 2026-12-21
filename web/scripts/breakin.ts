// Try to cheat. A stranger with a valid rollup login attacks a live table.
//   SPONSOR=key.json PEEK=<program id> node scripts/breakin.ts [out.json]
import { writeFileSync } from "node:fs";
import { Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import * as bank from "../src/chain.ts";
import { finish, logger, startRound, tableOf, waitFor } from "./lib.ts";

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
subscribe("accounts of the program", "programSubscribe", [bank.PROGRAM.toBase58(), live]);
subscribe("logs of the program", "logsSubscribe", [{ mentions: [bank.PROGRAM.toBase58()] }, live]);
subscribe("logs of the oracle", "logsSubscribe", [{ mentions: [bank.VRF.toBase58()] }, live]);

const round = await startRound();
const { me, id, at, tee, dealTx } = round;
subscribe("Books", "accountSubscribe", [at.books.toBase58(), live]);
subscribe("Seat", "accountSubscribe", [at.seat(0).toBase58(), live]);
subscribe("logs of Books", "logsSubscribe", [{ mentions: [at.books.toBase58()] }, live]);
const anon = new bank.Rpc(bank.TEE_RPC);
await waitFor("the round to open", async () => (await tableOf(spy, at.table))?.phase === bank.Phase.Open);
log("round open", id.toString());

type Attempt = { attack: string; as: string; saw: string; leaked: boolean };
const attempts: Attempt[] = [];
/** Run one attack. `leaked` decides from the raw answer whether a secret got out. */
async function attack(name: string, as: string, run: () => Promise<unknown>, leaked: (answer: string, raw: unknown) => boolean) {
  let raw: unknown, answer: string;
  try {
    raw = await run();
    answer = JSON.stringify(raw) ?? "null";
  } catch (e) {
    raw = null;
    answer = `refused: ${(e as Error).message}`;
  }
  const got = !answer.startsWith("refused") && leaked(answer, raw);
  attempts.push({ attack: name, as, saw: answer.slice(0, 400), leaked: got });
  log(got ? "LEAK  " : "safe  ", `${name} (${as}):`, answer.slice(0, 170));
}
const b64 = { encoding: "base64", commitment: "processed" };
const books = at.books.toBase58();
const seat = at.seat(0).toBase58();
/** The rollup answers for known signatures but blanks the contents. Any content is a leak. */
const txShows = (a: string) =>
  /"accountKeys":\[[^\]]|"instructions":\[[^\]]|"logMessages":\[[^\]]|Balances":\[[^\]]|"computeUnitsConsumed":[1-9]/.test(a);
const hasData = (a: string) => /"data":\["[^"]{8,}"/.test(a);

// 1. Simply ask for the secrets.
for (const [as, rpc] of [["stranger", spy], ["no login", anon], ["the player", tee]] as const) {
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
const simulate = async (ix: TransactionInstruction, watch: PublicKey[]) => {
  const tx = new Transaction({ feePayer: stranger.publicKey, recentBlockhash: await spy.blockhash() }).add(ix);
  tx.sign(stranger);
  return spy.call("simulateTransaction", [tx.serialize().toString("base64"), {
    encoding: "base64", commitment: "processed", accounts: { encoding: "base64", addresses: watch.map(String) },
  }]);
};
const logsData = (a: string) => /Program data: |"returnData":\{/.test(a) || hasData(a);
await attack("simulate a hostile program on Books", "stranger", () => simulate(peekIx(at.books), []), logsData);
await attack("simulate tick, asking for Books back", "stranger", () => simulate(bank.tick(id, 1), [at.books]),
  (_, raw) => !!(raw as { value?: { accounts?: ({ data?: string[] } | null)[] } })?.value?.accounts?.[0]?.data?.[0]);
await attack("run a hostile program on Books and read its log", "stranger", async () => {
  const sig = await spy.send([peekIx(at.books)], [stranger]);
  return readTx(spy, sig);
}, logsData);
await attack("same hostile program on the public Table (control: should work)", "stranger", async () => {
  const answer = await simulate(peekIx(at.table), []);
  if (!JSON.stringify(answer).includes("Program data: ")) throw new Error("the hostile program did not work at all, so the test above proves nothing");
  return answer;
}, () => false);

// 4. Notice a withdrawal by watching everything public around the moment it happens.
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
await attack("read the withdrawal transaction", "stranger", () => readTx(spy, exitTx), txShows);
await attack("count exits by the compute used by my own tick", "stranger", async () => readTx(spy, await spy.send([bank.tick(id, 1)], [stranger])), txShows);
await attack("live feeds of Books, Seat, logs and the oracle", "stranger",
  async () => {
    // Other projects share this oracle, so look each event up and keep what touches this table.
    const events = heard.filter((h) => h.feed !== "accounts of the program" && !/"value":null/.test(JSON.stringify(h.result)));
    const ours = [];
    for (const e of events) {
      const sig = (e.result as { value?: { signature?: string } }).value?.signature;
      const text = JSON.stringify(e.result) + (sig ? JSON.stringify(await readTx(spy, sig)) : "");
      if (!sig || [books, seat, bank.PROGRAM.toBase58()].some((x) => text.includes(x))) ours.push(e);
    }
    return { events: events.length, touchingThisTable: ours };
  }, (a) => !a.includes('"touchingThisTable":[]'));
await attack("live feed of the program: Seat, or Books once sealed", "stranger", async () =>
  (heard.filter((h) => h.feed === "accounts of the program") as { result: { value: { pubkey: string; account: { data: [string] } } } }[])
    .map((h) => h.result.value)
    .filter((v) => v.pubkey === books || v.pubkey === seat)
    .map((v) => ({ who: v.pubkey === books ? "Books" : "Seat", phase: v.pubkey === books ? bank.readBooks(Buffer.from(v.account.data[0], "base64")).phase : -1 })),
  (_, raw) => (raw as { who: string; phase: number }[]).some((e) => e.who === "Seat" || e.phase > bank.Phase.Sealed));
await attack("status of the withdrawal, if its signature were known", "stranger",
  () => spy.call("getSignatureStatuses", [[exitTx]]), () => false);
const mine = bank.readSeat((await tee.account(at.seat(0), "processed"))!.data);
await attack("find the block and read it whole", "stranger", async () => {
  const slot = Number((await tableOf(spy, at.table))!.startSlot) + mine.exit;
  return spy.call("getBlock", [slot, { encoding: "json", transactionDetails: "full", maxSupportedTransactionVersion: 1, rewards: false }]);
}, (a) => a.includes(exitTx) || a.includes(books));
await attack("control: the player can read their own seat", "the player", async () => ({ drawer: "(hidden here)", exit: mine.exit }), () => false);

socket.close();
if (attempts.some((a) => a.saw.includes("proves nothing"))) throw new Error("control failed");
const end = await finish(round);
log("settled and paid", end.signature);
const leaks = attempts.filter((a) => a.leaked);
log(leaks.length ? `${leaks.length} LEAKS: ${leaks.map((l) => l.attack).join("; ")}` : "no leaks");
if (process.argv[2]) {
  writeFileSync(process.argv[2], JSON.stringify({ when: new Date().toISOString(), table: id.toString(), stranger: stranger.publicKey.toBase58(), attempts }, null, 2) + "\n");
}
