// The end of a round: the doors slam, the drawers open, and the replay shows
// who left when, next to what they were shouting.
import { useEffect, useMemo, useRef, useState } from "react";
import { castFor } from "./cast.ts";
import type { Mood, Person } from "./cast.ts";
import { NEVER, SEATS } from "./chain.ts";
import type { Round } from "./chain.ts";
import type { Game } from "./game.ts";
import { POT, STAKE, store } from "./game.ts";
import { Fine, Portrait, Proof, explorer, money, useFrame } from "./parts.tsx";
import { drawCard } from "./card.ts";
import { hindsight, payouts } from "./replay.ts";
import { sound } from "./sound.ts";
import { secs, story, toneOf, verdict } from "./story.ts";
import type { Beat } from "./story.ts";

// Milliseconds from the slam.
const DOORS = 3400;
const DRAWER = 300;
const DRAWERS = DOORS + 500;
const REPLAY = DRAWERS + DRAWER * SEATS + 1300;

type Cue = Beat & { from: number; at: number; until: number };
/** Travel to each beat, then hold there long enough to read it. */
function schedule(beats: Beat[], shut: number): Cue[] {
  let [t, slot] = [REPLAY, 0];
  return beats.map((b) => {
    const from = t;
    const at = from + ((b.slot - slot) / shut) * 3600;
    t = at + b.hold;
    slot = b.slot;
    return { ...b, from, at, until: t };
  });
}
function head(cues: Cue[], t: number): number {
  let slot = 0;
  for (const c of cues) {
    if (t < c.from) return slot;
    if (t < c.at) return slot + ((c.slot - slot) * (t - c.from)) / (c.at - c.from);
    slot = c.slot;
  }
  return slot;
}

