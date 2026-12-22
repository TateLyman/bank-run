// The one server route. It pays rent and fees for visitors who have no SOL,
// and finishes tables that got stuck. It never sees a drawer, an exit or a
// player's key, and it can't change where winnings go.
import type { IncomingMessage, ServerResponse } from "node:http";
import { Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import * as bank from "../src/chain.ts";
import { ACCOUNT } from "../src/discriminators.ts";

const STAKE = 100_00n;
const base = new bank.Rpc(process.env.BASE_RPC ?? bank.BASE_RPC);

let cached: Keypair | null = null;
function sponsor(): Keypair {
  if (cached) return cached;
  const raw = process.env.SPONSOR_KEY?.trim();
  if (!raw) throw new Oops(503, "The sponsor key is not set on this deployment.");
  return (cached = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw))));
}

class Oops extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------------- limits

const seen = new Map<string, number[]>();
/** Per visitor, kept in this instance's memory: a speed bump, not a wall. */
function perVisitor(ip: string, opening: boolean) {
  const now = Date.now();
  const mine = (seen.get(ip) ?? []).filter((t) => now - t < 600_000);
  if (mine.length >= 40) throw new Oops(429, "That is a lot of deposits. Try again in a few minutes.");
  // A new table costs the sponsor rent, so nobody gets many of those.
  if (opening) {
    const opened = (seen.get(`${ip} open`) ?? []).filter((t) => now - t < 600_000);
    if (opened.length >= 20) throw new Oops(429, "That is a lot of tables. Try again in a few minutes.");
    seen.set(`${ip} open`, [...opened, now]);
  }
  mine.push(now);
  seen.set(ip, mine);
  if (seen.size > 5000) seen.clear();
}

let checked = 0;
/** For everyone together, read from the chain, so every instance agrees. What
 *  counts is what the sponsor has spent in the last hour, not how often its
 *  address was mentioned: anybody can mention an address. */
const HOURLY = 1_200_000_000;
async function forEveryone(me: PublicKey) {
  if (Date.now() - checked < 10_000) return;
  const [account, recent] = await Promise.all([
    base.account(me),
    base.call<{ signature: string; blockTime: number | null }[]>("getSignaturesForAddress", [me.toBase58(), { limit: 1000, commitment: "confirmed" }]),
  ]);
  if (!account || account.lamports < 20_000_000) throw new Oops(503, "The sponsor wallet has run out of devnet SOL.");
  const hourAgo = Date.now() / 1000 - 3600;
  const then = recent.findIndex((s) => (s.blockTime ?? 0) < hourAgo);
  const past = recent[then < 0 ? recent.length - 1 : then];
  if (past && (await balanceAfter(past.signature, me)) - account.lamports > HOURLY) throw new Oops(429, "The bank is very busy. Try again in a few minutes.");
  checked = Date.now();
}
async function balanceAfter(signature: string, who: PublicKey): Promise<number> {
  const tx = await base.call<{ meta: { postBalances: number[]; loadedAddresses?: { writable: string[]; readonly: string[] } }; transaction: { message: { accountKeys: string[] } } } | null>("getTransaction",
    [signature, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 1 }]).catch(() => null);
  if (!tx) return 0;
  const keys = [...tx.transaction.message.accountKeys, ...(tx.meta.loadedAddresses?.writable ?? []), ...(tx.meta.loadedAddresses?.readonly ?? [])];
  return tx.meta.postBalances[keys.indexOf(who.toBase58())] ?? 0;
}

// ---------------------------------------------------------------- requests

const key = (x: unknown, what: string) => {
  try {
    return new PublicKey(String(x));
  } catch {
    throw new Oops(400, `That is not a valid ${what}.`);
  }
};
const idOf = (x: unknown) => {
  if (!/^\d{1,20}$/.test(String(x))) throw new Oops(400, "That is not a table number.");
  return BigInt(String(x));
};

/** Create the winnings account of a wallet that has never held play dollars. */
const createPurse = (payer: PublicKey, owner: PublicKey) =>
  new TransactionInstruction({
    programId: bank.ATA,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: bank.purseOf(owner), isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: bank.MINT, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: bank.TOKEN, isSigner: false, isWritable: false },
    ],
    data: Uint8Array.of(1) as Buffer,
  });

