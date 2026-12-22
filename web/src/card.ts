// The picture people post. Same paper, same ink, same engravings as the game.
import { NEVER } from "./chain.ts";
import type { Round } from "./chain.ts";
import { PAPERS, FIGURES, load, paint, puppet } from "./puppets.ts";
import type { Paper, Puppet, Sheet, Who } from "./puppets.ts";
import { boast, gap, secs } from "./story.ts";

const [W, H] = [1080, 1350];
export const font = (size: number, weight = 900) => `${weight} ${size}px "Besley Variable"`;

/** Lines of text as large as the width allows, stacked from the top. */
export function stack(c: CanvasRenderingContext2D, lines: { text: string; size?: number; weight?: number }[], x: number, y: number, width: number, cap = 460) {
  c.textBaseline = "alphabetic";
  for (const l of lines) {
    let size = l.size ?? 0;
    if (!size) {
      c.font = font(100, l.weight);
      size = Math.min(cap, (width / c.measureText(l.text).width) * 100);
    }
    c.font = font(size, l.weight);
    y += size * 0.8;
    c.fillText(l.text, x, y);
    y += size * (l.size && l.size < 120 ? 0.4 : 0.03);
  }
  return y;
}

export async function drawCard({ round, cast, me, pay }: { round: Round; cast: Who[]; me: number; pay: number }): Promise<Blob> {
  const seat = me >= 0 ? me : 0;
  const lost = round.exit[seat] === NEVER;
  const who = cast[seat];
  const paper: Paper = lost ? "shut" : pay > 150 ? "panic" : pay < 100 ? "worried" : "calm";
  const sheets: Sheet[] = who === "hens" ? ["hen2", "hen1"] : [who];
  await Promise.all([...sheets.map(load), document.fonts.load(font(100)), document.fonts.load(font(40, 600))]);
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const c = canvas.getContext("2d")!;
  const margin = round.shut - round.exit[seat];
  const lie = boast(round, cast, me);
  const small = [lost ? `The doors shut at ${secs(round.shut)}.` : pay < 100 ? "left of my $100. Out too early." : margin > 0 ? `Out ${gap(margin)} before the doors.` : "Took the last of it."];
  if (lie) small.push(...lie);
  if (lie && lost) small.shift(); // the lie says it better
  const figures: Puppet[] = sheets.map((s, i) => {
    const p = puppet(who, s);
    const [w, h] = FIGURES[s].size;
    // As wide as the sheet will take, hung from just under the words.
    const height = Math.min(who === "hens" ? 1180 : 1700, (W * { hoopoe: 1.08, crow: 0.95, cockatoo: 0.98, cat: 1.06, gossips: 1.1, hens: 1 }[who] * h) / w);
    return Object.assign(p, { x: W * { hoopoe: 0.56, crow: 0.52, cockatoo: 0.5, cat: 0.47, gossips: 0.54, hens: i ? 0.26 : 0.72 }[who], y: (lost ? 300 : 410) + (small.length - 1) * 76 + height, h: height, z: i });
  });
  if (lost) figures.forEach((p) => { p.lean = 6; });
  paint(c, W, H, 1, paper, figures);
  c.fillStyle = PAPERS[paper].ink;
  const y = stack(c, lost ? [{ text: "Still inside.", weight: 900 }] : [{ text: `$${Math.round(pay)}` }], 48, 24, W - 96, 330);
  stack(c, small.map((text) => ({ text, size: 58, weight: 700 })), 52, y + 36, W);
  c.fillRect(0, H - 150, W, 150);
  c.fillStyle = PAPERS[paper].paper;
  c.font = font(84);
  c.fillText("Bank Run", 48, H - 48);
  // The address takes what room the name leaves, however long it is.
  const room = W - 96 - c.measureText("Bank Run").width - 48;
  c.font = font(38, 600);
  c.font = font(Math.min(38, (38 * room) / c.measureText(location.host).width), 600);
  c.textAlign = "right";
  c.fillText(location.host, W - 48, H - 54);
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("The card did not print."))), "image/png"));
}
