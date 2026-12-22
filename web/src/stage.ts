// The one canvas every screen shares, and how the puppets behave on it.
// Poses change in steps, twelve a second, and hold still between.
import { gsap } from "gsap";
import { FIGURES, PAPERS, SCRAPS, isLoaded, load, paint, puppet, ready } from "./puppets.ts";
import type { Paper, Pose, Puppet, Scrap, Sheet, Who } from "./puppets.ts";

export const WHO: Who[] = ["hoopoe", "crow", "cockatoo", "cat", "gossips", "hens"];
const SHEETS: Record<Who, Sheet[]> = { hoopoe: ["hoopoe"], crow: ["crow"], cockatoo: ["cockatoo"], cat: ["cat"], gossips: ["gossips"], hens: ["hen2", "hen1"] };
const STEP = 1 / 12;
gsap.config({ nullTargetWarn: false });
export const calmer = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where a figure stands: fractions of the width, heights in units of the room. */
type Spot = { x: number; h: number; sink: number; flip?: boolean; z: number };
type Plan = Partial<Record<Sheet, Spot>>;

export class Stage {
  canvas: HTMLCanvasElement | null = null;
  paper: Paper = "calm";
  cast = new Map<Sheet, Puppet>();
  scraps: Scrap[] = [];
  w = 390;
  h = 844;
  #scale = 1;
  #last = -1;
  #fit = () => {};
  #dirty = true;
  #shown = "";
  #idle = new Map<Who, gsap.core.Timeline>();
  #acts = new Set<gsap.core.Timeline>();
  #plan: { plan: () => Plan; room: () => { top: number; floor: number } } | null = null;
  #ears = new Set<(p: Paper) => void>();
  nerve = 0;
  /** Measured, for the performance report. */
  cost = { frames: 0, ms: 0 };

