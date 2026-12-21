// Development only: still pictures made from the game's own cut-outs.
import { font, stack } from "./card.ts";
import { PAPERS, load, paint, puppet } from "./puppets.ts";
import type { Paper, Puppet, Sheet, Who } from "./puppets.ts";

type Spot = { x: number; y: number; h: number; flip?: boolean; z?: number };
async function print(w: number, h: number, paper: Paper, cast: Partial<Record<Sheet, Spot>>, words?: (c: CanvasRenderingContext2D, ink: string, paper: string) => void, type = "image/png", quality?: number) {
  await Promise.all([...Object.keys(cast).map(load), document.fonts.load(font(100)), document.fonts.load(font(40, 600))]);
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const c = canvas.getContext("2d")!;
  const people = Object.entries(cast).map(([s, at]): Puppet => Object.assign(puppet((s.startsWith("hen") ? "hens" : s) as Who, s as Sheet), { z: 0, ...at }));
  paint(c, w, h, 1, paper, people);
  c.fillStyle = PAPERS[paper].ink;
  words?.(c, PAPERS[paper].ink, PAPERS[paper].paper);
  return canvas.toDataURL(type, quality).split(",")[1];
}
/** The queue, across a wide sheet. `u` is the height of the room. */
const crowd = (x0: number, w: number, floor: number, u: number): Partial<Record<Sheet, Spot>> => ({
  hen1: { x: x0 + w * 0.8, y: floor + u * 0.13, h: u * 1.02, z: 1 }, hen2: { x: x0 + w * 0.97, y: floor + u * 0.16, h: u * 0.95, z: 2 },
  gossips: { x: x0 + w * 0.42, y: floor, h: u * 0.9, z: 2 }, crow: { x: x0 + w * 0.09, y: floor + u * 0.5, h: u * 1.36, z: 3 },
  cockatoo: { x: x0 + w * 0.66, y: floor + u * 0.5, h: u * 1.2, z: 5 }, cat: { x: x0 + w * 0.89, y: floor + u * 0.38, h: u * 0.92, z: 6, flip: true },
  hoopoe: { x: x0 + w * 0.36, y: floor + u * 0.68, h: u * 1.4, z: 8 },
});
export async function pictures(): Promise<Record<string, string>> {
  const line = (c: CanvasRenderingContext2D, w: number, h: number, tall: number, big: string, small: string, ink: string, paper: string) => {
    c.fillStyle = ink;
    c.fillRect(0, h - tall, w, tall);
    c.fillStyle = paper;
    c.font = font(tall * 0.62);
    c.fillText(big, 48, h - tall * 0.27);
    const x = 48 + c.measureText(big).width + 40;
    c.font = font(tall * 0.27, 600);
    c.fillText(small, x, h - tall * 0.29);
  };
  return {
    "icon.png": await print(192, 192, "panic", { hoopoe: { x: 106, y: 452, h: 440 } }),
    "og.png": await print(1200, 630, "worried", { hoopoe: { x: 930, y: 1100, h: 1090 } }, (c, ink, paper) => {
      stack(c, [{ text: "Bank", size: 222 }, { text: "Run", size: 222 }], 36, 30, 700);
      line(c, 1200, 630, 116, "Get out last.", "But get out.", ink, paper);
    }),
    "docs/header.png": await print(1600, 800, "calm", crowd(730, 870, 670, 640), (c, ink, paper) => {
      const y = stack(c, [{ text: "Bank", size: 256 }, { text: "Run", size: 256 }], 40, 36, 700);
      ["The last one out takes the most.", "Anyone still inside gets nothing."].forEach((t, i) => { c.font = font(38, 600); c.fillText(t, 48, y + 70 + i * 50); });
      line(c, 1600, 800, 130, "Put in $100", "Play money on Solana devnet.", ink, paper);
    }),
  };
}

/** Every body with its moving parts taken off, to look for scraps left behind. */
export async function bodies() {
  const names: Sheet[] = ["hoopoe", "crow", "cockatoo", "cat", "gossips", "hen1", "hen2"];
  await Promise.all(names.map(load));
  const canvas = Object.assign(document.createElement("canvas"), { width: 2100, height: 1200 });
  const c = canvas.getContext("2d")!;
  const row = (turned: boolean, y: number) => names.map((s, i) => {
    const p = Object.assign(puppet((s.startsWith("hen") ? "hens" : s) as Who, s), { x: 150 + i * 300, y, h: s.startsWith("hen") ? 520 : s === "gossips" ? 250 : s === "cat" ? 300 : s === "cockatoo" ? 390 : 560 });
    for (const [name, pose] of Object.entries(p.pose)) { if (turned) pose.r = name.startsWith("jaw") ? 12 : 8; else pose.on = false; }
    return p;
  });
  paint(c, 2100, 1200, 1, "shut", [...row(false, 590), ...row(true, 1190)]);
  return canvas.toDataURL("image/png").split(",")[1];
}
