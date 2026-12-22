// Every sound is a real recording (see CREDITS.md). This file only mixes them.
import manifest from "./sounds.json";
import type { Who } from "./puppets.ts";

export type Word = "safe" | "run" | "trapped";
type Take = { file: string; beats: number[]; length: number };
type Shot = { files: string[]; gain: number };
type Loop = { file: string; loopStart: number; loopLength: number; gain: number };
const { voices, shots, loops } = manifest as unknown as { voices: Record<string, Record<string, Take[]>>; shots: Record<string, Shot>; loops: Record<string, Loop> };
export type ShotName = "tick" | "paper-slap" | "thump" | "bell" | "stamp" | "coins" | "payout" | "creak" | "slam" | "knocks" | "flutter" | "felt";
/** These carry meaning, so they never vary. */
const FIXED = new Set(["bell", "stamp", "slam", "payout"]);
const LAYERS = ["crowd-calm", "crowd-worried", "crowd-panic"];
const MUSIC = 0.7;
const VOLUME = 1.25;
/** The browser's limiter quietly adds about 2 dB. This takes it back off. */
const TRIM = 0.74;

class Mixer {
  muted = (() => { try { return localStorage.getItem("bank-run.muted") === "1"; } catch { return false; } })();
  /** Milliseconds from asking for a sound to its first sample, for the report. */
  lag = 0;
  /** The take each animal last used for each word, so a replay can repeat it. */
  heard = new Map<string, number>();
  #c: AudioContext | null = null;
  #bus: Record<"music" | "crowd" | "effects" | "voices", GainNode> | null = null;
  #out: GainNode | null = null;
  #end: AudioNode | null = null;
  #hall: ConvolverNode | null = null;
  #data = new Map<string, Promise<ArrayBuffer>>();
  #ready = new Map<string, { buffer: AudioBuffer; start: number }>();
  #busy = new Map<string, Promise<unknown>>();
  #loops = new Map<string, { source: AudioBufferSourceNode; gain: GainNode }>();
  #last = new Map<string, number>();
  #level = -1;

