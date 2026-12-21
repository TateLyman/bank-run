// The depositors, drawn for this game. Plain SVG strings, so the page and the
// share card can both use them.
export type Mood = "calm" | "uneasy" | "panic" | "smug" | "ruined" | "shout";
export type Person = { name: string; first: string; they: string; art: (m: Mood) => string };

const INK = "#231a10";
const line = `stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"`;
const p = (d: string, fill = "none", extra = "") => `<path d="${d}" fill="${fill}" ${line} ${extra}/>`;
const dot = (x: number, y: number, r: number, fill = INK) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const hatch = (d: string) => `<path d="${d}" stroke="${INK}" stroke-width="1.1" fill="none" opacity=".55"/>`;

type Face = { x?: number; y?: number; gap?: number; brow?: string; lashes?: boolean; mouthY?: number; lips?: string };

/** Eyes, brows and mouth carry the mood; everything else stays the same. */
function face(m: Mood, { x = 50, y = 56, gap = 9, brow = INK, lashes = false, mouthY = 74, lips = "#8e2a1e" }: Face = {}): string {
  const [l, r] = [x - gap, x + gap];
  const both = (f: (cx: number, side: number) => string) => f(l, -1) + f(r, 1);
  const lash = lashes ? both((c, s) => `<path d="M${c + s * 4} ${y - 2} l${s * 3.4} -2.4" ${line} stroke-width="1.6"/>`) : "";
  const brows = (lift: number, tilt: number) =>
    both((c, s) => `<path d="M${c - 5} ${y - 8 - lift + (s > 0 ? -tilt : tilt)} q5 -2.6 10 ${s > 0 ? 2 * tilt : -2 * tilt}" fill="none" stroke="${brow}" stroke-width="2.6" stroke-linecap="round"/>`);
  const sweat = `<path d="M${x + gap + 13} ${y - 10} q4 6 0 8.5 q-4 -2.5 0 -8.5z" fill="#cfe0df" ${line} stroke-width="1.3"/>`;
  const big = (pupil: number) => both((c) => `<circle cx="${c}" cy="${y}" r="5.4" fill="#fffaf0" ${line} stroke-width="1.8"/>${dot(c, y + 0.6, pupil)}`);
  switch (m) {
    case "calm":
      return brows(0, 0) + both((c) => dot(c, y, 2.7)) + lash + p(`M${x - 7} ${mouthY} q7 3 14 0`);
    case "uneasy":
      return brows(2, 2.4) + both((c) => dot(c, y, 3)) + lash + sweat + p(`M${x - 8} ${mouthY + 1} q4 -4 8 0 t8 -1`);
    case "panic":
      return brows(5, 3) + big(1.7) + lash + sweat + `<ellipse cx="${x}" cy="${mouthY + 2}" rx="6" ry="7" fill="${INK}"/><path d="M${x - 4} ${mouthY + 6} q4 -4 8 0z" fill="${lips}"/>`;
    case "shout":
      return brows(3, -2) + both((c) => dot(c, y, 3)) + lash + `<path d="M${x - 11} ${mouthY - 3} q11 -5 22 0 q-2 14 -11 14 t-11 -14z" fill="${INK}"/><path d="M${x - 7} ${mouthY - 3.2} q7 -2.6 14 0 l-1 2.6 h-12z" fill="#fffaf0"/><path d="M${x - 6} ${mouthY + 7} q6 -5 12 0 q-6 5 -12 0z" fill="${lips}"/>`;
    case "smug":
      return brows(1, -1.4) + both((c) => `<path d="M${c - 4.6} ${y + 1} q4.6 -5.4 9.2 0" fill="none" ${line}/>`) + lash + p(`M${x - 9} ${mouthY - 1} q9 9 18 0`) + p(`M${x + 8} ${mouthY - 3} l2.6 2.6`);
    case "ruined":
      return brows(2, 3.4) + both((c) => `<path d="M${c - 3.6} ${y - 3.6} l7.2 7.2 M${c + 3.6} ${y - 3.6} l-7.2 7.2" ${line}/>`) + p(`M${x - 8} ${mouthY + 4} q8 -9 16 0`);
  }
}