export function Reveal({ game }: { game: Game }) {
  const { round, humans, void: isVoid } = game.final!;
  const { seat: me } = game;
  const cast = useMemo(() => castFor(game.id!, me), [game.id, me]);
  const beats = useMemo(() => (isVoid ? [] : story(round, cast, me)), [round, cast, me, isVoid]);
  const cues = useMemo(() => schedule(beats, Math.max(1, round.shut)), [beats, round.shut]);
  const end = isVoid ? DOORS : (cues.at(-1)?.until ?? REPLAY) + 300;
  const start = useRef(performance.now());
  const [done, setDone] = useState(false);
  const now = useFrame(!done);
  const t = done ? end : now - start.current;
  const played = useRef(new Set<string>());
  const once = (what: string, when: number, f: () => void) => {
    if (t >= when && !played.current.has(what)) {
      played.current.add(what);
      if (!done) queueMicrotask(f);
    }
  };
  const late = game.pressed !== null && round.exit[me] === NEVER ? game.pressed + 12 - round.shut : null;
  const v = verdict(round, isVoid, me, late);
  const pay = me >= 0 ? game.payoutOf(me) : 0;

  once("slam", 230, () => { sound.play("slam"); navigator.vibrate?.([60, 40, 120]); });
  once("poster", 1050, () => sound.play("stamp"));
  if (!isVoid) round.drawers.forEach((_, i) => once(`d${i}`, DRAWERS + i * DRAWER, () => sound.play("drawer")));
  cues.forEach((c, i) => once(`c${i}`, c.at, () => sound.play(c.tone === "shut" ? "slam" : c.tone === "left" ? "tick" : c.tone === "true" ? "flap" : "stamp")));
  once("end", end, () => {
    if (v.kind === "out") for (let i = 0; i < 9; i++) sound.play("coin", 0, i * 0.075);
    else if (v.kind === "ruined") sound.play("sorry");
  });
  useEffect(() => { if (t >= end && !done) setDone(true); }, [t, end, done]);
  useEffect(() => { if (!game.watching && me >= 0) store.set("rounds", String(Number(store.get("rounds") ?? 0) + 1)); }, []);
  useEffect(() => {
    if (!game.record) return;
    const q = `#round=${game.record.signature}${me >= 0 ? `&seat=${me}` : ""}`;
    if (location.hash !== q) history.replaceState(null, "", q);
  }, [game.record, me]);

  const skip = () => { if (t > 900) { start.current = performance.now() - end; setDone(true); } };
  const leaves = t >= DOORS;
  const cue = cues.filter((c) => t >= c.at).at(-1);
  const at = done ? round.shut : head(cues, t);

  return (
    <>
      <div className={`doors ${leaves ? "gone" : ""} ${v.kind}`} onClick={skip} aria-hidden={leaves}>
        <i className="leaf left" /><i className="leaf right" />
        <div className={`poster ${t > 1000 ? "up" : ""}`}><p>{v.small}</p><strong>{v.big}</strong><p>{v.after}</p></div>
      </div>
      <main className={`reveal ${v.kind} ${done ? "done" : ""}`} onClick={done ? undefined : skip}>
        <h2 className="headline"><span>{v.small}</span> <strong>{v.big}</strong> <span>{v.after}</span></h2>
        {!isVoid && <>
          <Drawers round={round} cast={cast} me={me} humans={humans} open={Math.floor((t - DRAWERS) / DRAWER) + 1} sums={t > DRAWERS + DRAWER * SEATS} />
          <Timeline round={round} cast={cast} me={me} at={at} cues={cues} t={t} done={done} />
          <p className={`caption ${cue?.tone ?? ""}`} aria-live="polite">{done ? <Punchline cues={cues} /> : cue?.text ?? "Now, what really happened."}</p>
        </>}
        <div className={`after ${done ? "up" : ""}`}>
          {me >= 0 && <Money game={game} pay={pay} />}
          <button className="brass" onClick={() => { sound.wake(); sound.play("bell"); void game.playAlone(); }}>{v.kind === "ruined" ? "Queue again" : "Deposit again"}<small>another $100 of play money</small></button>
          {!isVoid && <Share game={game} cast={cast} pay={pay} />}
          {!isVoid && me >= 0 && done && <Hindsight game={game} />}
          <section className="checks">
            <h3>Check it yourself</h3>
            <Proof game={game} />
            <p>{game.verified ? "This page replayed the round from the oracle's number with the program's own code. Every byte matches what Solana recorded." : game.verified === false ? "The replay does not match what Solana recorded. Please tell us." : "Waiting for the round to land on Solana, then this page will replay it."}</p>
          </section>
          <Fine />
        </div>
      </main>
    </>
  );
}

const Drawers = ({ round, cast, me, humans, open, sums }: { round: Round; cast: Person[]; me: number; humans: number; open: number; sums: boolean }) => {
  const cash = round.drawers.reduce((a, b) => a + b, 0);
  const count = Math.max(0, Math.min(SEATS, open));
  return (
    <section className="drawers">
      <ol>{round.drawers.map((d, i) => (
        <li key={i} className={`drawer ${i < open ? "open" : ""} ${i === me ? "me" : ""}`}><div className="inside"><b>{i < open ? d : ""}</b></div><span>{i === me ? "You" : cast[i].first}<small>{i === me ? "\u00a0" : i < humans ? "human" : "NPC"}</small></span></li>
      ))}</ol>
      <p>{sums
        ? <><b>{cash} s</b> of cash. Burnt: <b>{(round.shut / 100).toFixed(1)} s</b> on the clock and <b>{5 * round.exits} s</b> for {round.exits} exit{round.exits === 1 ? "" : "s"}.</>
        : <><b>{round.drawers.slice(0, count).reduce((a, b) => a + b, 0)} s</b> of cash in the bank</>}</p>
    </section>
  );
};

