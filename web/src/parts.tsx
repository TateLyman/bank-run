// Small pieces used on more than one screen.
import { useEffect, useRef, useState } from "react";
import type { Mood, Person } from "./cast.ts";
import { svg } from "./cast.ts";
import { PROGRAM } from "./chain.ts";
import type { Game } from "./game.ts";

export const REPO = "https://github.com/TateLyman/bank-run";
export const explorer = (kind: "tx" | "address", what: string) => `https://explorer.solana.com/${kind}/${what}?cluster=devnet`;
export const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const Portrait = ({ who, mood, className = "" }: { who: Person; mood: Mood; className?: string }) => (
  <span className={`portrait ${className}`} dangerouslySetInnerHTML={{ __html: svg(who, mood) }} />
);

/** Re-render on every frame and hand back the time. */
export function useFrame(on = true): number {
  const [now, set] = useState(() => performance.now());
  useEffect(() => {
    if (!on) return;
    let id = requestAnimationFrame(function step(t) {
      set(t);
      id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [on]);
  return now;
}

/** Wood-type numerals in equal widths, so a running number does not wobble. */
export const Digits = ({ children }: { children: string }) => (
  <span className="digits" aria-label={children}>
    {[...children].map((c, i) => <i key={children.length - i} className={/\d/.test(c) ? "" : "thin"} aria-hidden>{c}</i>)}
  </span>
);

/** One card of the split-flap board. */
export function Flap({ value, small = false }: { value: string; small?: boolean }) {
  const last = useRef(value);
  const old = last.current;
  useEffect(() => { last.current = value; }, [value]);
  return (
    <span className={`flap ${small ? "small" : ""}`} aria-label={value}>
      <b className="top"><i>{value}</i></b>
      <b className="bottom"><i>{old}</i></b>
      {old !== value && <><b key={`a${value}`} className="top fall"><i>{old}</i></b><b key={`b${value}`} className="bottom rise"><i>{value}</i></b></>}
    </span>
  );
}

export function Proof({ game }: { game: Game }) {
  const { took, txs, record } = game;
  const rows: [string, React.ReactNode][] = [];
  const link = (sig: string, text: string) => <a href={explorer("tx", sig)} target="_blank" rel="noreferrer">{text}</a>;
  if (txs.stake) rows.push(["Stakes locked on Solana", <>{link(txs.stake, "transaction")}{took.stake ? ` in ${(took.stake / 1000).toFixed(1)} s` : ""}</>]);
  if (took.deal) rows.push(["Books sealed and drawers asked for", `on the private rollup in ${(took.deal / 1000).toFixed(1)} s`]);
  if (took.withdraw) rows.push(["Your withdrawal confirmed", `in ${took.withdraw} ms, there and back`]);
  if (record) rows.push(["Winnings paid on Solana", link(record.signature, "transaction")]);
  rows.push(["Program", <a href={explorer("address", PROGRAM.toBase58())} target="_blank" rel="noreferrer">{PROGRAM.toBase58().slice(0, 6)}…</a>]);
  return (
    <dl className="proof">
      {rows.map(([what, how]) => <div key={what}><dt>{what}</dt><dd>{how}</dd></div>)}
    </dl>
  );
}

export const Fine = () => (
  <p className="fine">
    Solana devnet. Play money only, worth nothing. <a href={REPO} target="_blank" rel="noreferrer">Code</a>
  </p>
);