/** Sign as fee payer and hand back; it is worthless until the player signs too. */
async function halfSigned(ixs: TransactionInstruction[]) {
  const tx: Transaction = await base.build(ixs, sponsor().publicKey);
  tx.partialSign(sponsor());
  return tx.serialize({ requireAllSignatures: false }).toString("base64");
}

async function vaultOf(id: bigint) {
  const a = await base.account(bank.addressesOf(id).vault);
  return a && bank.readVault(a.data);
}

type Ask = Record<string, unknown>;
const actions: Record<string, (ask: Ask) => Promise<unknown>> = {
  /** A new table with the caller in the first seat. `alone` starts it at once. */
  async open(ask) {
    const me = sponsor().publicKey;
    const player = key(ask.player, "player");
    const wallet = key(ask.wallet ?? ask.player, "wallet");
    await forEveryone(me);
    let id = BigInt(Math.floor(Math.random() * 2 ** 48));
    if (ask.after) {
      // Friends playing again: the first one back opens the table, the rest join it.
      // Anyone can work out the number, so a table that a stranger opened there is passed over.
      const friends = Array.isArray(ask.friends) ? ask.friends.slice(0, bank.SEATS).map(String) : [];
      id = bank.nextTable(idOf(ask.after));
      for (let i = 0; i < 6; i++, id = bank.nextTable(id)) {
        let vault = await vaultOf(id);
        if (!vault) {
          const [last] = await base.call<{ blockTime?: number }[]>("getSignaturesForAddress", [bank.addressesOf(id).vault.toBase58(), { limit: 1 }]);
          if (!last) break; // nobody has ever opened it
          // A friend may have opened it this very second, and not every node knows yet.
          for (let k = 0; k < 8 && !vault && Date.now() / 1000 - (last.blockTime ?? Infinity) < 20; k++) {
            await bank.sleep(400);
            vault = await vaultOf(id);
          }
        }
        if (vault && !vault.locked && vault.seated < bank.SEATS && friends.includes(vault.players[0].toBase58())) return actions.join({ ...ask, id: id.toString() });
      }
    }
    const ixs = [bank.faucet(me, player)];
    if (!wallet.equals(player)) ixs.push(createPurse(me, wallet));
    ixs.push(bank.open(me, player, id, STAKE), bank.join(player, wallet, id));
    if (ask.alone) ixs.push(bank.lock(player, id), bank.sendIn(me, id));
    return { id: id.toString(), tx: await halfSigned(ixs) };
  },

  async join(ask) {
    const me = sponsor().publicKey;
    const id = idOf(ask.id);
    const player = key(ask.player, "player");
    const wallet = key(ask.wallet ?? ask.player, "wallet");
    const [vault] = await Promise.all([vaultOf(id), forEveryone(me)]);
    if (!vault) throw new Oops(404, "That table has closed.");
    if (vault.locked) throw new Oops(409, "That table has already started.");
    if (vault.seated >= bank.SEATS) throw new Oops(409, "That table is full.");
    if (vault.stake !== STAKE) throw new Oops(409, "That table asks for a different stake.");
    const ixs = [bank.faucet(me, player)];
    if (!wallet.equals(player)) ixs.push(createPurse(me, wallet));
    ixs.push(bank.join(player, wallet, id));
    return { id: id.toString(), tx: await halfSigned(ixs) };
  },

  /** The host closes the lobby; NPCs take the empty seats. */
  async lock(ask) {
    const id = idOf(ask.id);
    const vault = await vaultOf(id);
    if (!vault) throw new Oops(404, "That table has closed.");
    const player = key(ask.player, "player");
    const ixs = vault.locked ? [] : [bank.lock(player, id)];
    return { id: id.toString(), tx: await halfSigned([...ixs, bank.sendIn(sponsor().publicKey, id)]) };
  },

  /** The host gives up before the doors open. Every stake goes back. */
  async close(ask) {
    const id = idOf(ask.id);
    const vault = await vaultOf(id);
    if (!vault) throw new Oops(404, "That table has closed.");
    if (vault.locked) throw new Oops(409, "That table has already started.");
    const back = bank.refund(key(ask.player, "player"), id, vault.rentPayer, vault.wallets.slice(0, vault.seated));
    return { id: id.toString(), tx: await halfSigned([back, bank.sweep(id, vault.rentPayer)]) };
  },

  /** Finish tables that stopped half way. Every step here is open to anyone. */
  async tidy(ask) {
    if (ask.id !== undefined) return { done: [await mend(await vaultOf(idOf(ask.id)), true)] };
    const found = await base.call<{ account: { data: [string, string] } }[]>("getProgramAccounts",
      [bank.PROGRAM.toBase58(), { encoding: "base64", commitment: "confirmed", filters: [{ memcmp: { offset: 0, bytes: bank.base58(Uint8Array.from(ACCOUNT.Vault)) } }] }]);
    const vaults = found.map((f) => bank.readVault(Uint8Array.from(Buffer.from(f.account.data[0], "base64"))));
    // Only the ones that have run out of time: a round that should have ended, a lobby nobody came to.
    const late = vaults.filter((v) => Date.now() / 1000 - Number(v.openedAt) > (v.locked ? 240 : 1830)).sort((a, b) => Number(a.openedAt - b.openedAt));
    return { open: vaults.length, late: late.length, done: await Promise.all(late.slice(0, 8).map((v) => mend(v, false))) };
  },
};

