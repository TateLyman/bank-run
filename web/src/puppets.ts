// Paper puppets. Each figure is one engraving by J. J. Grandville (1842), shown
// once per hinged part. Nothing here is drawn by the game: parts are the same
// cut-out seen through different shapes.
export type Who = "hoopoe" | "crow" | "cockatoo" | "cat" | "gossips" | "hens";
export type Sheet = Exclude<Who, "hens"> | "hen1" | "hen2";
type XY = [number, number];
/** `behind` parts sit under the body, the rest on top, in the order listed. */
type Part = { name: string; pivot: XY; cut: XY[]; behind?: boolean; on?: string };
type Figure = { size: XY; parts: Part[]; /** The way it faces in the engraving. */ faces: -1 | 1 };

const pc = (w: number, h: number, s: string): XY[] => s.split(",").map((p) => p.trim().split(/\s+/).map(parseFloat)).map(([x, y]) => [(x * w) / 100, (y * h) / 100]);
const m = (dx: number, sx: number, sy: number, pts: XY[]): XY[] => pts.map(([x, y]) => [(x - dx) * sx, y * sy]);
const crowAt = (pts: XY[]): XY[] => pts.map(([x, y]) => [x / 0.816, y / 0.816 + 5]);
const catAt = (pts: XY[]): XY[] => pts.map(([x, y]) => [x / 0.8524 - 22, y / 0.8524 - 57]);
const G = 1 / 1.1567;

