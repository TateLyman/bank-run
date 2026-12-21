// All sound is synthesised here; there are no samples. Each voice takes a
// context and a start time, so the same code also renders the demo's soundtrack.
export type Voice = (c: BaseAudioContext, out: AudioNode, at: number, x?: number) => void;

let grain: AudioBuffer | null = null;
function noise(c: BaseAudioContext): AudioBuffer {
  if (grain && grain.sampleRate === c.sampleRate) return grain;
  grain = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = grain.getChannelData(0);
  let seed = 1907;
  for (let i = 0; i < d.length; i++) d[i] = ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
  return grain;
}

/** A gain that jumps to `peak` and dies away over `length` seconds. */
function env(c: BaseAudioContext, out: AudioNode, at: number, peak: number, length: number, attack = 0.002) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + length);
  g.connect(out);
  return g;
}
function burst(c: BaseAudioContext, out: AudioNode, at: number, type: BiquadFilterType, freq: number, q: number, peak: number, length: number, attack?: number) {
  const s = c.createBufferSource();
  s.buffer = noise(c);
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  s.connect(f).connect(env(c, out, at, peak, length, attack));
  s.start(at, (freq * 0.0007) % 1.5);
  s.stop(at + length + 0.1);
}
function tone(c: BaseAudioContext, out: AudioNode, at: number, type: OscillatorType, from: number, to: number, peak: number, length: number, attack?: number) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(Math.max(to, 1), at + length);
  o.connect(env(c, out, at, peak, length, attack));
  o.start(at);
  o.stop(at + length + 0.1);
}

export const voices = {
  /** Wall clock. `x` is 0 for tick, 1 for tock. */
  tick: (c, out, at, x = 0) => {
    burst(c, out, at, "bandpass", x ? 1900 : 2600, 9, 0.5, 0.035);
    tone(c, out, at, "sine", x ? 620 : 840, 300, 0.07, 0.05);
  },
  /** Split-flap board: a run of cards falling. */
  flap: (c, out, at) => {
    for (let i = 0; i < 9; i++) burst(c, out, at + i * 0.042 + (i % 3) * 0.005, "bandpass", 1500 + (i % 4) * 420, 2.2, i === 8 ? 0.6 : 0.26, 0.03);
  },
  /** Someone shouts: a rough two-note call. SAFE falls, RUN rises. */
  shout: (c, out, at, x = 0) => {
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = x ? 1250 : 820;
    f.Q.value = 1.4;
    f.connect(out);
    const notes = x ? [230, 330] : [260, 205];
    notes.forEach((hz, i) => {
      tone(c, f, at + i * 0.13, "sawtooth", hz, hz * (x ? 1.12 : 0.93), 0.34, 0.17, 0.02);
      tone(c, f, at + i * 0.13, "square", hz * 1.01, hz, 0.1, 0.15, 0.02);
    });
  },
  /** The button: a heavy brass plate and a bell. */
  press: (c, out, at) => {
    tone(c, out, at, "sine", 170, 60, 0.6, 0.12);
    burst(c, out, at, "lowpass", 900, 1, 0.5, 0.05);
  },
  bell: (c, out, at) => {
    for (const [r, g] of [[1, 0.24], [2.76, 0.12], [5.4, 0.06]]) tone(c, out, at, "sine", 1480 * r, 1478 * r, g, 1.1);
  },
  /** The doors. */
  slam: (c, out, at) => {
    tone(c, out, at, "sine", 105, 32, 1, 0.55);
    tone(c, out, at, "triangle", 62, 28, 0.8, 0.8);
    burst(c, out, at, "lowpass", 520, 0.8, 1, 0.22);
    burst(c, out, at + 0.012, "lowpass", 2400, 0.6, 0.5, 0.07);
    for (let i = 1; i < 6; i++) burst(c, out, at + 0.11 * i, "lowpass", 420 - i * 50, 0.7, 0.3 / i, 0.26);
    burst(c, out, at + 0.34, "bandpass", 3100, 14, 0.36, 0.05);
    burst(c, out, at + 0.41, "bandpass", 2300, 14, 0.4, 0.06);
  },
  /** A drawer slides open. */
  drawer: (c, out, at) => {
    burst(c, out, at, "bandpass", 620, 1.1, 0.24, 0.16, 0.06);
    burst(c, out, at + 0.17, "lowpass", 1500, 1, 0.42, 0.05);
  },
  /** Rubber stamp. */
  stamp: (c, out, at) => {
    tone(c, out, at, "sine", 150, 48, 0.8, 0.14);
    burst(c, out, at, "lowpass", 1300, 1, 0.6, 0.06);
  },
  coin: (c, out, at) => {
    for (const [r, g] of [[1, 0.13], [1.51, 0.09], [2.42, 0.06]]) tone(c, out, at, "sine", 2350 * r, 2340 * r, g, 0.24);
  },
  /** Losing: two low, sorry notes. */
  sorry: (c, out, at) => {
    tone(c, out, at, "triangle", 196, 190, 0.35, 0.4, 0.02);
    tone(c, out, at + 0.36, "triangle", 147, 131, 0.38, 0.9, 0.02);
  },
} satisfies Record<string, Voice>;
export type VoiceName = keyof typeof voices;

/** The crowd: filtered noise that gets louder and higher. `level` runs 0 to 1. */
export function crowd(c: BaseAudioContext, out: AudioNode) {
  const s = c.createBufferSource();
  s.buffer = noise(c);
  s.loop = true;
  const [f, g] = [c.createBiquadFilter(), c.createGain()];
  f.type = "bandpass";
  f.frequency.value = 340;
  f.Q.value = 0.9;
  g.gain.value = 0;
  // Slow swells keep the murmur from sounding like a tap.
  for (const [hz, depth] of [[0.37, 60], [1.9, 45], [4.3, 26]]) {
    const o = c.createOscillator();
    const d = c.createGain();
    o.frequency.value = hz;
    d.gain.value = depth;
    o.connect(d).connect(f.frequency);
    o.start();
  }
  s.connect(f).connect(g).connect(out);
  s.start();
  return {
    set(level: number, at = c.currentTime) {
      g.gain.setTargetAtTime(level * 0.2, at, 0.25);
      f.frequency.setTargetAtTime(330 + level * 420, at, 0.4);
    },
  };
}

class Player {
  muted = (() => { try { return localStorage.getItem("bank-run.muted") === "1"; } catch { return false; } })();
  #c: AudioContext | null = null;
  #out: GainNode | null = null;
  #crowd: ReturnType<typeof crowd> | null = null;
  /** Browsers only allow sound after a tap, so call this from one. */
  wake() {
    if (!this.#c) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      this.#c = new Context();
      const squash = this.#c.createDynamicsCompressor();
      this.#out = this.#c.createGain();
      this.#out.gain.value = this.muted ? 0 : 0.8;
      this.#out.connect(squash).connect(this.#c.destination);
      this.#crowd = crowd(this.#c, this.#out);
    }
    void this.#c.resume();
  }
  play(name: VoiceName, x?: number, delay = 0) {
    if (this.#c?.state === "running" && !this.muted) (voices[name] as Voice)(this.#c, this.#out!, this.#c.currentTime + delay, x);
  }
  murmur(level: number) {
    if (this.#c) this.#crowd?.set(level);
  }
  mute(muted: boolean) {
    this.muted = muted;
    try { localStorage.setItem("bank-run.muted", muted ? "1" : "0"); } catch { /* private mode */ }
    if (this.#c && this.#out) this.#out.gain.setTargetAtTime(muted ? 0 : 0.8, this.#c.currentTime, 0.02);
  }
}
export const sound = new Player();
