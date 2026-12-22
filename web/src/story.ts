// Turn a finished round into the posters the replay shows, one plain sentence each.
import { NEVER } from "./chain.ts";
import type { Round } from "./chain.ts";
import type { Who } from "./puppets.ts";

const NAMES: Record<Who, { the: string; many?: boolean; they: string }> = {
  hoopoe: { the: "the hoopoe", they: "he" }, crow: { the: "the crow", they: "he" }, cockatoo: { the: "the cockatoo", they: "she" },
  cat: { the: "the cat", they: "he" }, gossips: { the: "the gossips", many: true, they: "they" }, hens: { the: "the hens", many: true, they: "they" },
};
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const nameOf = (who: Who) => NAMES[who].the;
export const many = (who: Who) => !!NAMES[who].many;
export const NUMBER = ["Nobody", "One", "Two", "Three", "Four", "Five", "Six"];
export const secs = (slots: number) => `${(slots / 100).toFixed(1)}\u00a0s`;
/** A rollup slot is 10 ms on the bank's clock. */
export const gap = (slots: number) => (slots < 100 ? `${slots * 10} ms` : `${(slots / 100).toFixed(slots < 1000 ? 2 : 1)} s`);
export const quick = (ms: number) => (ms < 1000 ? `${ms}\u00a0ms` : `${(ms / 1000).toFixed(1)}\u00a0s`);

