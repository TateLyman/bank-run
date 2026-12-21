// The round itself. Three things matter here: your shares, the last statement,
// and the button.
import { useEffect, useMemo, useRef, useState } from "react";
import { castFor } from "./cast.ts";
import type { Mood } from "./cast.ts";
import { NEVER, SEATS } from "./chain.ts";
import type { Game } from "./game.ts";
import { store } from "./game.ts";
import { Digits, Flap, Portrait, useFrame } from "./parts.tsx";
import { sound } from "./sound.ts";

/** What the payout splits by: seconds to the fourth power, scaled to read well. */
export const shares = (slots: number) => Math.max(0, slots / 100) ** 4 / 100;

/** Chance of each total for `n` drawers of 0 to 20. */
function totals(n: number): number[] {
  let odds = [1];
  for (let k = 0; k < n; k++) {
    const next = Array(odds.length + 20).fill(0);
    odds.forEach((p, s) => { for (let d = 0; d <= 20; d++) next[s + d] += p / 21; });
    odds = next;
  }
  return odds;
}

/** How much cash has burnt for certain, against where it could run out. */
function Gauge({ burnt, drawer }: { burnt: number; drawer: number | null }) {
  const hump = useMemo(() => {
    const odds = drawer === null ? totals(6) : [...Array(drawer).fill(0), ...totals(5)];
    const top = Math.max(...odds);
    return `M0 34 ${odds.map((p, s) => `L${s * 3} ${(34 - (p / top) * 27).toFixed(1)}`).join(" ")} L${(odds.length - 1) * 3} 34z`;
  }, [drawer]);
  const x = Math.min(burnt, 120) * 3;
  return (
    <figure className="gauge" aria-label={`At least ${Math.floor(burnt)} seconds of cash have burnt`}>
      <svg viewBox="0 0 360 48" preserveAspectRatio="none">
        <clipPath id="burnt"><rect x="0" y="0" width={x} height="34" /></clipPath>
        <path d={hump} className="hump" />
        <path d={hump} className="hump hot" clipPath="url(#burnt)" />
        <path d="M0 34h360" className="rule" />
        {[0, 20, 40, 60, 80, 100, 120].map((s) => <path key={s} d={`M${Math.min(s * 3, 359)} 34v5`} className="rule" />)}
        <path d={`M${x} 2v36`} className="needle" />
      </svg>
      <figcaption><span>Cash burnt: at least <b>{Math.floor(burnt)} s</b></span><span>it runs dry in here somewhere</span></figcaption>
    </figure>
  );
}

const Clock = ({ s }: { s: number }) => (
  <div className="clock">
    <svg viewBox="0 0 80 80" aria-hidden>
      <circle cx="40" cy="40" r="37" className="rim" /><circle cx="40" cy="40" r="31" className="dial" />
      {Array.from({ length: 12 }, (_, i) => <path key={i} d="M40 12v5" transform={`rotate(${i * 30} 40 40)`} className="mark" />)}
      <path d="M40 45V16" className="hand" transform={`rotate(${Math.floor(Math.max(0, s)) * 6} 40 40)`} /><circle cx="40" cy="40" r="3" className="pin" />
    </svg>
    <b>{Math.max(0, Math.floor(s))} s</b>
  </div>
);

