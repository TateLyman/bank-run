// Everything the app and the scripts need to talk to the Bank Run program.
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import type { AccountMeta, Keypair } from "@solana/web3.js";
import nacl from "tweetnacl";
import { ACCOUNT, IX } from "./discriminators.ts";

const key = (s: string) => new PublicKey(s);
export const BASE_RPC = "https://rpc.magicblock.app/devnet";
export const TEE_RPC = "https://devnet-tee.magicblock.app";
export const PROGRAM = key("H8KgAGRT6q1HK63KjN4QcFLKS7Y8kvsVE3UXtkZMpre7");
export const TEE_VALIDATOR = key("MTEWGuqxUpYZGFJQcp8tLN7x5v9BSeoFHYWQQ3n3xzo");
export const DELEGATION = key("DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh");
export const PERMISSIONS = key("ACLseoPoyC3cBqoUtkbjZ4aDrkurZW86v19pXz2XQnp1");
export const HYDRA = key("eHyd5BU8QffvHi4GnXwxrK4WpS7pM2x9UGKHBWii7mf");
export const VRF = key("Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz");
export const ORACLE_QUEUE = key("5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc");
export const MAGIC = key("Magic11111111111111111111111111111111111111");
export const MAGIC_CONTEXT = key("MagicContext1111111111111111111111111111111");
export const RENT_VAULT = key("MagicVau1t999999999999999999999999999999999");
export const TOKEN = key("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ATA = key("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const SLOT_HASHES = key("SysvarS1otHashes111111111111111111111111111");

export const SEATS = 6;
export const NEVER = 0xffffffff;
export const Phase = {
  Lobby: 0, Locked: 1, Sealed: 2, Asked: 3, Dealt: 4, Open: 5, Shut: 6, Void: 7, Settled: 8,
} as const;

const utf8 = (s: string) => new TextEncoder().encode(s);
export function u64(n: bigint): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, n, true);
  return b;
}
const pda = (seeds: Uint8Array[], program = PROGRAM) =>
  PublicKey.findProgramAddressSync(seeds as Buffer[], program)[0];

export const HOUSE = pda([utf8("house")]);
export const MINT = pda([utf8("mint")]);
export const TILL = pda([utf8("till")]);
const PROGRAM_IDENTITY = pda([utf8("identity")]);
const FEE_VAULT = pda([utf8("magic-fee-vault"), TEE_VALIDATOR.toBytes()], DELEGATION);

export const purseOf = (wallet: PublicKey) => pda([wallet.toBytes(), TOKEN.toBytes(), MINT.toBytes()], ATA);
export const permissionOf = (a: PublicKey) => pda([utf8("permission:"), a.toBytes()], PERMISSIONS);

export function addressesOf(id: bigint) {
  const n = u64(id);
  const books = pda([utf8("books"), n]);
  const seed = new Uint8Array(32);
  seed.set(n);
  return {
    vault: pda([utf8("vault"), n]),
    cash: pda([utf8("cash"), n]),
    books,
    table: pda([utf8("table"), n]),
    crank: pda([utf8("crank"), books.toBytes(), seed], HYDRA),
    seat: (i: number) => pda([utf8("seat"), n, Uint8Array.of(i)]),
  };
}

// ---------------------------------------------------------------- instructions

const w = (pubkey: PublicKey): AccountMeta => ({ pubkey, isSigner: false, isWritable: true });
const r = (pubkey: PublicKey): AccountMeta => ({ pubkey, isSigner: false, isWritable: false });
const sw = (pubkey: PublicKey): AccountMeta => ({ pubkey, isSigner: true, isWritable: true });
const s = (pubkey: PublicKey): AccountMeta => ({ pubkey, isSigner: true, isWritable: false });

function ix(name: keyof typeof IX, keys: AccountMeta[], ...args: Uint8Array[]): TransactionInstruction {
  const parts = [Uint8Array.from(IX[name]), ...args];
  const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    data.set(p, at);
    at += p.length;
  }
  return new TransactionInstruction({ programId: PROGRAM, keys, data: data as Buffer });
}

