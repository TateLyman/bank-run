// Who stands where. Positions are fractions of the width; heights are in units
// of the room, the space between the words above and the ink block below.
import { FIGURES } from "./puppets.ts";
import type { Sheet, Who } from "./puppets.ts";
import { stage } from "./stage.ts";

type Spot = { x: number; h: number; sink: number; flip?: boolean; z: number };
export type Plan = Partial<Record<Sheet, Spot>>;
/** On a wide screen the words keep the left and the figures take the rest. */
export const isWide = () => stage.w > stage.h * 1.1;
const place = (plan: Plan): Plan => (isWide() ? Object.fromEntries(Object.entries(plan).map(([k, s]) => [k, { ...s, x: 0.43 + s.x * 0.57 }])) : plan);

/** The space the figures may use, read from the page itself. */
export function room() {
  const box = (s: string) => document.querySelector(s)?.getBoundingClientRect();
  const [above, below] = [box("[data-above]"), box("[data-below]")];
  const floor = below ? below.top : stage.h;
  if (isWide()) return { top: (box("[data-ceiling]")?.bottom ?? 0) + stage.h * 0.03, floor };
  return { top: Math.min(above ? above.bottom : 0, floor - 120), floor };
}

/** The whole queue, with the player's own figure in front. */
export const queue = (me: Who = "hoopoe") => (): Plan => {
  const all: Plan = {
    hen2: { x: 0.14, h: 1.04, sink: 0.1, z: 1 },
    hen1: { x: 0.35, h: 1.12, sink: 0.09, z: 1 },
    gossips: { x: 0.62, h: 1.05, sink: 0.09, z: 4 },
    crow: { x: isWide() ? 0.1 : 0.04, h: 1.3, sink: 0.4, z: 5 },
    cockatoo: { x: 0.68, h: 1.2, sink: 0.46, z: 6 },
    cat: { x: 0.9, h: 0.92, sink: 0.42, z: 7, flip: true },
    hoopoe: { x: 0.35, h: 1.42, sink: 0.5, z: 8 },
  };
  // A tablet held upright has less height for them than width.
  if (!isWide() && stage.w >= 600) for (const s of Object.values(all)) s.h *= 1.2;
  if (me !== "hoopoe") {
    const mine = me === "hens" ? "hen1" : me;
    [all.hoopoe!.x, all[mine]!.x] = [all[mine]!.x, 0.4];
    [all.hoopoe!.z, all[mine]!.z] = [all[mine]!.z, 9];
  }
  return place(all);
};

/** One figure, as large as the room allows. */
export const solo = (who: Who, side: -1 | 1 = 1) => (): Plan => {
  if (isWide()) side = 1;
  const at = (x: number) => 0.5 + side * x;
  const plans: Record<Who, Plan> = {
    hoopoe: { hoopoe: { x: at(0.12), h: 1.86, sink: 0.47, z: 1, flip: side < 0 } },
    crow: { crow: { x: at(-0.02), h: 1.36, sink: 0.29, z: 1, flip: side > 0 } },
    cockatoo: { cockatoo: { x: at(0.02), h: 1.12, sink: 0.16, z: 1, flip: side < 0 } },
    cat: { cat: { x: at(0.13), h: 1.06, sink: 0.2, z: 1, flip: side > 0 } },
    gossips: { gossips: { x: at(-0.06), h: 0.94, sink: 0.14, z: 1, flip: side > 0 } },
    hens: { hen1: { x: at(-0.04), h: 1.12, sink: 0.13, z: 2 }, hen2: { x: at(0.33), h: 1.06, sink: 0.13, z: 1 } },
  };
  // Never so tall that the face runs off the side.
  const r = room();
  for (const [s, at] of Object.entries(plans[who]) as [Sheet, Spot][]) {
    const [w, h] = FIGURES[s].size;
    at.h = Math.min(at.h, (1.36 * stage.w * (isWide() ? 0.57 : 1) * h) / w / (r.floor - r.top));
  }
  return place(plans[who]);
};

/** Those who never got out, crushed together at the bottom of the dark. */
export const trapped = (who: Who[]) => (): Plan => clear(who.length === 1 ? solo(who[0])() : heap(who));
/** On a wide screen, step aside until nobody's hat is behind the words. */
function clear(plan: Plan): Plan {
  if (!isWide()) return plan;
  const { top, floor } = room();
  const wide = (s: Sheet) => ((plan[s]!.h * (floor - top) * FIGURES[s].size[0]) / FIGURES[s].size[1] / stage.w) * 0.5;
  const all = Object.keys(plan) as Sheet[];
  const [left, right] = [Math.min(...all.map((s) => plan[s]!.x - wide(s))), Math.max(...all.map((s) => plan[s]!.x + wide(s)))];
  const k = Math.min(1, 0.56 / (right - left));
  return Object.fromEntries(all.map((s) => [s, { ...plan[s]!, h: plan[s]!.h * k, x: Math.max(0.49, left) + (plan[s]!.x - left) * k }]));
}
const heap = (who: Who[]): Plan => {
  const { top, floor } = room();
  const tall = Math.min(floor - top, stage.w * (isWide() ? 0.57 : 1) * (who.length > 3 ? 0.98 : 1.25));
  const out: Plan = {};
  const size: Record<Who, number> = { hoopoe: 1.05, crow: 1, cockatoo: 0.95, cat: 0.86, gossips: 0.74, hens: 0.86 };
  who.forEach((w, i) => {
    const x = 0.17 + (0.66 * i) / (who.length - 1);
    const back = i % 2 ? 0.02 : 0.16;
    for (const s of w === "hens" ? (["hen1", "hen2"] as const) : [w as Sheet]) out[s] = { x: x + (s === "hen2" ? 0.17 : 0), h: (size[w] * tall) / (floor - top), sink: back, z: i % 2 ? 1 : 3, flip: FIGURES[s].faces > 0 === x > 0.5 };
  });
  return place(out);
};