export function Play({ game }: { game: Game }) {
  useFrame();
  const { round, mine, seat, players } = game;
  const slot = game.now();
  const s = slot / 100;
  const cast = useMemo(() => castFor(game.id!, seat), [game.id, seat]);
  const [bubbles, setBubbles] = useState<Record<number, { run: boolean; at: number; key: number }>>({});
  const newcomer = useMemo(() => Number(store.get("rounds") ?? 0) < 2, []);
  const second = useRef(-9);
  const flash = useRef(0);

  const shown = round && round.posted ? round.statements[round.posted - 1] : 0;
  const out = mine && mine.exit !== NEVER ? mine.exit : null;
  const drawer = mine?.dealt ? mine.drawer : null;
  const burnt = Math.max(0, s) + shown * 5;
  const open = slot >= 0;

  useEffect(() => game.listen((e) => {
    if (e.kind === "shout") {
      sound.play("shout", e.run ? 1 : 0);
      setBubbles((b) => ({ ...b, [e.seat]: { run: e.run, at: performance.now(), key: Math.random() } }));
    }
    if (e.kind === "statement") { sound.play("flap"); flash.current = performance.now(); }
    if (e.kind === "out") sound.play("bell");
    if (e.kind === "shut") sound.murmur(0);
  }), [game]);
  useEffect(() => () => sound.murmur(0), []);

  // The clock ticks once a second, twice as fast once the end is likely near.
  const beat = Math.floor(burnt > 45 ? s * 2 : s);
  if (beat !== second.current && s > -3.2) {
    second.current = beat;
    queueMicrotask(() => { sound.play("tick", ((beat % 2) + 2) % 2); sound.murmur(open ? Math.min(1, 0.12 + burnt / 75) : 0.05); });
  }

  const nerves: Mood = burnt > 55 ? "panic" : burnt > 28 ? "uneasy" : "calm";
  const next = 5 - (((s % 5) + 5) % 5);
  const pressed = game.pressed !== null;
  const mood = (i: number): Mood => {
    const b = bubbles[i];
    if (b && performance.now() - b.at < 1500) return "shout";
    return i === seat && out !== null ? "smug" : nerves;
  };
  const press = () => { if (open && !pressed && seat >= 0) { sound.play("press"); navigator.vibrate?.(30); void game.withdraw(); } };

  return (
    <main className={`play ${burnt > 55 ? "hot" : ""} ${out !== null ? "safe" : ""}`} style={{ "--heat": Math.min(1, Math.max(0, (burnt - 20) / 60)) } as React.CSSProperties}>
      <section className={`board ${performance.now() - flash.current < 900 ? "new" : ""}`} aria-live="polite">
        <Clock s={s} />
        <div className="gone"><span>Have left</span><Flap value={round?.posted ? String(shown) : "0"} /></div>
        <div className="past">
          <span>Statements</span>
          <ol>{Array.from({ length: Math.min(4, Math.max(3, (round?.posted ?? 0) + 1)) }, (_, k) => {
            const from = Math.max(0, (round?.posted ?? 0) - 3) + k;
            const has = from < (round?.posted ?? 0);
            return <li key={from} className={has ? "" : "due"}><small>{(from + 1) * 5}s</small><b>{has ? round!.statements[from] : "·"}</b></li>;
          })}</ol>
          <div className="next"><i style={{ width: `${open ? (1 - next / 5) * 100 : 0}%` }} /></div>
        </div>
      </section>

      <section className="queue">
        {cast.map((c, i) => {
          const b = bubbles[i];
          return (
            <figure key={i} className={i === seat ? "me" : ""}>
              {b && performance.now() - b.at < 3800 && <q key={b.key} className={b.run ? "run" : "calm"}>{b.run ? "RUN!" : "SAFE"}</q>}
              <Portrait who={c} mood={mood(i)} />
              <figcaption>{i === seat ? "You" : c.first}<small>{i === seat ? (out !== null ? "outside" : "inside") : i < players.length ? "human" : "NPC"}</small></figcaption>
            </figure>
          );
        })}
      </section>

      <Gauge burnt={burnt} drawer={drawer} />

      <section className="mine">
        <div className={`drawer ${drawer === null ? "" : "open"}`}>
          <div className="inside"><b>{drawer ?? "?"}</b><small>of 20 s</small></div>
          <span>Your drawer</span>
        </div>
        <div className="shares">
          <span>{out !== null ? "Shares locked" : "Your shares"}</span>
          <strong><Digits>{Math.floor(shares(out ?? slot)).toLocaleString("en-US")}</Digits></strong>
          <small>{out !== null ? `Out at ${(out / 100).toFixed(2)} s` : open ? `+${Math.round(shares(slot + 50) - shares(slot - 50)).toLocaleString("en-US")} a second` : "of the $600 pot"}</small>
        </div>
      </section>

      <p className="coach" key={coach(game, s, shown, newcomer)}>{coach(game, s, shown, newcomer)}</p>

      <div className="shouts">
        <button className="paper" disabled={!open || game.shouted >= 3 || seat < 0} onClick={() => void game.shout(false)}>Shout <b className="say calm">SAFE</b></button>
        <button className="paper" disabled={!open || game.shouted >= 3 || seat < 0} onClick={() => void game.shout(true)}>Shout <b className="say run">RUN</b></button>
        <small>{seat < 0 ? "Watching" : game.shouted >= 3 ? "No voice left" : `${3 - game.shouted} left`}</small>
      </div>

      {seat < 0 ? <p className="receipt">You are watching this round.</p> : out !== null ? (
        <p className="receipt"><b>You are out</b><span>{game.took.withdraw ? `Confirmed in ${game.took.withdraw} ms. ` : ""}Nobody inside can tell.</span></p>
      ) : (
        <button className="brass withdraw" disabled={!open || pressed} onPointerDown={press} onClick={press}>
          {!open ? `Doors open in ${Math.ceil(-s)}` : pressed ? (mine?.late ? "Too late" : "Withdrawing…") : "Withdraw"}
        </button>
      )}
    </main>
  );
}

/** One line of help at a time, tied to what just happened. */
function coach(game: Game, s: number, shown: number, newcomer: boolean): string {
  const { round, mine } = game;
  const left = SEATS - 1;
  if (game.seat < 0) return "Every exit burns 5 more seconds of cash.";
  if (mine && mine.exit !== NEVER) return "Anyone still inside when the doors shut pays you. Tell them it's SAFE.";
  if (s < 0) return mine?.dealt ? `Your drawer holds ${mine.drawer} seconds of cash. The other five are hidden.` : "Six drawers of cash. You will see inside one.";
  if (s < 5) return "The $600 pot is split by shares. Yours grow faster the longer you stay.";
  const said = round?.said ?? 0;
  const last = said ? round!.shouts[said - 1] : null;
  if (last && s * 100 - last.slot < 350 && last.seat !== game.seat) return newcomer || said < 2 ? "Anyone can shout. Anyone can lie." : "True? Or a push?";
  if (shown > 0) return `${shown} of the others ${shown > 1 ? "have" : "has"} left. That burnt ${shown * 5} seconds of cash.`.replace("5 of the others have", "All 5 others have");
  if (s < 10) return `Nobody had left by the last statement. Each of the ${left} others could go at any time.`;
  if (s < 16) return "When the cash runs out the doors shut, and anyone inside loses it all.";
  return "Every exit burns 5 more seconds of cash. Leave before it runs out.";
}