const [X0, X1, ROW, TOP] = [54, 296, 42, 20];
function Timeline({ round, cast, me, at, cues, t, done }: { round: Round; cast: Person[]; me: number; at: number; cues: Cue[]; t: number; done: boolean }) {
  const x = (slot: number) => X0 + (slot / round.shut) * (X1 - X0);
  const paid = payouts(round, POT);
  const shut = at >= round.shut && (done || t >= (cues.at(-1)?.at ?? 0));
  const mood = (i: number): Mood => {
    const cue = cues.filter((c) => t >= c.at).at(-1);
    if (!done && cue?.seat === i && cue.shout !== undefined) return "shout";
    if (round.exit[i] <= at) return "smug";
    return shut ? "ruined" : at > round.shut * 0.7 ? "uneasy" : "calm";
  };
  return (
    <section className="timeline">
      <svg viewBox={`0 0 360 ${TOP + SEATS * ROW + 6}`} role="img" aria-label="When everyone left and what they shouted">
        {Array.from({ length: round.posted }, (_, i) => (i + 1) * 500).map((s, i) => (
          <g key={s} className={`post ${at >= s ? "" : "dim"}`}><path d={`M${x(s)} ${TOP - 4}V${TOP + SEATS * ROW}`} /><text x={x(s)} y={TOP - 8}>{round.statements[i]} left</text></g>
        ))}
        {cast.map((c, i) => {
          const y = TOP + i * ROW + 24;
          const exit = Math.min(round.exit[i], round.shut);
          const gone = round.exit[i] <= at;
          return (
            <g key={i} className={`row ${gone ? "gone" : shut ? "ruin" : ""} ${i === me ? "me" : ""}`}>
              <path className="stay" d={`M${X0} ${y}H${Math.max(X0, x(Math.min(exit, at)))}`} />
              {gone && <><path className="away" d={`M${x(exit) + 5} ${y}H${x(at)}`} /><circle cx={x(exit)} cy={y} r="5" className="exit" /><text className="when" x={Math.min(x(exit), X1 - 14)} y={y + 14}>{(exit / 100).toFixed(1)}</text></>}
              <text className="who" x="24.5" y={y + 18}>{i === me ? "You" : c.first}</text>
              {shut && <g className={`paid ${gone ? "" : "lost"}`}><text x="357" y={y + 5}>{gone || round.exits === 0 ? `$${(Number(paid[i]) / 100).toFixed(0)}` : "RUINED"}</text></g>}
            </g>
          );
        })}
        {round.shouts.slice(0, round.said).map((s, n) => {
          if (s.slot > at) return null;
          const tone = toneOf(round, s);
          const [bx, by] = [Math.min(Math.max(x(s.slot), X0 + 16), X1 - 16), TOP + s.seat * ROW + 9];
          return (
            <g key={n} className={`said ${s.run ? "run" : "calm"} ${tone}`} transform={`translate(${bx} ${by})`}>
              <path d="M-16 -8h32v13h-13l-3 4l-3 -4h-13z" /><text y="2">{s.run ? "RUN" : "SAFE"}</text>
              {tone === "lie" && <g className="lie"><rect x="-13" y="-6" width="26" height="12" rx="1.500" /><text y="3.600">LIE</text></g>}
            </g>
          );
        })}
        {shut && <path className="shutline" d={`M${X1 + 3} ${TOP - 6}V${TOP + SEATS * ROW}`} />}
      </svg>
      {cast.map((c, i) => <Portrait key={i} who={c} mood={mood(i)} className={round.exit[i] === NEVER && shut ? "lost" : ""} />)}
    </section>
  );
}

/** The best lie of the round, left on screen at the end. */
const Punchline = ({ cues }: { cues: Cue[] }) => {
  const best = cues.filter((c) => c.tone === "lie").at(-1) ?? cues.filter((c) => c.tone === "bluff").at(-1) ?? cues.filter((c) => c.tone === "left").at(-1);
  return <>{best?.text ?? "Nobody moved."}</>;
};

function Money({ game, pay }: { game: Game; pay: number }) {
  const { record } = game;
  const stake = Number(STAKE) / 100;
  return (
    <section className={`slip ${pay > 0 ? "" : "zero"}`}>
      <div><span>In</span><b>{money(stake)}</b></div>
      <div><span>Out</span><b>{money(pay)}</b></div>
      <p>{record ? <>{pay > 0 ? "Paid" : "Settled"} on Solana. <a href={explorer("tx", record.signature)} target="_blank" rel="noreferrer">See the transaction</a></> : "Settling on Solana…"}</p>
    </section>
  );
}