/** `asked` by someone at that table. Otherwise a round nobody dealt is left to be
 *  refunded: dealing it now would only cost the players their stakes. */
async function mend(v: bank.Vault | null, asked: boolean): Promise<string> {
  if (!v) return "closed";
  const me = sponsor();
  const at = bank.addressesOf(v.id);
  const age = Date.now() / 1000 - Number(v.openedAt);
  const wallets = v.wallets.slice(0, v.seated);
  try {
    if (!v.locked) {
      if (age < 1830) return "waiting for players";
      await base.send([bank.refund(me.publicKey, v.id, v.rentPayer, wallets), bank.sweep(v.id, v.rentPayer)], [me]);
      return "refunded";
    }
    const books = await base.account(at.books);
    const home = books?.owner === bank.PROGRAM.toBase58();
    if (home && bank.readBooks(books.data).phase === bank.Phase.Settled) {
      const purses = await Promise.all(wallets.map((x) => base.account(bank.purseOf(x))));
      const missing = wallets.filter((_, i) => !purses[i]).map((x) => createPurse(me.publicKey, x));
      await base.send([...missing, bank.payout(v.id, v.rentPayer, wallets)], [me]);
      return "paid";
    }
    // No round lasts a quarter of an hour. The vault never left Solana.
    if (age > 930) {
      await base.send([bank.refund(me.publicKey, v.id, v.rentPayer, wallets)], [me]);
      return "refunded";
    }
    if (!asked) return "left for its refund";
    if (home) await base.send([bank.sendIn(me.publicKey, v.id)], [me]);
    const anyone = Keypair.generate();
    const tee = await bank.teeRpc(anyone);
    const table = await tee.account(at.table);
    const phase = table ? bank.readTable(table.data).phase : -1;
    if (phase < bank.Phase.Open) {
      await bank.setOut(tee, v.id, v.seated, anyone);
      return "dealt";
    }
    // The crank keeps time and goes home by itself. If it stopped, do its work.
    const over = phase !== bank.Phase.Open;
    await tee.send([over ? bank.settle(v.id, v.seated) : bank.tick(v.id, v.seated)], [anyone]);
    return over ? "settled" : "in play";
  } catch (e) {
    return `stuck: ${String(e).slice(0, 160)}`;
  }
}

async function body(req: IncomingMessage): Promise<Ask> {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 2000) throw new Oops(413, "Too much.");
  }
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Oops(400, "That is not JSON.");
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const answer = (status: number, x: unknown) => {
    res.statusCode = status;
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "no-store");
    res.end(JSON.stringify(x));
  };
  try {
    const what = new URL(req.url ?? "/", "http://x").searchParams.get("do") ?? "";
    const action = Object.hasOwn(actions, what) ? actions[what] : null;
    if (!action || req.method !== "POST") throw new Oops(404, "No such service.");
    perVisitor(String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress).split(",")[0], what === "open");
    answer(200, await action(await body(req)));
  } catch (e) {
    if (e instanceof Oops) return answer(e.status, { error: e.message });
    console.error(e);
    answer(502, { error: "Devnet did not answer properly. Try again." });
  }
}
