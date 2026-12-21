// Turn a finished round into the lines the reveal reads out.
import { NEVER } from "./chain.ts";
import type { Round } from "./chain.ts";
import type { Person } from "./cast.ts";

export type Tone = "left" | "lie" | "bluff" | "true" | "shut";
export type Beat = { slot: number; seat: number; tone: Tone; text: string; hold: number; shout?: number };

/** Someone this close to leaving did not think it was safe. */
const SOON = 600;
export const secs = (slots: number) => `${(slots / 100).toFixed(1)} s`;
/** A rollup slot is 10 ms on the bank's clock. */
export const gap = (slots: number) => (slots < 100 ? `${slots * 10} ms` : `${(slots / 100).toFixed(slots < 1000 ? 2 : 1)} s`);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function toneOf(r: Round, s: { slot: number; seat: number; run: boolean }): "lie" | "bluff" | "true" {
  const end = r.exit[s.seat] === NEVER ? r.shut : r.exit[s.seat];
  const out = r.exit[s.seat] <= s.slot;
  if (!s.run) return out || (r.exit[s.seat] !== NEVER && end - s.slot < SOON) ? "lie" : "true";
  return !out && end - s.slot >= SOON ? "bluff" : "true";
}

export function story(r: Round, cast: Person[], me: number): Beat[] {
  const beats: Beat[] = [];
  const who = (i: number) => (i === me ? "You" : cast[i].first);
  const was = (i: number) => (i === me ? "You had" : `${cap(cast[i].they)} had`);
  const they = (i: number) => (i === me ? "You" : cap(cast[i].they));
  r.exit.forEach((slot, seat) => {
    if (slot !== NEVER) beats.push({ slot, seat, tone: "left", text: `${who(seat)} left at ${secs(slot)}.`, hold: 550 });
  });
  r.shouts.slice(0, r.said).forEach((s, shout) => {
    const [exit, tone] = [r.exit[s.seat], toneOf(r, s)];
    const [out, ruined] = [exit <= s.slot, exit === NEVER];
    const told = s.seat === me ? "told them" : me >= 0 ? "told you" : "told everyone";
    const at = `At ${secs(s.slot)} ${s.seat === me ? "you" : who(s.seat)}`;
    let text;
    if (!s.run) {
      if (out) text = `${at} ${told} it was SAFE. ${was(s.seat)} been outside for ${secs(s.slot - exit)}.`;
      else if (ruined) text = `${at} ${told} it was SAFE. ${they(s.seat)} never got out.`;
      else if (tone === "lie") text = `${at} ${told} it was SAFE. ${they(s.seat)} left ${secs(exit - s.slot)} later.`;
      else text = `${at} ${told} it was SAFE. True enough.`;
    } else if (out) text = `${at} ${told} to RUN. ${was(s.seat)} already gone.`;
    else if (tone === "bluff") text = ruined ? `${at} ${told} to RUN. ${they(s.seat)} never moved.` : `${at} ${told} to RUN. ${they(s.seat)} stayed another ${secs(exit - s.slot)}.`;
    else text = `${at} ${told} to RUN. ${they(s.seat)} meant it.`;
    beats.push({ slot: s.slot, seat: s.seat, tone, text, shout, hold: { lie: 1700, bluff: 1300, true: 800 }[tone] });
  });
  if (r.shut !== NEVER) beats.push({ slot: r.shut, seat: -1, tone: "shut", text: `At ${secs(r.shut)} the doors shut.`, hold: 900 });
  beats.sort((a, b) => a.slot - b.slot || a.seat - b.seat);
  // Long rounds talk a lot: keep the whole replay near twelve seconds.
  const total = beats.reduce((n, b) => n + b.hold, 0);
  const squeeze = Math.max(0.6, Math.min(1, 9500 / total));
  return beats.map((b) => ({ ...b, hold: b.hold * squeeze }));
}

export type Verdict = { kind: "out" | "ruined" | "void" | "watch"; small: string; big: string; after: string };
/** The headline for this player. */
export function verdict(r: Round, isVoid: boolean, me: number, late: number | null): Verdict {
  if (isVoid) return { kind: "void", small: "The bank", big: "never opened", after: "Every stake was returned." };
  if (r.exits === 0) return { kind: "void", small: "Nobody", big: "got out", after: "So every stake was returned." };
  if (me < 0) return { kind: "watch", small: "The doors shut at", big: secs(r.shut), after: `${r.exits} of 6 got out.` };
  const exit = r.exit[me];
  if (exit === NEVER) {
    if (late !== null && late >= 0) return { kind: "ruined", small: "You were", big: gap(Math.max(1, Math.round(late))), after: "too late. The doors were already shut." };
    return { kind: "ruined", small: "The doors shut", big: "on you", after: `at ${secs(r.shut)}. ${r.exits} got out.` };
  }
  const margin = r.shut - exit;
  if (margin > 0) return { kind: "out", small: "You got out", big: gap(margin), after: "before the doors shut." };
  if (r.exits === 6) return { kind: "out", small: "You were", big: "last out", after: "Everybody made it. You held on longest." };
  return { kind: "out", small: "You took the", big: "last of the cash", after: "The doors shut behind you." };
}