function Share({ game, cast, pay }: { game: Game; cast: Person[]; pay: number }) {
  const [note, setNote] = useState("");
  const link = game.record ? `${location.origin}/#round=${game.record.signature}${game.seat >= 0 ? `&seat=${game.seat}` : ""}` : location.origin;
  const share = async () => {
    setNote("Printing…");
    const blob = await drawCard({ round: game.final!.round, cast, me: game.seat, pay, verdict: verdict(game.final!.round, game.final!.void, game.seat, null) });
    const file = new File([blob], "bank-run.png", { type: "image/png" });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `What if a bank run was a party game? ${link}` });
        return setNote("");
      }
    } catch { return setNote(""); }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    await navigator.clipboard?.writeText(link).catch(() => {});
    setNote("Card saved, link copied");
  };
  return <button className="paper" onClick={share}>{note || "Share this round"}<small>a card, and a link that replays it</small></button>;
}

/** What each exit time would have paid, replayed with the program's own code. */
function Hindsight({ game }: { game: Game }) {
  const [points, setPoints] = useState<Awaited<ReturnType<typeof hindsight>> | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const { final, seat } = game;
  useEffect(() => { hindsight(final!, seat, POT).then(setPoints).catch(() => {}); }, [final, seat]);
  const got = points?.filter((p) => p.out) ?? [];
  if (got.length < 4) return null;
  const best = got.reduce((a, b) => (b.paid > a.paid ? b : a));
  const span = got.at(-1)!.slot;
  const [w, h, top] = [340, 120, 18];
  const x = (slot: number) => (slot / span) * w;
  const y = (paid: number) => top + (h - top) * (1 - paid / Math.max(best.paid, 1));
  const at = pick === null ? best : got[pick];
  const mine = final!.round.exit[seat];
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const slot = ((e.clientX - box.left) / box.width) * span;
    setPick(got.reduce((a, p, i) => (Math.abs(p.slot - slot) < Math.abs(got[a].slot - slot) ? i : a), 0));
  };
  return (
    <section className="hindsight">
      <h3>With hindsight</h3>
      <p>Leaving at <b>{secs(at.slot)}</b> would have paid <b>{money(at.paid)}</b>{pick === null ? ", the best you could do." : "."}</p>
      <svg viewBox={`0 0 ${w} ${h + 18}`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setPick(null)} role="img" aria-label={`Payout by exit time. The best was ${money(best.paid)} at ${secs(best.slot)}.`}>
        <path className="grid" d={`M0 ${y(100)}H${w}`} /><text x="0" y={y(100) - 4}>your $100</text>
        <path className="area" d={`M0 ${h}${got.map((p) => `L${x(p.slot).toFixed(1)} ${y(p.paid).toFixed(1)}`).join("")}L${w} ${h}z`} />
        <path className="curve" d={got.map((p, i) => `${i ? "L" : "M"}${x(p.slot).toFixed(1)} ${y(p.paid).toFixed(1)}`).join("")} />
        <path className="base" d={`M0 ${h}H${w}`} />
        {mine !== NEVER && mine <= span && <g className="you"><path d={`M${x(mine)} ${h}V${y(Number(payouts(final!.round, POT)[seat]) / 100)}`} /><circle cx={x(mine)} cy={y(Number(payouts(final!.round, POT)[seat]) / 100)} r="4.500" /><text x={x(mine)} y={h + 13} textAnchor={x(mine) > w - 40 ? "end" : x(mine) < 40 ? "start" : "middle"}>you, {secs(mine)}</text></g>}
        <path className="cross" d={`M${x(at.slot)} ${top}V${h}`} /><circle className="spot" cx={x(at.slot)} cy={y(at.paid)} r="4.500" />
      </svg>
      <p className="fine">The same round replayed with only your exit moved. Others react to the new statements.</p>
    </section>
  );
}