/** The player at seat 0 is always the hoopoe; the rest change places by table. */
export function castFor(id: bigint): Who[] {
  const rest: Who[] = ["crow", "cockatoo", "cat", "gossips", "hens"];
  let n = Number(id % 1_000_003n) + 1;
  for (let i = rest.length - 1; i > 0; i--) {
    n = (n * 48271) % 2147483647;
    const j = n % (i + 1);
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return ["hoopoe", ...rest];
}

/** Someone this close to leaving did not think it was safe. */
const SOON = 600;
type Tone = "lie" | "bluff" | "true";
export function toneOf(r: Round, s: { slot: number; seat: number; run: boolean }): Tone {
  const gone = r.exit[s.seat] !== NEVER;
  const out = gone && r.exit[s.seat] <= s.slot;
  if (!s.run) return out || (gone && r.exit[s.seat] - s.slot < SOON) ? "lie" : "true";
  return !out && (gone ? r.exit[s.seat] : r.shut) - s.slot >= SOON ? "bluff" : "true";
}

export type Poster = {
  seats: number[];
  /** "The cockatoo left at 22.4 s." */
  line: string;
  /** "Said this at 24.0 s:" and the word, with the shout it came from. */
  then?: string; run?: boolean; shout?: number; tone: Tone | "plain" | "trapped";
  slot: number; hold: number;
};

export function posters(r: Round, cast: Who[], me: number): Poster[] {
  const out: Poster[] = [];
  const order = r.exit.map((slot, seat) => ({ slot, seat })).sort((a, b) => a.slot - b.slot);
  const said = (seat: number) => {
    const all = r.shouts.slice(0, r.said).map((s, shout) => ({ ...s, shout, tone: toneOf(r, s) })).filter((s) => s.seat === seat);
    return all.filter((s) => s.tone === "lie").at(-1) ?? all.filter((s) => s.tone === "bluff").at(-1) ?? all.at(-1);
  };
  const last = Math.max(-1, ...r.exit.filter((x) => x !== NEVER));
  // Two calls are worth hearing again. "It's safe!" from outside comes first, then
  // "Run!" from the one who stayed and took the most, then the smaller lies.
  const worth = (seat: number) => {
    const s = said(seat);
    if (!s || r.exit[seat] === NEVER) return 0;
    if (s.tone === "lie") return s.slot >= r.exit[seat] ? 5 : 3;
    // After fifteen seconds nobody remembers what was shouted.
    if (s.tone === "bluff") return r.exit[seat] - s.slot > 1500 ? 1 : r.exit[seat] === last ? 4 : 2;
    return s.run && s.slot >= r.exit[seat] ? 1 : 0;
  };
  const quoted = r.exit.map((_, seat) => seat).filter((seat) => worth(seat)).sort((a, b) => worth(b) - worth(a)).slice(0, 2);
  const lost = order.filter((o) => o.slot === NEVER).map((o) => o.seat);
  // Leaving burns cash too. Often the last one out burns the last of it.
  const shutBy = lost.length && last === r.shut ? r.exit.lastIndexOf(last) : -1;
  for (const { slot, seat } of order) {
    // Nobody worth quoting? Then only you, and whoever left last.
    if (slot === NEVER || (seat !== me && seat !== shutBy && (quoted.length ? !quoted.includes(seat) : slot !== last))) continue;
    const you = seat === me;
    const s = quoted.includes(seat) ? said(seat) : undefined;
    const p: Poster = { seats: [seat], line: `${you ? "You" : cap(nameOf(cast[seat]))} left${slot === last && r.exits > 1 ? " last," : ""} at ${secs(slot)}.`, tone: "plain", slot, hold: 1150 };
    if (s && s.tone === "lie") {
      Object.assign(p, { run: s.run, shout: s.shout, tone: "lie", hold: 3100, then: s.slot >= slot ? `${you ? "You said" : "Said"} this at ${secs(s.slot)}:` : `${you ? "You said" : "Said"} this ${gap(slot - s.slot)} before:` });
    } else if (s && s.tone === "bluff") {
      Object.assign(p, { run: true, shout: s.shout, tone: "lie", hold: 3100, then: `${you ? "You said" : "Said"} this ${gap(slot - s.slot)} before:` });
    } else if (s && s.run && s.slot >= slot) {
      Object.assign(p, { run: true, shout: s.shout, tone: "true", hold: 2100, then: "Then, from outside:" });
    }
    if (seat === shutBy) {
      p.line += ` That shut the doors on ${lost.length > 1 ? "the rest" : lost[0] === me ? "you" : nameOf(cast[lost[0]])}.`;
      p.hold += 1100;
    }
    out.push(p);
  }
  if (lost.length) {
    const names = lost.map((s) => (s === me ? "you" : nameOf(cast[s])));
    if (me >= 0) names.sort((a, b) => Number(b === "you") - Number(a === "you"));
    const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
    const p: Poster = { seats: lost, line: `${cap(list)} never left.`, tone: "trapped", slot: r.shut, hold: 2300 };
    const all = lost.map(said);
    const s = all.find((x) => x && !x.run) ?? all.find((x) => x);
    if (s) Object.assign(p, { run: s.run, shout: s.shout, hold: 3000, then: `${s.seat === me ? "You" : cap(nameOf(cast[s.seat]))} had said, at ${secs(s.slot)}:` });
    // Told once already, a moment ago, unless there is something to quote.
    if (s || lost.length > 1 || (lost[0] !== me && shutBy < 0)) out.push(p);
  }
  return out;
}

/** The best lie of the round, in two short lines for the card: yours first. */
export function boast(r: Round, cast: Who[], me: number): [string, string] | null {
  const all = r.shouts.slice(0, r.said).map((s) => ({ ...s, tone: toneOf(r, s), left: r.exit[s.seat] })).filter((s) => s.tone !== "true" && s.left !== NEVER && s.left - s.slot < 1500);
  const worth = (s: (typeof all)[number]) => (s.tone === "lie" ? (s.slot >= s.left ? 4 : 2) : 0) + (s.seat === me ? 1 : 0);
  const s = all.sort((a, b) => worth(b) - worth(a) || b.slot - a.slot)[0];
  if (!s) return null;
  const mine = s.seat === me;
  const [who, they] = mine ? ["I", "I"] : [cap(nameOf(cast[s.seat])), cap(NAMES[cast[s.seat]].they)];
  if (s.tone === "bluff") return [`${who} shouted “Run!”`, `and stayed for another ${gap(s.left - s.slot)}.`];
  return [`${who} said it was safe.`, s.slot >= s.left ? `${they} had already left.` : `${they} left ${gap(s.left - s.slot)} later.`];
}

export type Verdict = { kind: "out" | "early" | "ruined" | "void" | "watch"; small: string; big: string; after: string };
/** The headline for one seat: yours, or whoever's round this link shows. */
export function verdict(r: Round, isVoid: boolean, seat: number, paid: number, late: number | null, other: Who | null): Verdict {
  if (isVoid) return { kind: "void", small: "The bank", big: "never opened.", after: "Everyone gets their $100 back." };
  if (r.exits === 0) return { kind: "void", small: "Nobody", big: "got out.", after: "So everyone gets their $100 back." };
  if (seat < 0) return { kind: "watch", small: "The doors shut at", big: `${secs(r.shut)}.`, after: `${NUMBER[r.exits]} got out.` };
  const [who, were] = other ? [cap(nameOf(other)), many(other) ? "were" : "was"] : ["You", "were"];
  const exit = r.exit[seat];
  if (exit === NEVER) {
    if (late !== null && late >= 0) return { kind: "ruined", small: "You were", big: gap(Math.max(1, Math.round(late))), after: "too late." };
    if (late !== null) return { kind: "ruined", small: "You pressed", big: gap(Math.max(1, Math.round(-late))), after: "before the doors. It did not get there in time." };
    return { kind: "ruined", small: `${who} ${were}`, big: "still inside.", after: `${NUMBER[r.exits]} got out. They have ${other ? "that" : "your"} $100.` };
  }
  const margin = r.shut - exit;
  if (margin > 0) return paid < 100 ? { kind: "early", small: `${who} left`, big: gap(margin), after: "too early." } : { kind: "out", small: `${who} got out`, big: gap(margin), after: "before the doors." };
  if (r.exits === 6) return { kind: "out", small: "Everyone got out.", big: `${who} ${were} last.`, after: "That pays the most." };
  return { kind: "out", small: `${who} took`, big: "the last of it.", after: `The doors shut behind ${other ? NAMES[other].they === "they" ? "them" : NAMES[other].they === "she" ? "her" : "him" : "you"}.` };
}