const nose = (x = 50, y = 58, w = 3.4, h = 8) => p(`M${x} ${y} q${w} ${h * 0.7} ${w * 0.6} ${h} q-${w} 1.6 -${w * 1.3} 0`);
const ears = (y: number, l: number, r: number, skin: string) => p(`M${l} ${y - 5} q-7 0 -6 6 t7 5`, skin) + p(`M${r} ${y - 5} q7 0 6 6 t-7 5`, skin);
const coat = (d: string, fill: string) => p(d, fill);

export const CAST: Person[] = [
  {
    name: "Nina Pell", first: "Nina", they: "she",
    art: (m) =>
      p("M27 62 q-6 -34 23 -36 q29 2 23 36 l-3 14 q-20 8 -40 0z", "#3a2417") +
      coat("M8 122 q2 -26 30 -30 l12 6 l12 -6 q28 4 30 30z", "#8e2a1e") + p("M43 82 v13 q7 6 14 0 v-13", "#f0d3b0") +
      p("M32 54 q0 30 18 32 q18 -2 18 -32 q-18 -8 -36 0z", "#f0d3b0") +
      p("M30 58 q-4 14 3 20 q-1 -10 2 -20z", "#3a2417") + p("M70 58 q4 14 -3 20 q1 -10 -2 -20z", "#3a2417") +
      p("M24 50 q0 -32 26 -32 q26 0 26 32 q-26 -9 -52 0z", "#1f5a43") + p("M24 50 q26 -10 52 0 l-1 -7 q-25 -9 -50 0z", "#e6c46a") +
      p("M70 40 q11 -9 14 1 q-3 9 -14 -1z", "#e6c46a") + hatch("M60 22 q9 6 11 17 M64 22 q8 6 9 15 M56 21 q8 5 11 15") +
      face(m, { lashes: true, y: 59, mouthY: 75 }) + nose(50, 60, 2.6, 7) +
      [36, 41, 46.5, 53, 58.5, 64].map((x, i) => `<circle cx="${x}" cy="${[92, 96, 98.5, 98.5, 96, 92][i]}" r="2.9" fill="#fffaf0" ${line} stroke-width="1.4"/>`).join(""),
  },
  {
    name: "Otto Brandt", first: "Otto", they: "he",
    art: (m) =>
      coat("M2 122 q2 -26 32 -31 h32 q30 5 32 31z", "#33404a") + p("M40 90 l10 14 l10 -14 l-10 -5z", "#fffaf0") + p("M46 96 h8 l3 22 l-7 5 l-7 -5z", "#8e2a1e") +
      ears(58, 27, 73, "#f3c9a4") + p("M26 50 q-1 38 24 40 q25 -2 24 -40 q-24 -8 -48 0z", "#f3c9a4") +
      p("M24 44 q1 -30 26 -30 q25 0 26 30z", "#2b2219") + p("M14 45 q36 -9 72 0 q-3 7 -10 6 q-26 -7 -52 0 q-7 1 -10 -6z", "#2b2219") + p("M24 41 q26 -7 52 0 v-6 q-26 -7 -52 0z", "#b98a2f") +
      face(m, { y: 58, gap: 10, mouthY: 80 }) + `<circle cx="60" cy="58" r="8" fill="none" ${line} stroke="#7a5716"/><path d="M67 62 q5 12 2 26" fill="none" stroke="#7a5716" stroke-width="1.4"/>` +
      nose(50, 59, 4.6, 9) + p("M50 71 q-7 -5 -16 0 q-6 3 -10 -2 q1 11 12 10 q9 0 14 -5 q5 5 14 5 q11 1 12 -10 q-4 5 -10 2 q-9 -5 -16 0z", "#6b4a24") + hatch("M66 18 q7 7 8 20 M61 16 q8 8 9 20"),
  },
  {
    name: "Agatha Crumb", first: "Agatha", they: "she",
    art: (m) =>
      p("M50 8 q15 0 14 14 q-14 8 -28 0 q-1 -14 14 -14z", "#d8d0c0") + p("M24 58 q-4 -38 26 -39 q30 1 26 39 l-5 14 h-42z", "#d8d0c0") + hatch("M40 24 q-9 8 -11 22 M46 22 q-10 8 -13 22 M60 24 q9 8 11 22 M54 22 q10 8 13 22") +
      coat("M8 122 q0 -22 24 -30 l18 12 l18 -12 q24 8 24 30z", "#5d3b5e") + p("M20 104 l30 16 l30 -16 l-10 -13 l-20 13 l-20 -13z", "#e9d9b8") + p("M44 82 v10 l6 6 l6 -6 v-10", "#efcdaa") +
      p("M31 50 q-2 34 19 37 q21 -3 19 -37 q-19 -12 -38 0z", "#efcdaa") + `<path d="M36 68 q-1 4 1 7 M64 68 q1 4 -1 7 M44 47 h12" fill="none" stroke="${INK}" stroke-width="1.2" opacity=".6"/>` +
      face(m, { y: 58, gap: 9.5, brow: "#a89d88", mouthY: 77 }) + `<circle cx="40.5" cy="58" r="8.4" fill="#fffaf0" fill-opacity=".25" ${line}/><circle cx="59.5" cy="58" r="8.4" fill="#fffaf0" fill-opacity=".25" ${line}/>` + p("M48.8 57 q1.2 -1.6 2.4 0") + nose(50, 61, 2.6, 7) +
      `<circle cx="50" cy="106" r="4" fill="#1f5a43" ${line} stroke-width="1.6"/>`,
  },
  {
    name: "Teddy Marsh", first: "Teddy", they: "he",
    art: (m) =>
      coat("M14 122 q2 -24 26 -29 h20 q24 5 26 29z", "#7d6a3d") + p("M42 80 v14 h16 v-14", "#eec39a") +
      p("M28 88 q22 14 44 0 l3 9 q-25 15 -50 0z", "#8e2a1e") + p("M60 98 l9 22 l-12 1 l-6 -20z", "#8e2a1e") + hatch("M32 92 l3 8 M42 96 l2 8 M55 97 l0 8 M66 94 l-2 8") +
      ears(58, 32, 68, "#eec39a") + p("M31 46 q-1 38 19 41 q20 -3 19 -41z", "#eec39a") + p("M30 50 q3 -7 9 -6 l-3 9 M70 50 q-3 -7 -9 -6 l3 9", "#a4562a") +
      p("M22 42 q-3 -26 28 -27 q31 1 28 27 q-28 -9 -56 0z", "#6d6a5c") + p("M24 42 q26 -10 50 0 q8 3 9 8 q-32 -11 -58 -2z", "#565346") + `<circle cx="50" cy="15" r="3" fill="#565346" ${line} stroke-width="1.8"/>` + hatch("M50 17 q-9 9 -12 21 M50 17 q9 9 12 21") +
      face(m, { y: 59, gap: 8.5, brow: "#a4562a", mouthY: 76 }) + nose(50, 61, 3, 6) + [38, 41, 59, 62].map((x, i) => dot(x, [67, 70, 70, 67][i], 0.9, "#a4562a")).join(""),
  },
  {
    name: "Professor Quill", first: "Quill", they: "they",
    art: (m) =>
      p("M22 60 q-10 -4 -7 -13 q-3 -8 6 -11 q3 -8 11 -4 l3 26z", "#efe7d6") + p("M78 60 q10 -4 7 -13 q3 -8 -6 -11 q-3 -8 -11 -4 l-3 26z", "#efe7d6") +
      coat("M10 122 q2 -24 28 -30 h24 q26 6 28 30z", "#1f5a43") + p("M38 90 l12 12 l12 -12 l-12 -4z", "#fffaf0") + p("M50 97 l-13 -6 v13z M50 97 l13 -6 v13z", "#b98a2f") +
      p("M29 44 q0 -30 21 -30 q21 0 21 30 q1 40 -21 43 q-22 -3 -21 -43z", "#c98f62") + `<path d="M39 30 q11 -4 22 0 M40 36 q10 -3 20 0" fill="none" stroke="${INK}" stroke-width="1.2" opacity=".6"/>` +
      face(m, { y: 57, gap: 9.5, brow: "#efe7d6", mouthY: 76 }) + `<ellipse cx="40.5" cy="58" rx="7.4" ry="6" fill="none" ${line} stroke-width="1.8"/><ellipse cx="59.5" cy="58" rx="7.4" ry="6" fill="none" ${line} stroke-width="1.8"/>` + p("M47.6 56 q2.4 -2 4.8 0") + nose(50, 58, 4, 11) + p("M44 86 q6 12 12 0z", "#efe7d6"),
  },
  {
    name: "Dolores Vane", first: "Dolores", they: "she",
    art: (m) =>
      coat("M4 122 q0 -20 16 -27 q30 -10 60 0 q16 7 16 27z", "#4a3a2c") + p("M43 80 v14 h14 v-14", "#8a5a3c") +
      p("M16 104 q-6 -14 10 -16 q4 -7 13 -2 q11 14 22 0 q9 -5 13 2 q16 2 10 16 q-6 10 -16 5 q-18 10 -36 0 q-10 5 -16 -5z", "#c9b08a") + hatch("M24 94 l4 8 M32 92 l3 9 M66 92 l-3 9 M76 94 l-4 8 M42 100 l2 7 M56 100 l-2 7") +
      p("M32 48 q-1 36 18 39 q19 -3 18 -39z", "#8a5a3c") +
      p("M27 50 q-4 -34 23 -36 q27 2 23 36 q-8 -10 -23 -9 q-15 -1 -23 9z", "#33506b") + p("M29 44 q14 -20 42 -14 M27 48 q20 -14 45 -6 M40 17 q18 4 28 14") + `<path d="M50 20 l6 8 l-6 8 l-6 -8z" fill="#e6c46a" ${line} stroke-width="1.8"/>` +
      face(m, { y: 58, gap: 9, lashes: true, mouthY: 76, lips: "#c2402f" }) + nose(50, 60, 3, 8) +
      p("M31 66 l-3 8 l3 5 l3 -5z", "#e6c46a", 'stroke-width="1.5"') + p("M69 66 l-3 8 l3 5 l3 -5z", "#e6c46a", 'stroke-width="1.5"'),
  },
  {
    name: "Captain Rusk", first: "Rusk", they: "he",
    art: (m) =>
      coat("M6 122 q2 -26 30 -31 h28 q28 5 30 31z", "#27384a") + p("M36 90 l14 18 l14 -18", "#fffaf0") + p("M34 90 l12 20 l-8 8 l-16 -22z M66 90 l-12 20 l8 8 l16 -22z", "#27384a") + [104, 114].map((y) => dot(50, y, 2.2, "#e6c46a")).join("") +
      ears(56, 28, 72, "#d9a273") + p("M28 46 q-1 30 8 38 h28 q9 -8 8 -38z", "#d9a273") +
      p("M27 60 q-2 32 23 38 q25 -6 23 -38 q-5 8 -9 8 q-14 -6 -28 0 q-4 0 -9 -8z", "#b9b2a2") + hatch("M34 74 q2 10 8 16 M40 78 q2 9 7 14 M66 74 q-2 10 -8 16 M60 78 q-2 9 -7 14") +
      p("M20 38 q30 -14 60 0 l-4 -14 q-26 -16 -52 0z", "#fffaf0") + p("M24 46 q26 -9 52 0 v-9 q-26 -9 -52 0z", "#27384a") + p("M26 47 q24 -8 48 0 q4 5 2 7 q-26 -9 -52 0 q-2 -3 2 -7z", "#1a1510") + `<circle cx="50" cy="36" r="4" fill="#e6c46a" ${line} stroke-width="1.6"/>` +
      face(m, { y: 60, gap: 9.5, brow: "#8d8675", mouthY: 78 }) + nose(50, 61, 4.4, 8),
  },
  {
    name: "Mabel Thrupp", first: "Mabel", they: "she",
    art: (m) =>
      coat("M10 122 q0 -24 26 -30 h28 q26 6 26 30z", "#b98a2f") + hatch("M22 104 v18 M34 98 v24 M66 98 v24 M78 104 v18") + p("M42 82 v10 l8 7 l8 -7 v-10", "#e9b78d") +
      p("M29 50 q-2 36 21 38 q23 -2 21 -38z", "#e9b78d") + [36, 45, 55, 64].map((x) => p(`M${x - 5} 38 q5 -8 10 0 q-5 8 -10 0z`, "#a4562a")).join("") +
      p("M22 60 q-6 -46 28 -46 q34 0 28 46 q-2 14 -8 22 q4 -24 -4 -36 q-16 -12 -32 0 q-8 12 -4 36 q-6 -8 -8 -22z", "#c2402f") + p("M42 88 l-10 8 l6 6 l12 -9 l12 9 l6 -6 l-10 -8 q-8 5 -16 0z", "#c2402f") +
      [[34, 26], [47, 20], [61, 24], [70, 36], [27, 40], [72, 52], [27, 56]].map(([x, y]) => dot(x, y, 2.3, "#fffaf0")).join("") +
      face(m, { y: 60, gap: 9, lashes: true, mouthY: 76 }) + nose(50, 62, 3, 6) + dot(38, 71, 3.4, "#d98a6a") + dot(62, 71, 3.4, "#d98a6a"),
  },
];

