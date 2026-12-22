// The round itself. Three things matter: your share, the last count, the button.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { NEVER, SEATS } from "./chain.ts";
import type { Game } from "./game.ts";
import { store } from "./game.ts";
import { LEVEL, Live, Slam, SoundSwitch, burntAt, jolt, paperFor, useScene } from "./parts.tsx";
import { queue } from "./scenes.ts";
import { sound } from "./sound.ts";
import { calmer, stage } from "./stage.ts";
import { NUMBER, cap, castFor, many, nameOf, quick } from "./story.ts";
import USUAL from "./usual.json";

/** What the payout splits by: seconds to the fourth power, scaled to read well. */
export const shares = (slots: number) => Math.max(0, slots / 100) ** 4 / 100;

/** What that has usually paid, in the simulator's rounds, going by the clock and
 *  the last count alone. Nothing here knows anything about this round. */
const usual = (slots: number, shown: number): number | null => USUAL[Math.floor(slots / 100) - 1]?.[shown] ?? null;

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

/** Where the cash may run out, one line for each second, and what has burnt. */
function Fuse({ read, drawer }: { read: () => number; drawer: number | null }) {
  const ref = useRef<HTMLElement>(null);
  const lines = useMemo(() => {
    const odds = drawer === null ? totals(6) : [...Array(drawer).fill(0), ...totals(5)];
    const top = Math.max(...odds);
    return odds.map((p, s) => (p / top > 0.012 ? `M${s} 40V${(38 - (p / top) * 36).toFixed(1)}` : "")).join("");
  }, [drawer]);
  useEffect(() => {
    let id = requestAnimationFrame(function step() {
      if (ref.current) ref.current.style.transform = `scaleX(${Math.min(1, Math.max(0, read()) / 120).toFixed(4)})`;
      id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [read]);
  return (
    <div className="fuse" aria-hidden>
      <svg viewBox="0 0 120 40" preserveAspectRatio="none"><path d={lines} vectorEffect="non-scaling-stroke" /></svg>
      <i ref={ref} />
    </div>
  );
}

type Cry = { seat: number; run: boolean; beats: number[]; key: number; x: number };

export function Play({ game }: { game: Game }) {
  const { round, mine, seat, players } = game;
  const cast = useMemo(() => castFor(game.id!), [game.id]);
  const [cry, setCry] = useState<Cry | null>(null);
  const [told, setTold] = useState<Told>(null);
  const newcomer = useMemo(() => Number(store.get("rounds") ?? 0) < 2, []);
  const [second, setSecond] = useState(() => Math.floor(game.now() / 100));
  const shown = round?.posted ? round.statements[round.posted - 1] : 0;
  const out = mine && mine.exit !== NEVER ? mine.exit : null;
  const drawer = mine?.dealt ? mine.drawer : null;
  const open = second >= 0;
  // Long enough to read it. For the first two seconds there is nothing else to see.
  const look = drawer !== null && second < 2 && out === null;
  const facts = useRef({ shown, out });
  facts.current = { shown, out };

  useScene(queue(cast[Math.max(0, seat)]), paperFor(burntAt((round?.posted ?? 0) * 5, shown)), [game.id]);
  // The words above change size as the doors open. Nobody's hat may hide them.
  useLayoutEffect(() => stage.refit(), [open, look]);

  // The bank's clock, once a second: one tick, closer and harder as it goes.
  useEffect(() => {
    let last = -9;
    const id = setInterval(() => {
      const s = Math.floor(game.now() / 100);
      if (s === last) return;
      last = s;
      setSecond(s);
      const burnt = burntAt(s, facts.current.shown);
      if (s === 0) sound.play("creak");
      if (s >= -3) sound.play("tick", { gain: 0.45 + Math.min(1, Math.max(0, burnt) / 60) * 0.75 });
      sound.music(true, s / 50);
      sound.crowd(LEVEL[stage.paper]);
      stage.nerve = Math.min(1, Math.max(0, burnt - 12) / 40);
    }, 30);
    return () => clearInterval(id);
  }, [game]);

  const say = (who: number, run: boolean) => {
    const { beats, length } = sound.voice(cast[who], run ? "run" : "safe");
    if (!calmer()) stage.cry(cast[who], beats, length, run);
    const x = (stage.of(cast[who])[0]?.x ?? stage.w / 2) / stage.w;
    setCry({ seat: who, run, beats, key: performance.now(), x });
  };
  useEffect(() => {
    if (!cry) return;
    const id = setTimeout(() => setCry(null), 2100);
    return () => clearTimeout(id);
  }, [cry]);

  // Three things land together: the paper, the number, and every head.
  useEffect(() => game.listen((e) => {
    if (e.kind === "statement") {
      const strain = stage.setPaper(paperFor(burntAt((game.round?.posted ?? 0) * 5, e.exits))) && stage.paper === "panic";
      stage.allTurn();
      jolt();
      // Well under the slam, which has to be the loudest thing in the round.
      sound.play("paper-slap", { gain: 0.55 });
      sound.play("thump", { gain: 0.55 });
      if (strain) sound.play("creak", { delay: 0.25 });
      sound.play("bell", { delay: 0.05 });
      sound.crowd(LEVEL[stage.paper]);
    }
    if (e.kind === "shout" && e.seat !== game.seat) say(e.seat, e.run);
    if (e.kind === "out") stage.bolt(cast[game.seat], stage.of(cast[game.seat])[0]?.x > stage.w * 0.6 ? 1 : -1);
  }), [game, cast]);
  // Come back after a reload already outside.
  useEffect(() => { if (out !== null && game.pressed === null) stage.of(cast[seat]).forEach((p) => (p.on = false)); }, []);

  const pressed = game.pressed !== null;
  const press = () => {
    if (!open || pressed || seat < 0) return;
    sound.wake();
    sound.play("stamp");
    sound.play("coins", { delay: 0.04 });
    navigator.vibrate?.(30);
    void game.withdraw();
  };
  const shout = (run: boolean) => {
    if (!open || seat < 0 || game.shouted >= 3) return;
    sound.wake();
    say(seat, run);
    setTold({ run, at: performance.now() });
    void game.shout(run);
  };
  const burnt = useMemo(() => () => burntAt(Math.max(0, game.now() / 100), facts.current.shown), [game]);

  const others = SEATS - 1;
  // How many times running the bank has said the same.
  const same = round ? round.statements.slice(0, round.posted).reverse().findIndex((n) => n !== shown) : 0;
  const times = same < 0 ? round!.posted : same;
  // Until the bank counts again, its last count is older than your exit.
  const count = !open ? (seat < 0 ? "They are looking" : "Take a look in your drawer")
    : out !== null && (round?.posted ?? 0) * 500 <= out ? "You have left"
    : !round?.posted ? "The doors are open"
    : out === null && shown === others && seat >= 0 ? "You are the last one"
    : out !== null && shown === 1 ? times < 2 ? "Only you have left" : "Still only you"
    : times < 2 ? `${NUMBER[shown]} ${shown > 1 ? "have" : "has"} left`
    : shown ? `Still only ${NUMBER[shown].toLowerCase()}`
    : ["Still nobody", "Nobody yet", "Nobody. Odd", "Still nobody"][(times - 2) % 4];
  const left = 3 - game.shouted;
  const atExit = out === null ? 0 : Math.floor(out / 500);
  const paid = out === null ? usual(second * 100, shown) : usual(out, atExit ? round?.statements[atExit - 1] ?? 0 : 0);
  // The first seconds are worth nothing yet, and saying so only sounds like a loss.
  const pays = paid !== null && (paid >= 5 || out !== null) ? paid : null;

  return (
    <main className={`hero play ${seat < 0 ? "watching" : out !== null ? "outside" : ""}`}>
      <header data-above>
        <Fuse read={burnt} drawer={drawer} />
        <div className="row" data-ceiling>
          <p>{open ? <>At least <b>{Math.max(0, Math.floor(burnt()))} s</b> of cash burnt</> : <>Doors open in <b>{-second}</b></>}</p>
          <SoundSwitch />
        </div>
        {!look ? <>
          <h1 className="count" key={`${round?.posted}${open}${out}`}><span role="status">{count}.</span></h1>
          <p className="share"><Live read={() => Math.floor(shares(facts.current.out ?? (game.stuck ? null : game.pressed) ?? game.now())).toLocaleString("en-US")} say={Math.floor(shares(out ?? second * 100)).toLocaleString("en-US")} className="big" /></p>
          <p className="what">{seat < 0 ? "shares, if you were inside" : out !== null ? `shares, kept at ${(out / 100).toFixed(2)}\u00a0s.${pays === null ? "" : ` Usually $${pays}.`}` : pays === null ? "shares of the $600, if you leave now" : `shares. Leaving now usually pays $${pays}.`}</p>
        </> : (
          <div className="slip" role="status">
            <p>In your drawer</p>
            <h1>{drawer} s</h1>
            <p>of cash. Only you can see this.</p>
          </div>
        )}
        <div className="voice">
          {cry ? (
            <p key={cry.key} style={{ "--x": cry.x } as React.CSSProperties} className={cry.run ? "run" : ""}>
              <Slam words={cry.run ? "Run!" : "It’s safe!"} beats={cry.beats} />
              <small>{cry.seat === seat ? "You" : `${cap(nameOf(cast[cry.seat]))}${cry.seat < players.length ? "" : many(cast[cry.seat]) ? ", NPCs" : ", an NPC"}`}</small>
            </p>
          ) : <p className="coach">{game.stuck && out === null ? "Your withdrawal has not got through. Still trying. You are inside until it does." : game.heard && performance.now() - game.heard > 3000 ? "The line has gone dead. Still trying. Your money stays where it is." : coach(game, second, shown, newcomer, told)}</p>}
        </div>
      </header>
      <div className="ink" data-below>
        {seat < 0 ? <><p className="under loud">You are a stranger here.</p><Peek game={game} big /></> : <>
          {out !== null && <div className="loud"><p className="under">You are out.{game.took.withdraw ? ` It took ${quick(game.took.withdraw)}.` : ""} Nobody inside can tell.</p><div className="top"><Peek game={game} /><button className="switch" onClick={game.leave}>Go home</button></div></div>}
          {open && !look && drawer !== null && <p className="stub">Your drawer<b>{drawer} s</b></p>}
          <div className={left < 1 ? "shouts hoarse" : "shouts"}>
            <button disabled={!open || left < 1} onClick={() => shout(false)}>It’s safe!</button>
            <button disabled={!open || left < 1} onClick={() => shout(true)}>Run!</button>
            <p>{left} left</p>
          </div>
          {out === null && <button className="go withdraw" disabled={!open || pressed} onPointerDown={press} onClick={press}>{!open ? "Wait" : pressed ? (mine?.late ? "Too late" : "Hold on") : "Withdraw"}</button>}
        </>}
      </div>
    </main>
  );
}

/** A real request for the sealed books, and the rollup's real answer. */
function Peek({ game, big = false }: { game: Game; big?: boolean }) {
  const [said, setSaid] = useState<[string, string] | null>(null);
  const [asking, setAsking] = useState(false);
  const ask = async () => {
    setAsking(true);
    const got = await game.peek().catch(() => null);
    setAsking(false);
    sound.play("knocks", { gain: 0.5 });
    setSaid(!got ? ["Nothing.", "It did not even answer. Try again."]
      : got.rollup ? ["Open!", "It let you in. That should not happen. Please tell us."]
      : got.solana ? ["null", "That is all MagicBlock’s private rollup will say."]
      : ["Closed.", "The books have already gone home."]);
  };
  if (said && !asking) return <button className={big ? "answer big-answer" : "answer"} onClick={ask}><b>{said[0]}</b><span role="status">{said[1]}</span></button>;
  return <button className={big ? "go" : "peek"} disabled={asking} onClick={ask}>{asking ? "Asking" : big ? "Read the books" : "Try to read the books"}</button>;
}

type Told = { run: boolean; at: number } | null;
/** One line of help at a time, tied to what just happened. */
function coach(game: Game, s: number, shown: number, newcomer: boolean, told: Told): string {
  const { mine } = game;
  // The rule is public, so this gives nothing away: it says who listens, not who is left.
  if (told && performance.now() - told.at < 6500 && game.players.length < SEATS) return told.run ? "The NPCs believe you. They will leave about 2\u00a0s sooner." : "The NPCs believe you. They will stay about 2\u00a0s longer.";
  if (game.seat < 0) return "Six depositors, one secret pile of cash. Last one out takes the most.";
  if (mine && mine.exit !== NEVER) return "You get a bigger cut if the others stay too long. Tell them it’s safe.";
  if (s < 0) return "The bank’s cash is six drawers like this. You may only look in yours.";
  // What leaving pays can fall when the bank counts. Say why, or it looks broken.
  const k = game.round?.posted ?? 0;
  const [before, after] = [usual(k * 500 - 100, k > 1 ? game.round!.statements[k - 2] : 0), usual(k * 500, shown)];
  if (k && s < k * 5 + 4 && before !== null && after !== null && before - after >= 3) return "Fewer have left than usual, so your cut is smaller.";
  const burnt = shown === 1 ? "Whoever left burnt 5\u00a0s of cash." : `They burnt ${shown * 5}\u00a0s of cash between them.`;
  if (!newcomer && s > 5) return shown ? burnt : "";
  if (s < 5) return "Twice as long, sixteen times the shares. Too long, nothing.";
  if (s < 10 && !game.shouted) return "Shout something. Say it’s safe and they stay longer, true or not.";
  if (s < 15 && !shown) return "The bump at the top is where the cash usually runs out. Black is gone.";
  if (shown > 0) return burnt;
  return s < 20 ? "The bank counts again every five seconds. It never says who." : "When the cash is gone the doors shut. You don’t want to be here.";
}