export const initHouse = (payer: PublicKey) =>
  ix("init_house", [sw(payer), r(HOUSE), w(MINT), w(TILL), r(TOKEN), r(SystemProgram.programId)]);

export const faucet = (payer: PublicKey, owner: PublicKey) =>
  ix("faucet", [sw(payer), r(owner), w(purseOf(owner)), w(MINT), r(HOUSE), r(TOKEN), r(ATA), r(SystemProgram.programId)]);

export function open(payer: PublicKey, host: PublicKey, id: bigint, stake: bigint) {
  const a = addressesOf(id);
  return ix("open",
    [sw(payer), s(host), w(a.vault), w(a.cash), w(a.books), r(MINT), r(TOKEN), r(SystemProgram.programId)],
    u64(id), u64(stake));
}

export function join(player: PublicKey, wallet: PublicKey, id: bigint) {
  const a = addressesOf(id);
  return ix("join", [s(player), w(a.vault), w(a.cash), w(purseOf(player)), r(TOKEN)], wallet.toBytes());
}

export function lock(caller: PublicKey, id: bigint) {
  const a = addressesOf(id);
  return ix("lock", [s(caller), w(a.vault), w(a.cash), w(a.books), w(TILL), r(HOUSE), r(TOKEN)]);
}

export function sendIn(payer: PublicKey, id: bigint) {
  const { books } = addressesOf(id);
  const b = books.toBytes();
  return ix("send_in", [
    sw(payer),
    w(pda([utf8("buffer"), b])),
    w(pda([utf8("delegation"), b], DELEGATION)),
    w(pda([utf8("delegation-metadata"), b], DELEGATION)),
    w(books),
    r(PROGRAM), r(DELEGATION), r(SystemProgram.programId),
  ], u64(id));
}

export function seal(id: bigint) {
  const a = addressesOf(id);
  return ix("seal", [
    w(a.books), w(permissionOf(a.books)), w(a.table), w(a.crank), w(RENT_VAULT), r(MAGIC), r(PERMISSIONS), r(HYDRA),
  ]);
}

export function takeSeat(id: bigint, i: number) {
  const a = addressesOf(id);
  return ix("take_seat",
    [w(a.books), w(a.seat(i)), w(permissionOf(a.seat(i))), w(RENT_VAULT), r(MAGIC), r(PERMISSIONS)],
    Uint8Array.of(i));
}

export const deal = (id: bigint) =>
  ix("deal", [
    w(addressesOf(id).books), w(ORACLE_QUEUE), r(PROGRAM_IDENTITY), r(VRF), r(SLOT_HASHES), r(SystemProgram.programId),
  ]);

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export function tick(id: bigint, humans: number) {
  const a = addressesOf(id);
  return ix("tick", [w(a.books), w(a.table), ...range(humans).map((i) => w(a.seat(i)))]);
}

export function withdraw(player: PublicKey, id: bigint, i: number) {
  const a = addressesOf(id);
  return ix("withdraw", [s(player), w(a.books), w(a.seat(i))]);
}

export function shout(player: PublicKey, id: bigint, i: number, run: boolean) {
  const a = addressesOf(id);
  return ix("shout", [s(player), w(a.books), w(a.table)], Uint8Array.of(i, run ? 1 : 0));
}

export function settle(id: bigint, humans: number) {
  const a = addressesOf(id);
  return ix("settle", [
    w(a.books), w(a.table), w(permissionOf(a.books)), w(a.crank), w(RENT_VAULT), w(MAGIC_CONTEXT), w(FEE_VAULT),
    r(MAGIC), r(PERMISSIONS), r(HYDRA),
    ...range(humans).flatMap((i) => [w(a.seat(i)), w(permissionOf(a.seat(i)))]),
  ]);
}

/** Where the people at one table meet for the next. Everyone works out the same number. */
export const nextTable = (id: bigint) => (id * 6364136223846793005n + 1442695040888963407n) & ((1n << 48n) - 1n);