export const FIGURES: Record<Sheet, Figure> = {
  hoopoe: {
    size: [1046, 2072], faces: -1,
    parts: [
      { name: "hat", pivot: [240, 960], cut: [[0, 690], [215, 640], [262, 700], [262, 900], [300, 1080], [262, 1130], [230, 1150], [60, 1130], [0, 1000]], behind: true },
      { name: "head", pivot: [607, 580], cut: pc(1046, 2072, "0 0,100 0,100 27.4,66 27.4,60 30,38 30,30 23.4,0 23.4") },
      { name: "jaw", on: "head", pivot: [470, 436], cut: [[0, 418], [66, 401], [147, 389], [228, 388], [350, 407], [447, 431], [485, 439], [430, 447], [358, 422], [321, 417], [147, 409], [78, 418], [6, 431]] },
    ],
  },
  cockatoo: {
    size: [1190, 1583], faces: -1,
    parts: [
      { name: "armL", pivot: [321, 427], cut: pc(1190, 1583, "0 7,14 11,23 21,35 25,35 29,22 34,13 31,6 20,0 15"), behind: true },
      { name: "armR", pivot: [714, 491], cut: pc(1190, 1583, "58 23.5,72 21,86 18.5,100 18,100 27,83 28,79 33,63 36,56 38,52 30"), behind: true },
      { name: "jaw", pivot: [476, 340], cut: pc(1190, 1583, "32.4 22,37.5 21,39 23.5,35 26,32.4 24.8"), behind: true, on: "head" },
      { name: "head", pivot: [500, 459], cut: pc(1190, 1583, "27 16,40 15,56 0,88 0,88 17,78 19.4,66 21.2,57 24.6,51.5 27.4,47 28.6,41 29,36.5 28.2,34.6 25.6,37 23.6,37 21.4,33 22,27 23") },
    ],
  },
  crow: {
    size: [716, 1665], faces: 1,
    parts: [
      { name: "head", pivot: crowAt([[400, 372]])[0], cut: crowAt([[0, 0], [642, 0], [642, 300], [480, 352], [455, 372], [395, 388], [345, 366], [310, 350], [255, 322], [200, 345], [0, 345]]) },
      { name: "jaw", on: "head", pivot: [512, 330], cut: [[503, 323], [548, 309], [597, 299], [652, 296], [652, 305], [597, 316], [557, 329], [545, 341], [512, 341]] },
      { name: "hat", on: "head", pivot: [400, 200], cut: crowAt([[120, 0], [340, 0], [420, 150], [510, 158], [505, 180], [440, 180], [380, 190], [300, 230], [262, 270], [222, 335], [205, 325], [245, 255], [120, 150]]) },
    ],
  },
  cat: {
    size: [1410, 1505], faces: 1,
    parts: [
      { name: "head", pivot: catAt([[812, 190]])[0], cut: catAt([[745, 15], [1170, 15], [1170, 340], [940, 340], [880, 312], [836, 272], [820, 200], [800, 140], [760, 95]]) },
      { name: "arm", pivot: catAt([[838, 490]])[0], cut: catAt([[822, 430], [905, 420], [930, 405], [1190, 400], [1220, 495], [1080, 502], [1010, 548], [900, 540], [832, 545]]) },
      { name: "hat", pivot: catAt([[625, 755]])[0], cut: catAt([[552, 745], [700, 745], [712, 870], [790, 990], [790, 1180], [690, 1200], [590, 1180], [540, 1080], [560, 940], [596, 890], [545, 820]]) },
    ],
  },
  gossips: {
    size: [1087, 951], faces: 1,
    parts: [
      { name: "head1", pivot: [400 * G, 480 * G], cut: m(0, G, G, [[280, -90], [580, -90], [640, 225], [736, 250], [736, 345], [772, 385], [790, 430], [700, 452], [580, 425], [500, 500], [420, 525], [340, 450], [280, 400]]) },
      { name: "jaw1", on: "head1", pivot: [585 * G, 385 * G], cut: m(0, G, G, [[575, 375], [640, 385], [745, 425], [738, 444], [690, 434], [580, 406]]) },
      { name: "hat1", on: "head1", pivot: [450 * G, 280 * G], cut: m(0, G, G, [[285, -90], [580, -90], [617, 235], [735, 260], [715, 285], [560, 264], [440, 292], [285, 378]]) },
      { name: "head2", pivot: [895 * G, 505 * G], cut: m(0, G, G, [[740, 320], [820, -90], [1125, -90], [1235, 260], [1262, 405], [1060, 425], [950, 505], [900, 560], [850, 505], [850, 420], [862, 335]]) },
      { name: "jaw2", on: "head2", pivot: [1062 * G, 390 * G], cut: m(0, G, G, [[1058, 384], [1255, 389], [1255, 402], [1058, 405]]) },
      { name: "hat2", on: "head2", pivot: [980 * G, 255 * G], cut: m(0, G, G, [[745, 325], [838, 240], [826, -90], [1120, -90], [1118, 212], [1212, 252], [1204, 280], [1100, 264], [1000, 252], [880, 288], [790, 330]]) },
    ],
  },
  hen1: {
    size: [299, 702], faces: -1,
    parts: [
      { name: "head", pivot: [137, 217], cut: [[0, 0], [299, 0], [299, 130], [262, 190], [212, 232], [145, 218], [92, 205], [0, 190]] },
      { name: "jaw", on: "head", pivot: [119, 192], cut: [[41, 180], [78, 174], [119, 188], [121, 201], [86, 195], [48, 186]] },
    ],
  },
  hen2: { size: [291, 623], faces: -1, parts: [{ name: "head", pivot: [133, 192], cut: [[0, 0], [291, 0], [291, 180], [172, 195], [133, 200], [87, 182], [0, 142]] }] },
};
export const SCRAPS = ["paper1", "paper2", "paper3", "paper4"] as const;

/** The two-ink palettes. The paper is one flat colour and so is the ink. */
export const PAPERS = {
  calm: { paper: "#8fc3a4", ink: "#13201b" },
  worried: { paper: "#f4bd19", ink: "#1c1406" },
  panic: { paper: "#f0583a", ink: "#1a0f0a" },
  shut: { paper: "#151311", ink: "#f0583a" },
} as const;
export type Paper = keyof typeof PAPERS;