/** The player: hat low, collar up. */
export const STRANGER: Person = {
  name: "You", first: "You", they: "you",
  art: (m) =>
    coat("M4 122 q0 -24 26 -32 l20 12 l20 -12 q26 8 26 32z", "#c9a86a") + p("M43 80 v14 l7 6 l7 -6 v-14", "#efcba4") + p("M30 90 l-6 -14 l20 14 l6 14 l-10 8z M70 90 l6 -14 l-20 14 l-6 14 l10 8z", "#b8935a") + p("M47 104 h6 l2 18 h-10z", "#8e2a1e") +
    ears(60, 30, 70, "#efcba4") + p("M30 48 q-1 36 20 40 q21 -4 20 -40z", "#efcba4") + p("M29 52 q2 -6 6 -6 l-2 14z M71 52 q-2 -6 -6 -6 l2 14z", "#3a2417") +
    p("M26 42 q0 -28 13 -27 q11 6 22 0 q13 -1 13 27z", "#4b4236") + p("M8 45 q42 -13 84 0 q-8 9 -20 6 q-22 -5 -44 0 q-12 3 -20 -6z", "#4b4236") + p("M26 41 q24 -7 48 0 v-7 q-24 -7 -48 0z", "#8e2a1e") + hatch("M62 18 q7 6 8 15 M57 19 q8 6 10 14") +
    face(m, { y: 60, gap: 9, mouthY: 76 }) + nose(50, 61, 3.4, 8),
};

/** Who sits where at this table. Seats are fixed; faces rotate by table number. */
export function castFor(id: bigint, me: number): Person[] {
  const order = CAST.map((_, i) => i);
  let n = Number(id % 1_000_003n) + 1;
  for (let i = order.length - 1; i > 0; i--) {
    n = (n * 48271) % 2147483647;
    const j = n % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return Array.from({ length: 6 }, (_, seat) => (seat === me ? STRANGER : CAST[order[seat]]));
}

export const svg = (who: Person, mood: Mood) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 122" role="img" aria-label="${who.name}">${who.art(mood)}</svg>`;