/** Is this step a deposit? And is it exactly the one we would have written? */
export const isJoin = (ix: TransactionInstruction) => ix.programId.equals(PROGRAM) && IX.join.every((b, k) => ix.data[k] === b);
/** Somebody else's program, asking for this player's signature. */
export const isForeign = (ix: TransactionInstruction, me: PublicKey) => !ix.programId.equals(PROGRAM) && ix.keys.some((k) => k.pubkey.equals(me));
export const sameStep = (a: TransactionInstruction, b: TransactionInstruction) =>
  a.programId.equals(b.programId) && a.data.length === b.data.length && a.data.every((x, k) => x === b.data[k]) &&
  a.keys.length === b.keys.length && a.keys.every((k, n) => k.pubkey.equals(b.keys[n].pubkey));

export function payout(id: bigint, rentPayer: PublicKey, wallets: PublicKey[]) {
  const a = addressesOf(id);
  return ix("payout",
    [w(a.vault), w(a.cash), w(a.books), w(TILL), w(rentPayer), r(TOKEN), ...wallets.map((x) => w(purseOf(x)))]);
}

export function refund(caller: PublicKey, id: bigint, rentPayer: PublicKey, wallets: PublicKey[]) {
  const a = addressesOf(id);
  return ix("refund",
    [s(caller), w(a.vault), w(a.cash), r(a.books), w(TILL), w(rentPayer), r(TOKEN), ...wallets.map((x) => w(purseOf(x)))]);
}

/** The rent of the books of a table that was refunded. */
export function sweep(id: bigint, rentPayer: PublicKey) {
  const a = addressesOf(id);
  return ix("sweep", [w(a.books), r(a.vault), w(rentPayer)]);
}

// ---------------------------------------------------------------- accounts

class Reader {
  at = 0;
  view: DataView;
  bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  u8 = () => this.view.getUint8(this.at++);
  bool = () => this.u8() === 1;
  u32 = () => this.view.getUint32((this.at += 4) - 4, true);
  i32 = () => this.view.getInt32((this.at += 4) - 4, true);
  u64 = () => this.view.getBigUint64((this.at += 8) - 8, true);
  i64 = () => this.view.getBigInt64((this.at += 8) - 8, true);
  raw = (n: number) => this.bytes.slice(this.at, (this.at += n));
  key = () => new PublicKey(this.raw(32));
  many = <T>(n: number, f: () => T): T[] => range(n).map(f);
}

function reader(name: keyof typeof ACCOUNT, bytes: Uint8Array): Reader {
  const read = new Reader(bytes);
  const tag = read.raw(8);
  if (ACCOUNT[name].some((b, i) => b !== tag[i])) throw new Error(`Not a ${name} account`);
  return read;
}

function round(b: Reader) {
  return {
    slotsPerS: b.u32(),
    drawers: b.many(SEATS, b.u8),
    npc: b.many(SEATS, b.bool),
    line: b.many(SEATS, b.u32),
    react: b.many(SEATS, b.u32),
    liar: b.many(SEATS, b.bool),
    speak: b.many(SEATS, b.u32),
    gloat: b.many(SEATS, b.u32),
    nudge: b.many(SEATS, b.i32),
    due: b.many(SEATS, b.u32),
    going: b.many(SEATS, b.bool),
    exit: b.many(SEATS, b.u32),
    exits: b.u8(),
    shut: b.u32(),
    statements: b.many(24, b.u8),
    posted: b.u8(),
    shouts: b.many(24, () => ({ slot: b.u32(), seat: b.u8(), run: b.bool() })),
    said: b.u8(),
  };
}
export type Round = ReturnType<typeof round>;
export const readRound = (bytes: Uint8Array) => round(new Reader(bytes));

export function readTable(bytes: Uint8Array) {
  const b = reader("Table", bytes);
  return {
    id: b.u64(), bump: b.u8(), phase: b.u8(), humans: b.u8(), stake: b.u64(), startSlot: b.u64(),
    players: b.many(SEATS, b.key), vrf: b.raw(32), round: round(b),
  };
}
export type Table = ReturnType<typeof readTable>;