  mount(c: HTMLCanvasElement) {
    this.canvas = c;
    this.#fit = () => {
      this.w = c.clientWidth;
      this.h = c.clientHeight;
      this.#scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / (this.w * this.h))) * this.#ease;
      c.width = Math.round(this.w * this.#scale);
      c.height = Math.round(this.h * this.#scale);
      this.#place();
      this.draw();
    };
    const watch = new ResizeObserver(() => this.#fit());
    watch.observe(c);
    this.#fit();
    gsap.ticker.add(this.#tick);
    return () => { watch.disconnect(); gsap.ticker.remove(this.#tick); };
  }

  #tick = (time: number) => {
    this.#pace(time);
    const step = Math.floor(time / STEP);
    if (step === this.#last) return;
    this.#last = step;
    this.draw();
  };
  /** On a phone that stays slow, draw fewer pixels before dropping frames. A
   *  stutter while things load does not count, nor does a 30 Hz battery saver. */
  #window = { from: 0, frames: 0, slow: 0 };
  #ease = 1;
  #pace(time: number) {
    const w = this.#window;
    w.frames++;
    const span = time - w.from;
    if (span < 2) return;
    const slow = span < 2.5 && w.frames / span < 24 && !document.hidden ? w.slow + 1 : 0;
    this.#window = { from: time, frames: 0, slow };
    if (slow < 2 || this.#ease < 1) return;
    this.#ease = 0.7;
    this.#fit();
  }
  touch() { this.#dirty = true; }
  draw() {
    const c = this.canvas?.getContext("2d", { alpha: false });
    if (!c || (!this.#dirty && !gsap.globalTimeline.getChildren(true, true, false).length)) return;
    // Most of the time everyone is holding still. Then there is nothing to do.
    let pose = this.paper;
    for (const p of this.cast.values()) {
      pose += `|${p.on ? p.x + p.dx : ""},${p.y + p.dy},${p.h},${p.lean},${p.z}`;
      for (const k in p.pose) { const q = p.pose[k]; pose += `,${q.on ? q.r.toFixed(1) : ""}`; }
    }
    for (const s of this.scraps) pose += s.on ? `|${s.x.toFixed(0)},${s.y.toFixed(0)},${s.r.toFixed(0)}` : "|";
    if (pose === this.#shown && !this.#dirty) return;
    this.#shown = pose;
    const t0 = performance.now();
    // Nothing below the ink block can be seen, so nothing there is drawn.
    const floor = Math.min(this.h, (this.#plan?.room().floor ?? this.h) + 16);
    paint(c, this.w, floor, this.#scale, this.paper, [...this.cast.values()], this.scraps, this.#street && this.#bank ? (c) => this.#front(c) : undefined);
    // The block can shrink before the next drawing, so what it hides is kept clean.
    c.setTransform(this.#scale, 0, 0, this.#scale, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.fillStyle = PAPERS[this.paper].paper;
    c.fillRect(0, floor, this.w, this.h - floor);
    this.cost.frames++;
    this.cost.ms += performance.now() - t0;
    this.#dirty = false;
  }

  /** The queue forms in the street, outside a real bank on a real bad day. */
  #street = false;
  #bank: HTMLImageElement | null = null;
  street(on: boolean) {
    this.#street = on;
    this.#dirty = true;
    if (!on || this.#bank) return;
    const im = new Image();
    im.src = "/figures/bank.webp";
    im.decode().then(() => { this.#bank = im; this.#dirty = true; }).catch(() => {});
  }
  #front(c: CanvasRenderingContext2D) {
    const [im, r] = [this.#bank!, this.#plan!.room()];
    const wide = this.w > this.h * 1.1;
    const shape = im.naturalWidth / im.naturalHeight;
    const w = wide ? Math.min(this.w * 0.6, (r.floor - r.top) * shape) : Math.min(this.w * 1.16, (r.floor - r.top) * shape);
    c.drawImage(im, wide ? this.w - w : (this.w - w) / 2, r.floor + 4 - w / shape, w, w / shape);
  }

  /** The paper changes in one frame, everywhere at once. */
  setPaper(paper: Paper) {
    if (paper === this.paper) return false;
    this.paper = paper;
    document.documentElement.dataset.paper = paper;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAPERS[paper].paper);
    this.#dirty = true;
    this.draw();
    this.#ears.forEach((f) => f(paper));
    return true;
  }
  onPaper(f: (p: Paper) => void) { this.#ears.add(f); return () => void this.#ears.delete(f); }

  /** Set a scene: who is on stage, where the floor is, how high the room goes. */
  scene(plan: () => Plan, room: () => { top: number; floor: number }) {
    this.stop();
    this.scraps = [];
    this.#plan = { plan, room };
    const want = plan();
    for (const s of [...this.cast.keys()]) if (!want[s]) this.cast.delete(s);
    for (const who of WHO) for (const s of SHEETS[who]) {
      if (!want[s]) continue;
      if (!isLoaded(s)) void load(s).then(() => this.touch()).catch(() => {});
      this.cast.set(s, puppet(who, s));
    }
    this.#place();
    this.#dirty = true;
    if (!calmer()) for (const who of WHO) if (this.of(who).length) this.#breathe(who);
    this.draw();
  }
  /** Move the same people to new places without resetting them. */
  /** The words changed size: stand everyone where there is room again. */
  refit() { this.#place(); }
  replan(plan: () => Plan) {
    if (this.#plan) this.#plan.plan = plan;
    this.#place();
    this.#dirty = true;
  }
  #place() {
    if (!this.#plan) return;
    const { top, floor } = this.#plan.room();
    const plan = this.#plan.plan();
    for (const [s, at] of Object.entries(plan) as [Sheet, Spot][]) {
      const p = this.cast.get(s);
      if (!p) continue;
      p.h = at.h * (floor - top);
      p.x = at.x * this.w;
      p.y = floor + at.sink * p.h;
      p.flip = !!at.flip;
      p.z = at.z;
      ready(p, this.#scale);
    }
    this.#dirty = true;
  }
  of(who: Who) { return SHEETS[who].map((s) => this.cast.get(s)).filter((p): p is Puppet => !!p); }
  stop() {
    this.#idle.forEach((t) => t.kill());
    this.#idle.clear();
    this.#acts.forEach((t) => t.kill());
    this.#acts.clear();
  }
  act(make: (t: gsap.core.Timeline) => void) {
    const t = gsap.timeline({ onComplete: () => void this.#acts.delete(t) });
    this.#acts.add(t);
    make(t);
    return t;
  }
  /** Load what a scene needs first, then everything else. */
  async preload(first: string[] = []) {
    await Promise.all(first.map((s) => load(s).catch(() => {})));
    this.touch();
    for (const s of [...Object.values(SHEETS).flat(), ...SCRAPS]) await load(s).catch(() => {});
    this.touch();
  }

  // -------------------------------------------------------------- character

  #heads = (p: Puppet): Pose[] => ["head", "head1", "head2"].flatMap((n) => (p.pose[n] ? [p.pose[n]] : []));
  #jaws = (p: Puppet): Pose[] => ["jaw", "jaw1", "jaw2"].flatMap((n) => (p.pose[n] ? [p.pose[n]] : []));

  /** Each character has a rhythm of its own. Mostly they stand still. */
  #breathe(who: Who) {
    const ps = this.of(who);
    const t = gsap.timeline({ repeat: -1, repeatRefresh: true, delay: Math.random() * 1.2 });
    const n = () => this.nerve;
    const pause = (calm: number, tense: number) => `+=${(calm + (tense - calm) * n()) * (0.7 + Math.random() * 0.6)}`;
    const snap = { duration: 0.09, ease: "none" };
    const p = ps[0];
    switch (who) {
      case "crow": // Barely moves. Then a slow, sour nod.
        t.to(p.pose.head, { r: () => 3 + 3 * n(), ...snap }, pause(3.4, 1.4)).to(p.pose.head, { r: () => -1.5 * n(), ...snap }, pause(0.9, 0.35)).to(p.pose.hat, { r: () => 4 * n(), ...snap }, "<").to(p.pose.hat, { r: 0, ...snap }, "+=0.2");
        break;
      case "hoopoe": // Vain: small turns to be seen from both sides.
        t.to(p.pose.head, { r: () => -3 - 3 * n(), ...snap }, pause(2.1, 0.7)).to(p.pose.head, { r: () => 2 + 3 * n(), ...snap }, pause(1.2, 0.4)).to(p.pose.hat, { r: () => 3 + 6 * n(), ...snap }, "+=0.17").to(p.pose.hat, { r: 0, ...snap }, "+=0.25");
        break;
      case "cockatoo": // Never quite still.
        t.to(p.pose.armL, { r: () => 3 + 5 * n(), ...snap }, pause(1, 0.3)).to(p.pose.armR, { r: () => -3 - 5 * n(), ...snap }, "<0.08").to(p.pose.head, { r: () => 3 + 5 * n(), ...snap }, "+=0.25")
          .to(p.pose.armL, { r: 0, ...snap }, pause(0.7, 0.2)).to(p.pose.armR, { r: 0, ...snap }, "<0.08").to(p.pose.head, { r: -2, ...snap }, "<");
        break;
      case "cat": // Turns the hat in his hand.
        t.to(p.pose.hat, { r: () => 5 + 5 * n(), ...snap }, pause(1.1, 0.4)).to(p.pose.hat, { r: () => -4 - 5 * n(), ...snap }, "+=0.33").to(p.pose.hat, { r: 0, ...snap }, "+=0.33").to(p.pose.head, { r: () => -3 - 3 * n(), ...snap }, pause(0.8, 0.25)).to(p.pose.arm, { r: () => -2 - 3 * n(), ...snap }, "<").to([p.pose.head, p.pose.arm], { r: 0, ...snap }, "+=0.42");
        break;
      case "gossips": // Lean together, then pretend they had not.
        t.to(p.pose.head1, { r: () => 5 + 3 * n(), ...snap }, pause(2.2, 0.8)).to(p.pose.head2, { r: -4, ...snap }, "<0.17").to(p.pose.jaw1, { r: 8, ...snap }, "+=0.17").to(p.pose.jaw1, { r: 0, ...snap }, "+=0.09").to(p.pose.jaw1, { r: 8, ...snap }, "+=0.09").to(p.pose.jaw1, { r: 0, ...snap }).to([p.pose.head1, p.pose.head2], { r: 0, ...snap }, pause(0.7, 0.3));
        break;
      case "hens": // Peck, peck.
        ps.forEach((h, i) => t.to(h.pose.head, { r: () => 5 + 4 * n(), ...snap }, i ? "<0.25" : pause(1.6, 0.5)).to(h.pose.head, { r: 0, ...snap }, "+=0.09").to(h.pose.head, { r: 5, ...snap }, "+=0.17").to(h.pose.head, { r: 0, ...snap }, "+=0.09"));
    }
    this.#idle.set(who, t);
  }
  rest(who: Who) { this.#idle.get(who)?.kill(); this.#idle.delete(who); }

  /** A new number goes up: every head turns at once and holds. */
  allTurn() {
    this.act((t) => {
      for (const p of this.cast.values()) for (const h of this.#heads(p)) t.set(h, { r: "-=7" }, 0).set(h, { r: "+=7" }, 0.75);
      for (const p of this.cast.values()) t.set(p, { dy: -5 }, 0).set(p, { dy: 0 }, STEP);
    });
  }

  /** The beak opens on each beat, the arms jerk, the whole body tips. */
  cry(who: Who, beats: number[], length: number, urgent: boolean) {
    const ps = this.of(who);
    const [open, tip] = urgent ? [17, 5] : [12, 2.5];
    this.act((t) => {
      for (const p of ps) {
        // Which way it faces decides which turn lifts a head and drops a jaw.
        const drawn = FIGURES[p.sheet].faces;
        const way = p.flip ? -drawn : drawn;
        const back = this.#heads(p);
        t.set(p, { z: p.z + 20 }, 0).set(p, { z: p.z }, length + 0.25);
        beats.forEach((at) => {
          t.set(this.#jaws(p), { r: drawn * open }, at)
            .set(back, { r: `+=${drawn * -8}` }, at)
            .set(p, { lean: way * tip, dy: -9 }, at)
            .set(p, { dy: 0 }, at + STEP * 1.5)
            .set(back, { r: `+=${drawn * 8}` }, at + STEP * 2.4)
            .set(this.#jaws(p), { r: 0 }, at + Math.min(0.3, length * 0.6));
          for (const [arm, r] of [["armL", 8], ["armR", -8], ["arm", -8], ["hat", 0]] as const) if (p.pose[arm]) t.set(p.pose[arm], { r }, at).set(p.pose[arm], { r: 0 }, at + STEP * 3);
        });
        t.set(p, { lean: 0 }, length);
      }
    });
  }

  /** The hat hangs in the air a beat, then drops. Out in five hops. */
  bolt(who: Who, way: -1 | 1 = -1) {
    this.rest(who);
    const p = this.of(who)[0];
    if (!p) return;
    this.act((t) => {
      t.set(p, { lean: way * -4, dy: 6 }, 0);
      for (let i = 1; i <= 5; i++) {
        const at = 0.1 + i * 0.13;
        t.set(p, { dx: way * this.w * 0.24 * i, dy: i % 2 ? -34 : 0, lean: way * (i % 2 ? 9 : 3) }, at);
      }
      t.set(p, { on: false }, 0.95);
    });
  }
  /** Hop on from the side. */
  arrive(who: Who, way: -1 | 1, delay = 0) {
    for (const p of this.of(who)) {
      p.on = false;
      this.act((t) => {
        t.set(p, { on: true, dx: way * this.w * 0.9 }, delay);
        for (let i = 1; i <= 5; i++) t.set(p, { dx: way * this.w * 0.9 * (1 - i / 5), dy: i % 2 && i < 5 ? -26 : 0, lean: i < 5 ? way * -(i % 2 ? 6 : 2) : 0 }, delay + i * 0.11);
      });
    }
  }
  /** Pressed against the doors, sinking. */
  trap(who: Who) {
    for (const p of this.of(who)) this.act((t) => {
      const drawn = FIGURES[p.sheet].faces;
      t.set(p, { lean: (p.flip ? -drawn : drawn) * 5 }, 0).set(this.#heads(p), { r: drawn * 9 }, 0);
      t.to(p, { dy: p.h * 0.05, duration: 2.2, ease: "none" }, 0.4);
    });
  }

  /** Papers and hats come down, turning over as they fall. */
  rain(count: number, over = 1.6, hats = true) {
    const kinds = [...SCRAPS, ...SCRAPS, ...(hats ? ["crow.hat", "gossips.hat2"] : [])];
    const falls: number[] = [];
    this.act((t) => {
      for (let i = 0; i < count; i++) {
        const kind = kinds[i % kinds.length];
        const hat = kind.includes(".");
        const s: Scrap = { kind, x: this.w * (this.w > this.h * 1.1 ? 0.5 + Math.random() * 0.5 : Math.random()), y: -90, r: Math.random() * 360, turn: 0, h: hat ? this.w > 700 ? 130 : 86 : (kind === "paper4" ? 84 : 34) * (0.8 + Math.random() * 0.6), on: true, z: i % 3 ? 60 : -5 };
        this.scraps.push(s);
        const at = Math.random() ** 1.5 * over;
        const long = hat ? 0.75 : 1.4 + Math.random();
        const land = this.h * (0.74 + Math.random() * 0.4); // on the floor, never on a face
        t.to(s, { y: land, duration: long, ease: hat ? "power2.in" : "none" }, at)
          .to(s, { x: `+=${(Math.random() - 0.5) * 150}`, r: `+=${(Math.random() - 0.5) * (hat ? 90 : 300)}`, turn: hat ? 0 : 360 * (1 + Math.floor(Math.random() * 2)), duration: long, ease: "none" }, at);
        falls.push(at + (hat ? long : 0));
      }
    });
    return falls;
  }
}
export const stage = new Stage();
