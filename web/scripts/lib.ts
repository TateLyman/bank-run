// Shared by the scripts: keys, logging, and the steps every round starts with.
import { readFileSync } from "node:fs";
import { Keypair, PublicKey } from "@solana/web3.js";
import * as bank from "../src/chain.ts";

export const loadKey = (path: string) =>
  Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
export const sponsor = loadKey(process.env.SPONSOR ?? "keys/sponsor.json");
export const base = new bank.Rpc(bank.BASE_RPC);
export const STAKE = 100_00n;

export function logger(tag = "") {
  const t0 = Date.now();
  return (...x: unknown[]) => console.log(`${tag}${((Date.now() - t0) / 1000).toFixed(2).padStart(6)}s`, ...x);
}

/** A burner stakes at a fresh table with five NPCs, and the drawers are dealt. */
export async function startRound() {
  const me = Keypair.generate();
  const id = BigInt(Math.floor(Math.random() * 2 ** 48));
  const at = bank.addressesOf(id);
  const tee = await bank.teeRpc(me);
  const stakeTx = await base.send([
    bank.faucet(sponsor.publicKey, me.publicKey),
    bank.open(sponsor.publicKey, me.publicKey, id, STAKE),
    bank.join(me.publicKey, me.publicKey, id),
    bank.lock(me.publicKey, id),
    bank.sendIn(sponsor.publicKey, id),
  ], [sponsor, me]);
  const asked = Date.now();
  const dealTx = await tee.send([bank.seal(id), bank.takeSeat(id, 0), bank.deal(id)], [me]);
  return { me, id, at, tee, stakeTx, dealTx, asked };
}

export async function tableOf(rpc: bank.Rpc, address: PublicKey) {
  const a = await rpc.account(address, "processed");
  return a && bank.readTable(a.data);
}

export async function waitFor<T>(what: string, get: () => Promise<T | null | undefined | false>, ms = 30_000, every = 150): Promise<T> {
  for (const until = Date.now() + ms; Date.now() < until; await bank.sleep(every)) {
    const got = await get();
    if (got) return got;
  }
  throw new Error(`Timed out waiting for ${what}`);
}

type Logged = { meta: { err: unknown; logMessages: string[] } } | null;

/** Wait for the automatic payout. If it does not come, pay by hand and say so. */
export async function finish(r: { id: bigint; at: ReturnType<typeof bank.addressesOf>; me: Keypair }) {
  const home = async () => {
    const [vault, books] = await Promise.all([base.account(r.at.vault), base.account(r.at.books)]);
    return !vault ? "paid" : books?.owner === bank.PROGRAM.toBase58() ? "home" : null;
  };
  let state = await waitFor("the books to return to Solana", home, 60_000, 400);
  for (let i = 0; state === "home" && i < 15; i++) {
    await bank.sleep(400);
    state = (await home()) ?? "home";
  }
  const automatic = state === "paid";
  if (!automatic) await base.send([bank.payout(r.id, sponsor.publicKey, [r.me.publicKey])], [sponsor]);
  return waitFor("the payout record", async () => {
    const list = await base.call<{ signature: string; err: unknown }[]>("getSignaturesForAddress", [r.at.vault.toBase58(), { limit: 10, commitment: "confirmed" }]);
    for (const { signature, err } of list) {
      if (err) continue;
      const tx = await base.call<Logged>("getTransaction", [signature, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 1 }]);
      const books = tx && bank.booksFromLogs(tx.meta.logMessages);
      if (books) return { automatic, signature, books, logs: tx.meta.logMessages };
    }
    return null;
  }, 30_000, 700);
}