export function readBooks(bytes: Uint8Array) {
  const b = reader("Books", bytes);
  return {
    id: b.u64(), bump: b.u8(), phase: b.u8(), humans: b.u8(), seated: b.u8(), stake: b.u64(),
    askedSlot: b.u64(), startSlot: b.u64(), doneSlot: b.u64(), rentPayer: b.key(), crank: b.key(),
    players: b.many(SEATS, b.key), wallets: b.many(SEATS, b.key), vrf: b.raw(32), round: round(b),
  };
}
export type Books = ReturnType<typeof readBooks>;

export function readSeat(bytes: Uint8Array) {
  const b = reader("Seat", bytes);
  return {
    id: b.u64(), index: b.u8(), bump: b.u8(), player: b.key(), dealt: b.bool(), drawer: b.u8(), exit: b.u32(),
    late: b.bool(),
  };
}
export type Seat = ReturnType<typeof readSeat>;

export function readVault(bytes: Uint8Array) {
  const b = reader("Vault", bytes);
  return {
    id: b.u64(), bump: b.u8(), cashBump: b.u8(), locked: b.bool(), seated: b.u8(), stake: b.u64(),
    openedAt: b.i64(), rentPayer: b.key(), host: b.key(), players: b.many(SEATS, b.key),
    wallets: b.many(SEATS, b.key),
  };
}
export type Vault = ReturnType<typeof readVault>;

/** The payout transaction logs the whole round before closing it. */
export function recordFromLogs(logs: string[]): { books: Books; raw: Uint8Array } | null {
  for (const line of logs) {
    if (!line.startsWith("Program data: ")) continue;
    const raw = fromBase64(line.slice(14).split(" ")[0]);
    if (ACCOUNT.Books.every((b, i) => b === raw[i])) return { books: readBooks(raw), raw };
  }
  return null;
}
export const booksFromLogs = (logs: string[]) => recordFromLogs(logs)?.books ?? null;

// ---------------------------------------------------------------- RPC