export type Pose = { r: number; x: number; y: number; on: boolean };
export type Puppet = {
  who: Who; sheet: Sheet;
  /** Foot position and height in CSS pixels. */
  x: number; y: number; h: number; flip: boolean; z: number;
  /** Whole-body lean, and a hop offset. */
  lean: number; dx: number; dy: number; on: boolean;
  pose: Record<string, Pose>;
};
export type Scrap = { kind: string; x: number; y: number; r: number; turn: number; h: number; on: boolean; z: number };

type Cut = { art: HTMLCanvasElement; w: number; h: number; rim?: HTMLCanvasElement; x: number; y: number; pivot: XY; name: string; behind: boolean; parent?: string };
/** `px` is how many pixels the art is wide, `rim` how many its edge gets in the dark. */
type Loaded = { size: XY; px: number; rim: number; cuts: Cut[]; body: HTMLCanvasElement; bodyRim?: HTMLCanvasElement; whole: HTMLImageElement };

const sheets = new Map<string, Loaded>();
const loading = new Map<string, Promise<Loaded>>();
export const isLoaded = (s: string) => sheets.has(s);

const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) });
const path = (c: CanvasRenderingContext2D, pts: XY[], k: number) => {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x * k, y * k) : c.moveTo(x * k, y * k)));
  c.closePath();
};

export function load(name: string): Promise<Loaded> {
  let job = loading.get(name);
  if (!job) {
    job = (async () => {
      const img = new Image();
      img.src = `/figures/${name}.webp`;
      await img.decode();
      const got = cutUp(name, img);
      sheets.set(name, got);
      return got;
    })();
    job.catch(() => loading.delete(name));
    loading.set(name, job);
  }
  return job;
}

/** Cut a figure into its parts once. The body keeps a lip under every joint. */
function cutUp(name: string, img: HTMLImageElement): Loaded {
  const [W, H] = [img.naturalWidth, img.naturalHeight];
  const figure = FIGURES[name as Sheet] as Figure | undefined;
  const size = figure?.size ?? [W, H];
  const k = W / size[0];
  const lip = size[1] * 0.018 * k;
  const body = canvas(W, H);
  const b = body.getContext("2d")!;
  b.drawImage(img, 0, 0);
  // Shapes that touch the edge of the picture reach past it, so no lip is left there.
  const past = (v: number, max: number) => (v <= 6 ? -200 : v >= max - 6 ? max + 200 : v);
  const parts = (figure?.parts ?? []).map((p) => ({ ...p, cut: p.cut.map(([x, y]): XY => [past(x, size[0]), past(y, size[1])]) }));
  const cuts = parts.map((p): Cut => {
    const xs = p.cut.map((q) => q[0] * k), ys = p.cut.map((q) => q[1] * k);
    const [x, y] = [Math.max(0, Math.floor(Math.min(...xs))), Math.max(0, Math.floor(Math.min(...ys)))];
    const art = canvas(Math.min(W, Math.max(...xs)) - x, Math.min(H, Math.max(...ys)) - y);
    const c = art.getContext("2d")!;
    c.translate(-x, -y);
    path(c, p.cut, k);
    c.clip();
    c.drawImage(img, 0, 0);
    return { art, w: art.width / k, h: art.height / k, x: x / k, y: y / k, pivot: p.pivot, name: p.name, behind: !!p.behind, parent: p.on };
  });
  // Take each part out of whatever carries it, leaving the lip.
  const remove = (c: CanvasRenderingContext2D, p: Part, inset: number) => {
    const hole = canvas(c.canvas.width, c.canvas.height);
    const hc = hole.getContext("2d")!;
    hc.setTransform(c.getTransform());
    path(hc, p.cut, k);
    hc.fill();
    hc.globalCompositeOperation = "destination-out";
    hc.lineWidth = inset * 2;
    hc.lineJoin = "round";
    hc.save();
    // Only near the hinge: anywhere else a lip would show as a stray edge.
    const near = new Path2D();
    near.arc(p.pivot[0] * k, p.pivot[1] * k, size[1] * (REACH[p.name.replace(/[LR\d]$/, "")] ?? 0.17) * k, 0, 7);
    hc.clip(near);
    path(hc, p.cut, k);
    hc.stroke();
    hc.restore();
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "destination-out";
    c.drawImage(hole, 0, 0);
    c.restore();
  };
  parts.forEach((p) => {
    remove(b, p, lip);
    if (p.on) {
      const carrier = cuts[parts.findIndex((q) => q.name === p.on)];
      remove(carrier.art.getContext("2d")!, p, p.name.startsWith("jaw") ? 1.5 : lip / 2);
    }
  });
  return { size, px: W, rim: RIM, cuts, body, whole: img };
}

