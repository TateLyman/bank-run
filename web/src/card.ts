// The share card: one round, drawn on a canvas.
import { svg } from "./cast.ts";
import type { Mood, Person } from "./cast.ts";
import { NEVER, SEATS } from "./chain.ts";
import type { Round } from "./chain.ts";
import { story, toneOf } from "./story.ts";
import type { Verdict } from "./story.ts";

const [W, H] = [1200, 675];
const C = { ink: "#231a10", paper: "#f3e9d2", light: "#fbf5e6", green: "#1f5a43", deep: "#12372a", brass: "#e6c46a", red: "#8e2a1e" };

const picture = (who: Person, mood: Mood) =>
  new Promise<HTMLImageElement>((done, fail) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = fail;
    img.src = `data:image/svg+xml,${encodeURIComponent(svg(who, mood).replace("<svg ", '<svg width="300" height="366" '))}`;
  });

export async function drawCard({ round, cast, me, pay, verdict: v }: { round: Round; cast: Person[]; me: number; pay: number; verdict: Verdict }): Promise<Blob> {
  await Promise.all(["Ultra", "Old Standard TT", "Courier Prime"].map((f) => document.fonts.load(`40px "${f}"`)));
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const c = canvas.getContext("2d")!;
  const text = (s: string, x: number, y: number, font: string, fill = C.ink, align: CanvasTextAlign = "left", max?: number) => {
    c.font = font;
    c.fillStyle = fill;
    c.textAlign = align;
    c.fillText(s, x, y, max);
  };
  c.fillStyle = C.paper;
  c.fillRect(0, 0, W, H);
  c.strokeStyle = C.ink;
  c.lineWidth = 6;
  c.strokeRect(18, 18, W - 36, H - 36);
  c.lineWidth = 1.5;
  c.strokeRect(28, 28, W - 56, H - 56);
  c.fillStyle = C.deep;
  c.fillRect(28, 28, W - 56, 58);
  text("THE PERFECTLY SAFE SAVINGS BANK", 52, 67, '26px "Ultra"', C.brass);
  text("BANK RUN", W - 52, 67, '26px "Ultra"', C.light, "right");

  // Headline on the left.
  text(v.small, 56, 156, 'italic 38px "Old Standard TT"');
  let size = 112;
  do c.font = `${size}px "Ultra"`; while (c.measureText(v.big).width > 520 && (size -= 4));
  text(v.big, 52, 156 + size * 0.95, c.font, v.kind === "ruined" ? C.red : C.green);
  const after = 156 + size * 0.95 + 54;
  text(v.after, 56, after, 'italic 34px "Old Standard TT"', C.ink, "left", 520);
  if (me >= 0) text(`$100.00 in, $${pay.toFixed(2)} out`, 56, after + 56, 'bold 34px "Courier Prime"');

  // The best line of the round, with the face that said it.
  const beats = story(round, cast, me);
  const best = beats.filter((b) => b.tone === "lie" && b.seat !== me).at(-1) ?? beats.filter((b) => b.tone === "lie").at(-1) ?? beats.filter((b) => b.tone === "bluff").at(-1);
  if (best) {
    c.drawImage(await picture(cast[best.seat], "shout"), 48, 452, 148, 181);
    const words = best.text.split(" ");
    const lines = [""];
    c.font = '28px "Old Standard TT"';
    for (const w of words) {
      if (c.measureText(`${lines.at(-1)} ${w}`).width > 340) lines.push(w);
      else lines[lines.length - 1] += `${lines.at(-1) ? " " : ""}${w}`;
    }
    lines.slice(0, 4).forEach((l, i) => text(l, 214, 500 + i * 34, '28px "Old Standard TT"'));
  }

  // The timeline on the right.
  const [x0, x1, y0, row] = [700, 1040, 124, 82];
  const x = (slot: number) => x0 + (slot / round.shut) * (x1 - x0);
  const faces = await Promise.all(cast.map((p, i) => picture(p, round.exit[i] === NEVER ? "ruined" : "smug")));
  for (let i = 0; i < SEATS; i++) {
    const y = y0 + i * row + 40;
    const out = round.exit[i] !== NEVER;
    c.drawImage(faces[i], x0 - 78, y - 44, 60, 73);
    c.lineCap = "round";
    c.lineWidth = 11;
    c.strokeStyle = out ? C.green : C.red;
    c.beginPath();
    c.moveTo(x0, y);
    c.lineTo(x(Math.min(round.exit[i], round.shut)), y);
    c.stroke();
    if (out) {
      c.fillStyle = C.brass;
      c.strokeStyle = C.ink;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(x(round.exit[i]), y, 10, 0, 7);
      c.fill();
      c.stroke();
    }
    text(out ? `${(round.exit[i] / 100).toFixed(1)} s` : "RUINED", 1150, y + 9, 'bold 27px "Courier Prime"', out ? C.ink : C.red, "right");
    text(i === me ? "You" : cast[i].first, x0, y + 32, 'italic 21px "Old Standard TT"');
  }
  for (const s of round.shouts.slice(0, round.said)) {
    const [bx, by] = [Math.min(Math.max(x(s.slot), x0 + 30), x1 - 30), y0 + s.seat * row + 10];
    const lie = toneOf(round, s) === "lie";
    c.fillStyle = s.run ? C.red : C.deep;
    c.fillRect(bx - 31, by - 14, 62, 25);
    text(s.run ? "RUN" : "SAFE", bx, by + 6, '17px "Ultra"', C.light, "center");
    if (lie) {
      c.save();
      c.translate(bx + 26, by - 10);
      c.rotate(-0.2);
      c.fillStyle = C.light;
      c.strokeStyle = C.red;
      c.lineWidth = 3;
      c.fillRect(-22, -12, 44, 23);
      c.strokeRect(-22, -12, 44, 23);
      text("LIE", 0, 6, '17px "Ultra"', C.red, "center");
      c.restore();
    }
  }
  c.strokeStyle = C.ink;
  c.lineWidth = 7;
  c.beginPath();
  c.moveTo(x1 + 10, y0);
  c.lineTo(x1 + 10, y0 + SEATS * row - 10);
  c.stroke();
  text(`Doors shut at ${(round.shut / 100).toFixed(1)} s`, x1 + 10, y0 + SEATS * row + 14, 'italic 20px "Old Standard TT"', C.ink, "center");
  text("Solana devnet, play money", 56, H - 42, '17px "Courier Prime"');
  text(location.host, 560, H - 42, 'bold 19px "Courier Prime"', C.ink, "right");
  return new Promise((done) => canvas.toBlob((b) => done(b!), "image/png"));
}
