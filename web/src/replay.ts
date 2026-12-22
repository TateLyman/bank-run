// Recompute a round in the browser with the same Rust the program runs.
import { ACCOUNT } from "./discriminators.ts";
import { NEVER, SEATS, readRound } from "./chain.ts";
import type { Books, Round } from "./chain.ts";

type Exports = {
  memory: WebAssembly.Memory;
  buffer(): number;
  replay(humans: number, slotsPerS: number, actions: number, askedSlot: bigint): number;
};
let loading: Promise<Exports> | null = null;
export const loadBank = (source: () => Promise<BufferSource> = async () => (await fetch("/bank.wasm")).arrayBuffer()) =>
  (loading ??= source().then(async (bytes) => (await WebAssembly.instantiate(bytes, {})).instance.exports as Exports));

/** What a human did: 0 SAFE, 1 RUN, 2 WITHDRAW. */
type Action = { slot: number; seat: number; kind: number };

export function humanActions(r: Round, humans: number): Action[] {
  const said = r.shouts.slice(0, r.said).filter((s) => s.seat < humans).map((s) => ({ slot: s.slot, seat: s.seat, kind: s.run ? 1 : 0 }));
  const left = r.exit.slice(0, humans).flatMap((slot, seat) => (slot === NEVER ? [] : [{ slot, seat, kind: 2 }]));
  return [...said, ...left].sort((a, b) => a.slot - b.slot);
}

export function replay(bank: Exports, vrf: Uint8Array, humans: number, slotsPerS: number, askedSlot: bigint, actions: Action[]): Uint8Array {
  const at = bank.buffer();
  const memory = new Uint8Array(bank.memory.buffer);
  const view = new DataView(bank.memory.buffer);
  memory.set(vrf, at);
  actions.forEach((a, i) => {
    const o = at + 32 + i * 6;
    view.setUint32(o, a.slot, true);
    view.setUint8(o + 4, a.seat);
    view.setUint8(o + 5, a.kind);
  });
  const length = bank.replay(humans, slotsPerS, actions.length, askedSlot);
  return new Uint8Array(bank.memory.buffer).slice(at, at + length);
}

/** Stakes split by the fourth power of exit time. The program does the same. */
export function payouts(r: Round, pot: bigint): bigint[] {
  const n = BigInt(SEATS);
  if (r.exits === 0) return r.exit.map((_, i) => pot / n + (i === 0 ? pot % n : 0n));
  const weight = r.exit.map((t) => (t === NEVER ? 0n : BigInt(Math.max(t, 1)) ** 4n));
  const total = weight.reduce((a, b) => a + b, 0n);
  const out = weight.map((w) => (pot * w) / total);
  let last = 0;
  weight.forEach((w, i) => (last = w > weight[last] ? i : last));
  out[last] += pot - out.reduce((a, b) => a + b, 0n);
  return out;
}

/** Does the oracle's number plus the humans' actions give exactly this round? */
export async function verify(b: Books, raw: Uint8Array): Promise<boolean> {
  const bank = await loadBank();
  const mine = replay(bank, b.vrf, b.humans, b.round.slotsPerS, b.askedSlot, humanActions(b.round, b.humans));
  const theirs = raw.slice(ROUND_AT, ROUND_AT + mine.length);
  return mine.length > 300 && mine.every((x, i) => x === theirs[i]);
}
/** Where the round starts inside a serialized `Books`. */
const ROUND_AT = ACCOUNT.Books.length + 8 + 4 + 8 + 24 + 64 + 64 * SEATS + 32;

/** What this seat would have been paid for leaving at each half second. */
export async function hindsight(b: { vrf: Uint8Array; humans: number; askedSlot: bigint; round: Round }, seat: number, pot: bigint) {
  const bank = await loadBank();
  const others = humanActions(b.round, b.humans).filter((a) => a.seat !== seat || a.kind !== 2);
  const sps = b.round.slotsPerS;
  const at = (slot: number) => {
    const actions = [...others, { slot, seat, kind: 2 }].sort((x, y) => x.slot - y.slot);
    const r = readRound(replay(bank, b.vrf, b.humans, sps, b.askedSlot, actions));
    return { slot, paid: Number(payouts(r, pot)[seat]) / 100, out: r.exit[seat] !== NEVER, shut: r.shut };
  };
  const points = [];
  for (let slot = sps / 2; slot <= 120 * sps; slot += sps / 2) {
    const p = at(slot);
    points.push(p);
    if (!p.out) break;
  }
  return points;
}