/** The same parts at the size they are shown, so a frame costs copies, not
 *  resampling. A few sizes are kept for each figure. */
const small = new Map<string, Map<number, Loaded>>();
function sized(name: string, factor: number): Loaded | undefined {
  const full = sheets.get(name);
  const f = Math.ceil(factor * 40) / 40;
  if (!full || f > 0.9) return full;
  let sizes = small.get(name);
  if (!sizes) small.set(name, (sizes = new Map()));
  let got = sizes.get(f);
  if (!got) {
    const fit = (art: HTMLCanvasElement) => {
      const out = canvas(art.width * f, art.height * f);
      const c = out.getContext("2d")!;
      c.imageSmoothingQuality = "high";
      c.drawImage(art, 0, 0, art.width * f, art.height * f);
      return out;
    };
    got = { ...full, px: full.px * f, rim: Math.max(2, RIM * f), body: fit(full.body), bodyRim: undefined, cuts: full.cuts.map((q) => ({ ...q, art: fit(q.art), rim: undefined })) };
    if (sizes.size > 3) sizes.delete(sizes.keys().next().value!);
    sizes.set(f, got);
  }
  return got;
}

export function puppet(who: Who, sheet: Sheet = who as Sheet): Puppet {
  const pose = Object.fromEntries(FIGURES[sheet].parts.map((p) => [p.name, { r: 0, x: 0, y: 0, on: true }]));
  return { who, sheet, x: 0, y: 0, h: 100, flip: false, z: 0, lean: 0, dx: 0, dy: 0, on: true, pose };
}

/** How far from its hinge each kind of part keeps an overlap, by height. */
const REACH: Record<string, number> = { jaw: 0.02, hat: 0.06, arm: 0.1 };
const RIM = 9;
/** A cut-out's own shape, a little larger. In the dark it is what separates a
 *  black hat from a black room. */
function rimOf(art: HTMLCanvasElement, RIM: number): HTMLCanvasElement {
  const [w, h] = [art.width, art.height];
  const out = canvas(w + RIM * 2, h + RIM * 2);
  const c = out.getContext("2d")!;
  for (let i = 0; i < 16; i++) c.drawImage(art, RIM + Math.cos((i * Math.PI) / 8) * RIM * 0.8, RIM + Math.sin((i * Math.PI) / 8) * RIM * 0.8);
  c.globalCompositeOperation = "source-in";
  c.fillStyle = "#fff";
  c.fillRect(0, 0, out.width, out.height);
  return out;
}

/** Get a figure ready at the size it is about to be shown. */
export function ready(p: Puppet, scale: number) {
  const full = sheets.get(p.sheet);
  if (full) sized(p.sheet, (p.h * scale * full.size[0]) / full.size[1] / full.px);
}

