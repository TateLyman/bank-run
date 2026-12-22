// The end of a round: the doors, the dark, then who left when and what they
// were shouting at the time.
import { Fragment, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { drawCard } from "./card.ts";
import { NEVER } from "./chain.ts";
import type { Round } from "./chain.ts";
import type { Game } from "./game.ts";
import { POT, store } from "./game.ts";
import { Live, Plate, Proof, Slam, SoundSwitch, burntAt, explorer, jolt, landOn, money, paperFor } from "./parts.tsx";
import type { Paper, Who } from "./puppets.ts";
import { hindsight, payouts } from "./replay.ts";
import { room, solo, trapped } from "./scenes.ts";
import type { Plan } from "./scenes.ts";
import { sound } from "./sound.ts";
import { calmer, stage } from "./stage.ts";
import { NUMBER, cap, castFor, many, nameOf, posters, secs, verdict } from "./story.ts";
import type { Poster } from "./story.ts";

type Step = { kind: "doors" | "shut" | "verdict" | "cash" | "end"; hold: number } | { kind: "poster"; hold: number; poster: Poster; i: number };

/** The paper as it was at that moment of the round. */
function paperAt(r: Round, slot: number): Paper {
  const k = Math.min(r.posted, Math.floor(slot / 500));
  return paperFor(burntAt(k * 5, k ? r.statements[k - 1] : 0));
}
const set = (plan: () => Plan, paper: Paper) => { stage.setPaper(paper); stage.scene(plan, room); };

export function Reveal({ game }: { game: Game }) {
  const { round, void: isVoid, humans } = game.final!;
  const { seat: me } = game;
  const cast = useMemo(() => castFor(game.id!), [game.id]);
  const late = game.pressed !== null && me >= 0 && round.exit[me] === NEVER ? game.pressed - round.shut : null;
  // Whose story this is: yours, or that of the friend who sent the link.
  const seat = me >= 0 ? me : game.about;
  const pay = seat >= 0 ? game.payoutOf(seat) : 0;
  const v = useMemo(() => verdict(round, isVoid, seat, pay, late, me < 0 && seat >= 0 ? cast[seat] : null), [round, isVoid, me, seat]);
  const steps = useMemo<Step[]>(() => [
    { kind: "doors", hold: 590 }, { kind: "shut", hold: 2000 }, { kind: "verdict", hold: 2700 },
    ...(isVoid || !round.exits ? [] : [{ kind: "cash" as const, hold: 3900 }, ...posters(round, cast, me).map((poster, i) => ({ kind: "poster" as const, hold: poster.hold, poster, i }))]),
    { kind: "end", hold: Infinity },
  ], [round, cast, me, isVoid]);
  const [at, setAt] = useState(0);
  const step = steps[at];
  const lost = cast.filter((_, i) => round.exit[i] === NEVER);
  const [beats, setBeats] = useState<number[]>([0]);
  const [dark, setDark] = useState(0);

  // What each step does to the stage and the sound, before the words are painted.
  useLayoutEffect(() => {
    const later: ReturnType<typeof setTimeout>[] = [];
    const after = (ms: number, f: () => void) => later.push(setTimeout(f, ms));
    switch (step.kind) {
      case "doors": // Two frames to close, a tenth of a second of nothing, one jolt.
        sound.cut();
        sound.play("slam");
        navigator.vibrate?.([70, 40, 160]);
        setDark(1);
        after(83, () => {
          setDark(2);
          set(() => ({}), "shut");
          after(110, () => { setDark(0); jolt(); }); // from here, so a slow phone gets its darkness too
        });
        break;
      case "shut":
        set(trapped(lost), "shut");
        lost.forEach((w) => stage.trap(w));
        // Most of a second of nothing. Then the papers, then whoever is left inside.
        if (!calmer()) after(300, () => stage.rain(26, 1.3).slice(0, 16).forEach((d, i) => sound.play(i % 4 === 3 ? "felt" : "flutter", { delay: d + 0.3, gain: 0.4 })));
        if (lost.length) {
          after(500, () => sound.trappedCrowd(true));
          sound.play("knocks", { delay: 1, muffled: true });
          after(1800, () => sound.voice(lost.includes("cat") ? "cat" : lost[0], "trapped", { muffled: true }));
        }
        break;
      case "verdict":
        stage.refit();
        sound.play("stamp");
        break;
      case "cash":
        stage.refit();
        round.drawers.forEach((_, i) => sound.play("stamp", { delay: 0.1 + i * 0.17, gain: 0.5 }));
        sound.play("paper-slap", { delay: 1.2 });
        break;
      case "poster": {
        const { poster: p } = step;
        const who = cast[p.seats[0]];
        sound.trappedCrowd(false);
        const plan = p.seats.length > 1 ? trapped(p.seats.map((s) => cast[s])) : solo(who, step.i % 2 ? -1 : 1);
        const paper = p.tone === "trapped" ? "shut" : paperAt(round, p.slot);
        if (paper !== stage.paper) sound.play("thump");
        else sound.play("paper-slap", { gain: 0.6 });
        set(plan, paper);
        if (p.tone === "trapped") p.seats.forEach((s) => stage.trap(cast[s]));
        if (p.run === undefined) break;
        // The same call they made in the round, dragging like a slowed record.
        const speaker = cast[round.shouts[p.shout!].seat];
        const rate = p.tone === "true" ? 1 : 0.75;
        after(900, () => {
          const said = sound.voice(speaker, p.run ? "run" : "safe", { take: sound.heard.get(`${speaker}.${p.run}`) ?? p.shout! % 3, rate });
          setBeats(said.beats);
          if (!calmer()) stage.cry(speaker, said.beats, said.length, false);
        });
        break;
      }
      case "end":
        sound.trappedCrowd(false);
        if (v.kind === "out") {
          set(solo(cast[seat]), "calm");
          sound.play("thump");
          sound.play("payout", { take: pay < 120 ? 0 : pay < 200 ? 1 : 2, delay: 0.1 });
        } else if (v.kind === "early") { // Out, and poorer for it. No coins.
          set(solo(cast[seat]), "worried");
          stage.trap(cast[seat]);
          sound.play("thump");
          sound.play("paper-slap", { delay: 0.1 });
        } else if (v.kind === "ruined") set(trapped(lost), "shut");
        else set(isVoid || !round.exits ? trapped(cast) : solo("hoopoe"), isVoid || !round.exits ? "worried" : "calm");
    }
    if (step.hold < Infinity) after(step.hold, () => setAt((n) => n + 1));
    return () => later.forEach(clearTimeout);
  }, [at]);
  useEffect(() => { if (!game.watching && me >= 0) store.set("rounds", String(Number(store.get("rounds") ?? 0) + 1)); }, []);
  useEffect(() => {
    if (!game.record) return;
    const q = `#round=${game.record.signature}${seat >= 0 ? `&seat=${seat}` : ""}`;
    if (location.hash !== q) history.replaceState(null, "", q);
  }, [game.record, seat]);

  if (step.kind === "end") return <End {...{ game, round, cast, me, seat, humans, pay, v, isVoid }} />;
  const on = () => { if (at > 0) setAt(at + 1); };
  const cash = round.drawers.reduce((a, b) => a + b, 0);
  const spare = cash - Math.round(round.shut / 100) - 5 * round.exits;
  const p = step.kind === "poster" ? step.poster : null;
  return (
    <main className="hero reveal" onClick={on}>
      {step.kind === "doors" && dark > 0 && <div className={`doors ${dark > 1 ? "full" : ""}`} aria-hidden><i /><i /></div>}
      <header data-above aria-live="polite">
        {step.kind === "shut" && <h1 className="huge">Shut.</h1>}
        {step.kind === "verdict" && <h1 className="said"><span>{v.small}</span> <b>{v.big}</b> <span>{v.after}</span></h1>}
        {step.kind === "cash" && <h1 className="said"><span>The six drawers held</span> <b className="sum"><Slam words={round.drawers.map((d, i) => (i ? `+\u00a0${d}` : String(d))).join(" ")} beats={round.drawers.map((_, i) => 0.1 + i * 0.17)} /></b><span>That is {cash} seconds of cash. The clock burnt {Math.round(round.shut / 100)}. {round.exits === 6 && spare > 0 ? `Six people burnt 30, and left ${spare} behind.` : `The ${NUMBER[round.exits].toLowerCase()} who left burnt the other ${cash - Math.round(round.shut / 100)}.`}</span></h1>}
        {p && <div className="poster" key={at}>
          <h1 className={p.line.length > 34 ? "line long" : "line"}>{p.line}</h1>
          {p.then && <p className="lede then">{p.then}</p>}
          {p.run !== undefined && <Quote words={p.run ? "Run!" : "It’s safe!"} beats={beats} />}
          {p.seats.length === 1 && p.seats[0] >= humans && <p className="npc">{cap(nameOf(cast[p.seats[0]]))} {many(cast[p.seats[0]]) ? "are NPCs" : "is an NPC"}.</p>}
        </div>}
      </header>
      {at > 1 && <div className="ink slim" data-below>
        <SoundSwitch />
        <button className="skip" onClick={(e) => { e.stopPropagation(); setAt(steps.length - 1); }}>Skip to the money</button>
      </div>}
    </main>
  );
}
/** The words wait for the voice, 900 ms in. */
const Quote = ({ words, beats }: { words: string; beats: number[] }) => <p className="quote"><Slam words={words} beats={beats.map((b) => b + 0.9)} /></p>;

type EndProps = { game: Game; round: Round; cast: Who[]; me: number; seat: number; humans: number; pay: number; v: ReturnType<typeof verdict>; isVoid: boolean };
function End({ game, round, cast, me, seat, humans, pay, v, isVoid }: EndProps) {
  const lost = 100 - pay;
  const paid = payouts(round, POT);
  const again = () => { sound.wake(); sound.play("coins"); sound.heard.clear(); void game.again(); };
  const { record, verified } = game;
  const nobody = isVoid || !round.exits;
  const last = cast[Math.max(0, round.exit.indexOf(Math.max(...round.exit.filter((x) => x !== NEVER))))];
  useEffect(() => landOn("main"), []);
  const spoke = (seat: number) => {
    const all = round.shouts.slice(0, round.said).filter((s) => s.seat === seat).map((s) => `${s.run ? "“Run!”" : "“It’s safe!”"} at ${secs(s.slot)}${s.slot >= round.exit[seat] ? ", from outside" : ""}`);
    return all.length ? `Said ${all.join(", then ")}.` : "";
  };
  return (
    <main className={`end ${v.kind}`} aria-label={`${v.small} ${v.big} ${v.after}${seat >= 0 ? ` ${money(pay)}` : ""}`}>
      <div className="hero">
        <header data-above>
          <div className="top"><p className="lede" role="status">{v.small} {v.big} {v.after}</p><div className="corner" data-ceiling><SoundSwitch /></div></div>
          {seat >= 0 && <h1 className="share" role="status"><Live read={() => money(pay)} say={money(pay)} className="big" tall={0.9} /></h1>}
          {seat >= 0 ? <p className="what">{me >= 0 ? "You" : "They"} put in $100{pay === 0 ? ". The others have it" : lost > 0 ? `, so ${money(lost)} is gone` : lost < 0 ? `, and made ${money(-lost)}` : ""}. {record ? <a href={explorer("tx", record.signature)} target="_blank" rel="noreferrer">{pay ? "Paid on Solana" : "The payout on Solana"}</a> : pay ? "Being paid on Solana." : ""}</p>
            : <h1 className="line">That was someone else’s money.</h1>}
        </header>
        <div className="ink" data-below>
          <button className="go" onClick={again}>{me < 0 ? "Put in $100" : "Play again"}</button>
          <div className={nobody || me < 0 ? "pair lone" : "pair"}>
            {!nobody && me >= 0 && <Share game={game} cast={cast} pay={pay} />}
            <a className="second" href="#what" onClick={(e) => { e.preventDefault(); document.getElementById("what")?.scrollIntoView({ behavior: calmer() ? "auto" : "smooth" }); }}>What happened</a>
          </div>
        </div>
      </div>
      <div className="ink more" id="what">
        {!nobody && <section>
          <h2>Who left when</h2>
          <table>
            <thead><tr><th scope="col">Who</th><th scope="col">Drawer</th><th scope="col">Left</th><th scope="col">Got</th></tr></thead>
            <tbody>{round.exit.map((slot, i) => ({ slot, i })).sort((a, b) => a.slot - b.slot).map(({ slot, i }) => (
              <Fragment key={i}><tr>
                <th scope="row">{i === me ? "You" : cap(nameOf(cast[i]).replace("the ", ""))}{i >= humans && <small> NPC</small>}</th>
                <td>{round.drawers[i]} s</td><td>{slot === NEVER ? "never" : secs(slot)}</td><td>{money(Number(paid[i]) / 100)}</td>
              </tr>{spoke(i) && <tr className="spoke"><td colSpan={4}>{spoke(i)}</td></tr>}</Fragment>
            ))}</tbody>
          </table>
          <p>The doors shut at {secs(round.shut)}.</p>
        </section>}
        {!nobody && me >= 0 && <Hindsight game={game} />}
        {!nobody && <Plate who={last === "hens" ? "gossips" : last} />}
        <section className="check">
          <div><h2>Check it yourself</h2>
          <p>{verified ? "This page has replayed the round from the oracle’s number, with the program’s own code. Every byte matches what Solana recorded." : verified === false ? "The replay does not match what Solana recorded. Please tell us." : "When the round lands on Solana, this page will replay it and compare."}</p></div>
          <div><Proof game={game} />
          <button className="second" onClick={game.leave}>Back to the street</button></div>
        </section>
      </div>
    </main>
  );
}

function Share({ game, cast, pay }: { game: Game; cast: Who[]; pay: number }) {
  const [note, setNote] = useState("");
  const link = game.record ? `${location.origin}/#round=${game.record.signature}${game.seat >= 0 ? `&seat=${game.seat}` : ""}` : location.origin;
  const share = async () => {
    setNote("Printing");
    const blob = await drawCard({ round: game.final!.round, cast, me: game.seat, pay });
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
    const copied = await navigator.clipboard?.writeText(link).then(() => true, () => false);
    setNote(copied ? "Saved. Link copied" : "Saved");
    setTimeout(() => setNote(""), 2500);
  };
  return <button className="second" onClick={share}>{note || "Send this"}</button>;
}

/** What each exit time would have paid, replayed with the program's own code. */
function Hindsight({ game }: { game: Game }) {
  const [points, setPoints] = useState<Awaited<ReturnType<typeof hindsight>> | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const { final, seat } = game;
  useEffect(() => { hindsight(final!, seat, POT).then(setPoints).catch(() => {}); }, [final, seat]);
  const got = useMemo(() => points?.filter((p) => p.out) ?? [], [points]);
  if (got.length < 4) return null;
  const best = got.reduce((a, b) => (b.paid > a.paid ? b : a));
  const shown = pick === null ? best : got[Math.min(pick, got.length - 1)];
  const [w, h] = [got.length, 100];
  return (
    <section className="hindsight">
      <h2>What if you had left at {secs(shown.slot)}</h2>
      <p>You would have {money(shown.paid)}.{pick === null ? " That was the best you could have done. Drag to try another time." : ""}</p>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
        <path d={got.map((p, i) => `M${i + 0.5} ${h}V${h - (p.paid / Math.max(1, best.paid)) * h}`).join("")} vectorEffect="non-scaling-stroke" />
        <path className="now" d={`M${got.indexOf(shown) + 0.5} ${h}V0`} vectorEffect="non-scaling-stroke" />
      </svg>
      <input type="range" min={0} max={got.length - 1} value={got.indexOf(shown)} onChange={(e) => setPick(Number(e.target.value))} aria-label="Time you leave" aria-valuetext={`${secs(shown.slot)}, ${money(shown.paid)}`} />
      <p>Only your exit moves. The others react to the new counts, so the doors can shut later too.</p>
    </section>
  );
}