  /** Fetch early, decode once a tap lets us. Nothing waits on this. */
  preload() {
    const files = [...Object.values(shots).flatMap((s) => s.files), ...Object.values(voices).flatMap((v) => Object.values(v).flat().map((t) => t.file)), ...Object.values(loops).map((l) => l.file)];
    void (async () => {
      for (let i = 0; i < files.length; i += 5) await Promise.all(files.slice(i, i + 5).map((f) => this.#fetch(f).catch(() => {})));
    })();
  }
  #fetch(file: string) {
    let job = this.#data.get(file);
    if (!job) {
      job = fetch(`/sound/${file}`).then((r) => { if (!r.ok) throw new Error(file); return r.arrayBuffer(); });
      job.catch(() => this.#data.delete(file));
      this.#data.set(file, job);
    }
    return job;
  }
  /** Browsers allow sound only from a tap, so call this from one. */
  wake() {
    if (!this.#c) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      // Otherwise the iPhone's silent switch mutes the whole game.
      const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "playback";
      const c = (this.#c = new Context({ latencyHint: "interactive" }));
      const limiter = new DynamicsCompressorNode(c, { threshold: -4, knee: 0, ratio: 20, attack: 0.001, release: 0.12 });
      this.#out = new GainNode(c, { gain: this.muted ? 0 : VOLUME });
      const trim = new GainNode(c, { gain: TRIM });
      this.#out.connect(limiter).connect(trim).connect(c.destination);
      this.#end = trim;
      const bus = (gain: number) => { const g = new GainNode(c, { gain }); g.connect(this.#out!); return g; };
      this.#bus = { music: bus(MUSIC), crowd: bus(0.62), effects: bus(1), voices: bus(1.1) };
      this.#hall = new ConvolverNode(c, { disableNormalization: false });
      const send = new GainNode(c, { gain: 0.16 });
      this.#bus.effects.connect(send);
      this.#bus.voices.connect(send);
      send.connect(this.#hall).connect(this.#out);
      void this.#fetch("hall.mp3").then((d) => c.decodeAudioData(d.slice(0))).then((b) => { this.#hall!.buffer = b; }).catch(() => {});
      for (const f of ["stamp", "coins", "tick", "bell", "slam", "paper-slap", "thump"].flatMap((n) => shots[n]?.files ?? [])) void this.#decode(f);
      void Promise.all(Object.values(loops).map((l) => this.#decode(l.file)));
      void (async () => { for (const f of [...Object.values(shots).flatMap((s) => s.files), ...Object.values(voices).flatMap((v) => Object.values(v).flat().map((t) => t.file))]) await this.#decode(f); })();
    }
    void this.#c.resume();
  }
  /** Nobody wants a tick from a tab they cannot see. */
  hush(hidden: boolean) {
    void (hidden ? this.#c?.suspend() : this.#c?.resume());
  }
  #decode(file: string) {
    let job = this.#busy.get(file);
    if (!job) {
      job = this.#fetch(file).then((d) => this.#c!.decodeAudioData(d.slice(0))).then((buffer) => {
        // MP3 adds a few milliseconds of silence. Start where the sound does.
        const x = buffer.getChannelData(0);
        let peak = 0;
        const probe = Math.min(x.length, buffer.sampleRate * 0.4);
        for (let i = 0; i < probe; i++) peak = Math.max(peak, Math.abs(x[i]));
        let i = 0;
        while (i < probe && Math.abs(x[i]) < peak * 0.04) i++;
        this.#ready.set(file, { buffer, start: Math.max(0, i / buffer.sampleRate - 0.002) });
      }).catch(() => this.#busy.delete(file));
      this.#busy.set(file, job);
    }
    return job;
  }
  /** Rotate takes, never the same one twice running. */
  #pick(key: string, n: number) {
    const last = this.#last.get(key) ?? -1;
    let i = Math.floor(Math.random() * n);
    if (n > 1 && i === last) i = (i + 1) % n;
    this.#last.set(key, i);
    return i;
  }
  #start(file: string, bus: "effects" | "voices", gain: number, rate: number, delay: number, muffled = false) {
    const [c, got] = [this.#c, this.#ready.get(file)];
    if (!c || c.state !== "running" || !got) return null;
    const source = new AudioBufferSourceNode(c, { buffer: got.buffer, playbackRate: rate });
    const g = new GainNode(c, { gain });
    source.connect(g);
    if (muffled) g.connect(new BiquadFilterNode(c, { type: "lowpass", frequency: 520 })).connect(this.#bus![bus]);
    else g.connect(this.#bus![bus]);
    source.start(c.currentTime + delay, got.start);
    this.lag = Math.round((c.baseLatency + (c.outputLatency || 0)) * 1000);
    return source;
  }
  play(name: ShotName, { take, gain = 1, delay = 0, muffled = false }: { take?: number; gain?: number; delay?: number; muffled?: boolean } = {}) {
    const s = shots[name];
    if (!s?.files.length) return;
    const i = take !== undefined ? Math.min(take, s.files.length - 1) : this.#pick(name, s.files.length);
    this.#start(s.files[i], "effects", s.gain * gain, FIXED.has(name) ? 1 : 0.97 + Math.random() * 0.06, delay, muffled);
  }
  /** One call from one animal. The clip depends on who speaks and which word,
   *  never on whether it is true. Pass `take` to hear the same call again. */
  voice(who: Who, word: Word, { take, rate = 1, gain = 1, muffled = false }: { take?: number; rate?: number; gain?: number; muffled?: boolean } = {}) {
    const takes = voices[who]?.[word] ?? [];
    const i = takes.length ? take ?? this.#pick(`${who}.${word}`, takes.length) : -1;
    const t = takes[i];
    if (word !== "trapped" && take === undefined && i >= 0) this.heard.set(`${who}.${word === "run"}`, i);
    if (t && this.#start(t.file, "voices", gain, rate, 0, muffled)) this.#duck(t.length / rate);
    const beats = t?.beats.length ? t.beats : word === "safe" ? [0, 0.34] : [0];
    return { take: i, beats: beats.map((b) => b / rate), length: (t?.length ?? 0.8) / rate };
  }
  #duck(seconds: number) {
    if (!this.#c) return;
    const [now, g] = [this.#c.currentTime, this.#bus!.music.gain];
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0.22, now, 0.02);
    g.setTargetAtTime(MUSIC, now + seconds, 0.25);
  }

  // ----------------------------------------------------------------- beds

  #loop(name: string, bus: "music" | "crowd") {
    const have = this.#loops.get(name);
    if (have) return have;
    const [c, l] = [this.#c, loops[name]];
    const got = l && this.#ready.get(l.file);
    if (!c || !got) return null;
    const source = new AudioBufferSourceNode(c, { buffer: got.buffer, loop: true, loopStart: l.loopStart, loopEnd: l.loopStart + l.loopLength });
    const gain = new GainNode(c, { gain: 0 });
    source.connect(gain).connect(this.#bus![bus]);
    source.start(c.currentTime, l.loopStart);
    const made = { source, gain };
    this.#loops.set(name, made);
    return made;
  }
  /** The gramophone. `hurry` runs 0 to 1 over a round and adds a tenth to its speed. */
  music(on: boolean, hurry = 0) {
    if (!this.#c || (!on && !this.#loops.has("music"))) return;
    const m = this.#loop("music", "music");
    if (!m) return;
    m.gain.gain.setTargetAtTime(on ? loops.music.gain : 0, this.#c.currentTime, on ? 0.6 : 0.15);
    m.source.playbackRate.setTargetAtTime(1 + 0.1 * Math.min(1, hurry), this.#c.currentTime, 1.5);
  }
  /** Three crowds, one on top of another. -1 is silence. */
  crowd(level: number) {
    if (!this.#c || (level === this.#level && level < 0)) return;
    this.#level = level;
    const mix = level < 0 ? [0, 0, 0] : [[1, 0, 0], [0.45, 1, 0], [0.2, 0.7, 1]][Math.min(2, level)];
    LAYERS.forEach((name, i) => {
      if (mix[i] || this.#loops.has(name)) this.#loop(name, "crowd")?.gain.gain.setTargetAtTime(mix[i] * loops[name].gain, this.#c!.currentTime, 0.35);
    });
    if (level >= 0 || this.#loops.has("hens-under")) this.#loop("hens-under", "crowd")?.gain.gain.setTargetAtTime([0, 0.25, 0.5, 0.85][level + 1] * (loops["hens-under"]?.gain ?? 1), this.#c.currentTime, 0.35);
  }
  /** The doors: everything stops. The record grinds down, then there is nothing. */
  cut() {
    const c = this.#c;
    if (!c) return;
    const now = c.currentTime;
    for (const [name, l] of this.#loops) {
      l.gain.gain.cancelScheduledValues(now);
      if (name === "music") {
        l.source.playbackRate.cancelScheduledValues(now);
        l.source.playbackRate.setValueAtTime(l.source.playbackRate.value, now);
        l.source.playbackRate.linearRampToValueAtTime(0.05, now + 0.55);
        l.gain.gain.setValueAtTime(l.gain.gain.value, now);
        l.gain.gain.linearRampToValueAtTime(0, now + 0.55);
        l.source.stop(now + 0.6);
      } else {
        l.gain.gain.setTargetAtTime(0, now, 0.008);
        l.source.stop(now + 0.1);
      }
    }
    this.#loops.clear();
    this.#level = -1;
  }
  /** The people left inside, heard through the doors. */
  trappedCrowd(on: boolean) {
    const c = this.#c;
    if (!c) return;
    if (!on) return void this.#loops.get("trapped")?.gain.gain.setTargetAtTime(0, c.currentTime, 0.4);
    const l = loops["crowd-panic"];
    const got = l && this.#ready.get(l.file);
    if (!got || this.#loops.has("trapped")) return;
    const source = new AudioBufferSourceNode(c, { buffer: got.buffer, loop: true, loopStart: l.loopStart, loopEnd: l.loopStart + l.loopLength });
    const gain = new GainNode(c, { gain: 0 });
    source.connect(new BiquadFilterNode(c, { type: "lowpass", frequency: 420 })).connect(gain).connect(this.#bus!.crowd);
    gain.gain.setTargetAtTime(0.9, c.currentTime, 0.2);
    source.start();
    this.#loops.set("trapped", { source, gain });
  }
  /** What the speakers get, as a stream, to record and measure the real mix. */
  tap(): MediaStream {
    const d = new MediaStreamAudioDestinationNode(this.#c!);
    this.#end!.connect(d);
    return d.stream;
  }
  mute(muted: boolean) {
    this.muted = muted;
    try { localStorage.setItem("bank-run.muted", muted ? "1" : "0"); } catch { /* private mode */ }
    if (this.#c && this.#out) this.#out.gain.setTargetAtTime(muted ? 0 : VOLUME, this.#c.currentTime, 0.015);
  }
}
export const sound = new Mixer();