const rad = Math.PI / 180;
function drawPuppet(c: CanvasRenderingContext2D, p: Puppet, dark: boolean, scale: number) {
  const full = p.on && sheets.get(p.sheet);
  const art = full && sized(p.sheet, (p.h * scale * full.size[0]) / full.size[1] / full.px);
  if (!art) return;
  const [w, h] = art.size;
  const k = p.h / h;
  c.save();
  c.translate(p.x + p.dx, p.y + p.dy);
  c.rotate(p.lean * rad);
  c.scale(p.flip ? -k : k, k);
  c.translate(-w / 2, -h);
  const s = w / art.px;
  const edge = art.rim * s;
  const part = (cut: Cut, rim = false) => {
    const pose = p.pose[cut.name];
    if (!pose.on) return;
    c.save();
    const parent = cut.parent && art.cuts.find((q) => q.name === cut.parent);
    for (const q of parent ? [parent, cut] : [cut]) {
      const at = p.pose[q.name];
      c.translate(q.pivot[0] + at.x, q.pivot[1] + at.y);
      c.rotate(at.r * rad);
      c.translate(-q.pivot[0], -q.pivot[1]);
    }
    if (rim) {
      cut.rim ??= rimOf(cut.art, art.rim);
      c.drawImage(cut.rim, cut.x - edge, cut.y - edge, cut.w + edge * 2, cut.h + edge * 2);
    } else c.drawImage(cut.art, cut.x, cut.y, cut.w, cut.h);
    c.restore();
  };
  if (dark) {
    art.cuts.forEach((q) => part(q, true));
    art.bodyRim ??= rimOf(art.body, art.rim);
    c.drawImage(art.bodyRim, -edge, -edge, w + edge * 2, h + edge * 2);
  }
  art.cuts.filter((q) => q.behind).forEach((q) => part(q));
  c.drawImage(art.body, 0, 0, w, h);
  art.cuts.filter((q) => !q.behind).forEach((q) => part(q));
  c.restore();
}

function drawScrap(c: CanvasRenderingContext2D, s: Scrap, dark: boolean) {
  if (!s.on) return;
  // Hats are parts of a figure; papers are whole pictures.
  const [name, part] = s.kind.split(".");
  const art = sheets.get(name);
  if (!art) return;
  const cut = part ? art.cuts.find((q) => q.name === part) : null;
  const pic = cut ? cut.art : art.whole;
  const [w, h] = cut ? [cut.art.width, cut.art.height] : [art.whole.naturalWidth, art.whole.naturalHeight];
  const k = s.h / h;
  c.save();
  c.translate(s.x, s.y);
  c.rotate(s.r * rad);
  c.scale(k, k * Math.cos(s.turn * rad));
  if (dark && cut) {
    cut.rim ??= rimOf(cut.art, RIM);
    c.drawImage(cut.rim, -w / 2 - RIM, -h / 2 - RIM);
  }
  c.drawImage(pic, -w / 2, -h / 2);
  c.restore();
}

/** Paint a whole scene in one ink on one paper. Figures are black on white until
 *  the last two fills, so changing the paper costs nothing and is instant. */
export function paint(c: CanvasRenderingContext2D, w: number, h: number, scale: number, paper: Paper, cast: Puppet[], scraps: Scrap[] = [], under?: (c: CanvasRenderingContext2D) => void) {
  const dark = paper === "shut";
  const tone = PAPERS[paper];
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.globalCompositeOperation = "source-over";
  c.save();
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  c.fillStyle = dark ? "#000" : "#fff";
  c.fillRect(0, 0, w, h);
  under?.(c);
  const all = [...cast.map((p) => ({ z: p.z, draw: () => drawPuppet(c, p, dark, scale) })), ...scraps.map((s) => ({ z: s.z, draw: () => drawScrap(c, s, dark) }))];
  all.sort((a, b) => a.z - b.z).forEach((x) => x.draw());
  // White becomes the light colour, black becomes the dark one.
  const [light, black] = dark ? [tone.ink, tone.paper] : [tone.paper, tone.ink];
  c.globalCompositeOperation = "multiply";
  c.fillStyle = light;
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "lighten";
  c.fillStyle = black;
  c.fillRect(0, 0, w, h);
  c.restore();
}
