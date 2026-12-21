// Small pieces used on more than one screen.
import { useLayoutEffect, useRef, useState } from "react";
import { PROGRAM } from "./chain.ts";
import type { Game } from "./game.ts";
import { room } from "./scenes.ts";
import { calmer, stage } from "./stage.ts";
import type { Plan } from "./scenes.ts";
import type { Paper } from "./puppets.ts";
import { sound } from "./sound.ts";

export const REPO = "https://github.com/TateLyman/bank-run";
export const explorer = (kind: "tx" | "address", what: string) => `https://explorer.solana.com/${kind}/${what}?cluster=devnet`;
export const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Set the stage for a screen. */
export function useScene(plan: () => Plan, paper: Paper | null, deps: unknown[]) {
  useLayoutEffect(() => {
    if (paper) stage.setPaper(paper);
    stage.scene(plan, room);
  }, deps);
}

/** Words that land one at a time, each on its beat. */
export const Slam = ({ words, beats, className = "" }: { words: string; beats: number[]; className?: string }) => (
  <span className={`slam ${className}`} aria-label={words}>
    {words.split(" ").map((w, i) => <span key={i} aria-hidden style={{ animationDelay: `${beats[Math.min(i, beats.length - 1)] * 1000}ms` }}>{w}{" "}</span>)}
  </span>
);

export function SoundSwitch() {
  const [muted, set] = useState(sound.muted);
  return <button className="switch" aria-pressed={!muted} onClick={() => { sound.wake(); sound.mute(!muted); set(!muted); }}>{muted ? "Sound off" : "Sound on"}</button>;
}

export function Proof({ game }: { game: Game }) {
  const { took, txs, record } = game;
  const rows: [string, React.ReactNode][] = [];
  const link = (sig: string, text: string) => <a href={explorer("tx", sig)} target="_blank" rel="noreferrer">{text}</a>;
  if (txs.stake) rows.push(["Stakes locked on Solana", <>{link(txs.stake, "transaction")}{took.stake ? ` in ${(took.stake / 1000).toFixed(1)} s` : ""}</>]);
  if (took.deal) rows.push(["Books sealed on the private rollup", `in ${(took.deal / 1000).toFixed(1)} s`]);
  if (took.withdraw) rows.push(["Your withdrawal confirmed", `in ${took.withdraw} ms, there and back`]);
  if (record) rows.push(["Winnings paid on Solana", link(record.signature, "transaction")]);
  rows.push(["Program on devnet", <a href={explorer("address", PROGRAM.toBase58())} target="_blank" rel="noreferrer">{PROGRAM.toBase58().slice(0, 6)}…</a>]);
  return <dl className="proof">{rows.map(([what, how]) => <div key={what}><dt>{what}</dt><dd>{how}</dd></div>)}</dl>;
}

/** Text rewritten on every frame without waking React, set as large as it fits. */
export function Live({ read, className, max = 400, tall = 1 }: { read: () => string; className?: string; max?: number; tall?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const latest = useRef(read);
  latest.current = read;
  useLayoutEffect(() => {
    const el = ref.current!;
    let [id, was, length, width] = [0, "", 0, 0];
    const step = () => {
      const text = latest.current();
      // Every digit gets the same width, so the number never shivers.
      if (text !== was) {
        if (text.length !== was.length) el.replaceChildren(...[...text].map((ch) => Object.assign(document.createElement(/\d/.test(ch) ? "i" : "span"), { textContent: ch })));
        else [...text].forEach((ch, i) => { if (ch !== was[i]) el.children[i].textContent = ch; });
        was = text;
      }
      if (text.length !== length || innerWidth !== width) {
        [length, width] = [text.length, innerWidth];
        const box = getComputedStyle(el.parentElement!);
        const room = el.parentElement!.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight);
        el.style.fontSize = "100px";
        el.style.fontSize = `${Math.floor(Math.min(max, innerHeight * 0.2 * tall, (room / el.offsetWidth) * 100))}px`;
      }
      id = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(id);
  }, []);
  return <span ref={ref} className={className} />;
}

/** The whole page jumps six pixels, once. */
export function jolt() {
  const sheet = document.querySelector<HTMLElement>(".sheet");
  if (!sheet || calmer()) return;
  // Plain steps on purpose. A Web Animation started in the frame the paper
  // changes makes Chrome keep the old colours for everything inside it.
  ["translate(-4px, -5px)", "translate(3px, 4px)", ""].forEach((t, i) => setTimeout(() => { sheet.style.transform = t; }, i * 57));
}

/** What the paper should be, from facts everyone has: the clock and the count. */
export const burntAt = (seconds: number, left: number) => seconds + 5 * left;
export const paperFor = (burnt: number): "calm" | "worried" | "panic" => (burnt >= 42 ? "panic" : burnt >= 25 ? "worried" : "calm");
export const LEVEL = { calm: 0, worried: 1, panic: 2, shut: -1 } as const;