export class RpcError extends Error {
  detail: unknown;
  constructor(method: string, detail: unknown) {
    super(`${method}: ${JSON.stringify(detail)}`);
    this.detail = detail;
  }
}

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function base58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = "";
  for (; n > 0n; n /= 58n) out = B58[Number(n % 58n)] + out;
  for (const b of bytes) {
    if (b) break;
    out = "1" + out;
  }
  return out;
}
export const toBase64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
export const fromBase64 = (t: string) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export class Rpc {
  url: string;
  #type: string;
  constructor(url: string, type = "application/json") {
    this.url = url;
    this.#type = type;
  }
  async call<T>(method: string, params: unknown[] = []): Promise<T> {
    for (let tries = 0; ; tries++) {
      const res = await fetch(this.url, {
        method: "POST",
        headers: { "content-type": this.#type },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      if (res.status === 415 && this.#type !== "application/json") {
        this.#type = "application/json";
        continue;
      }
      if (res.status === 429 && tries < 5) {
        await sleep(400 * 2 ** tries);
        continue;
      }
      const text = await res.text();
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        throw new RpcError(method, `${res.status} ${text.slice(0, 200)}`);
      }
      if (body.error) throw new RpcError(method, body.error);
      return body.result as T;
    }
  }
  async account(address: PublicKey, commitment = "confirmed") {
    const { value } = await this.call<{ value: null | { data: [string, string]; owner: string; lamports: number } }>(
      "getAccountInfo", [address.toBase58(), { encoding: "base64", commitment }]);
    return value && { data: fromBase64(value.data[0]), owner: value.owner, lamports: value.lamports };
  }
  /** Several accounts at one moment, and the slot of that moment. */
  async accounts(addresses: PublicKey[]) {
    const { context, value } = await this.call<{ context: { slot: number }; value: (null | { data: [string, string] })[] }>(
      "getMultipleAccounts", [addresses.map(String), { encoding: "base64", commitment: "processed" }]);
    return { slot: context.slot, data: value.map((v) => v && fromBase64(v.data[0])) };
  }
  slot = () => this.call<number>("getSlot", [{ commitment: "processed" }]);
  async blockhash() {
    return (await this.call<{ value: { blockhash: string } }>("getLatestBlockhash", [{ commitment: "confirmed" }])).value.blockhash;
  }
  async build(ixs: TransactionInstruction[], feePayer: PublicKey) {
    const tx = new Transaction({ feePayer, recentBlockhash: await this.blockhash() });
    return tx.add(...ixs);
  }
  sendRaw(raw: Uint8Array, skipPreflight = true) {
    return this.call<string>("sendTransaction", [toBase64(raw), { encoding: "base64", skipPreflight, maxRetries: 5 }]);
  }
  /** Sign, send, and wait until the transaction lands. Throws if it failed. */
  async send(ixs: TransactionInstruction[], signers: Keypair[], opts: { skipPreflight?: boolean } = {}) {
    const tx = await this.build(ixs, signers[0].publicKey);
    tx.sign(...signers);
    const raw = tx.serialize();
    const signature = await this.sendRaw(raw, opts.skipPreflight ?? true);
    await this.confirm(signature, raw);
    return signature;
  }
  /** Wait for it to land. Devnet drops about one transaction in fifty, so the
   *  same signed bytes go out again until it does. It can only count once. */
  async confirm(signature: string, raw: Uint8Array, timeoutMs = 60_000) {
    const until = Date.now() + timeoutMs;
    let again = Date.now() + 1500;
    for (let wait = 40; Date.now() < until; wait = Math.min(wait * 1.5, 700)) {
      if (Date.now() > again) {
        again = Date.now() + 1500;
        void this.sendRaw(raw).catch(() => {});
      }
      const { value } = await this.call<{ value: (null | { err: unknown; confirmationStatus: string })[] }>(
        "getSignatureStatuses", [[signature]]);
      const status = value[0];
      if (status?.err) throw new RpcError(`transaction ${signature}`, status.err);
      if (status && status.confirmationStatus !== "processed") return status;
      await sleep(wait);
    }
    throw new Error(`transaction ${signature} did not land in ${timeoutMs / 1000} s`);
  }
}

/** Seal the books, seat every human and ask for the drawers. Anyone may take
 *  any of these steps. If somebody has already taken one, the short way is
 *  refused, so each is then tried alone and the ones already done are passed over. */
export async function setOut(tee: Rpc, id: bigint, humans: number, who: Keypair): Promise<string> {
  const seats = range(humans).map((i) => takeSeat(id, i));
  const short = humans < 4 ? [[seal(id), ...seats, deal(id)]] : [[seal(id), ...seats.slice(0, 3)], [...seats.slice(3), deal(id)]];
  let last = "";
  try {
    for (const ixs of short) last = await tee.send(ixs, [who]);
  } catch (e) {
    for (const one of [seal(id), ...seats, deal(id), tick(id, humans)]) last = await tee.send([one], [who]).catch(() => last);
    if (!(await tee.account(addressesOf(id).table, "processed"))) throw e;
  }
  return last;
}

/** Prove to the private rollup who we are. The token goes on every request. */
export async function teeRpc(me: Keypair): Promise<Rpc> {
  const pubkey = me.publicKey.toBase58();
  const { challenge } = await (await fetch(`${TEE_RPC}/auth/challenge?pubkey=${pubkey}`)).json();
  const signature = base58(nacl.sign.detached(utf8(challenge), me.secretKey));
  const res = await fetch(`${TEE_RPC}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pubkey, challenge, signature }),
  });
  const body = await res.json();
  if (!body.token) throw new Error(`The private rollup refused the login: ${JSON.stringify(body)}`);
  // The rollup does not let browsers remember that they may call it, so a JSON
  // request costs an extra trip every few seconds. Plain text does not.
  return new Rpc(`${TEE_RPC}?token=${body.token}`, "text/plain");
}
