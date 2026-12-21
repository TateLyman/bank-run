import { useEffect, useState, useSyncExternalStore } from "react";
import { Game, store } from "./game.ts";
import { sound } from "./sound.ts";
import { Dealing, Hall, Lobby } from "./Hall.tsx";
import { Play } from "./Play.tsx";
import { Reveal } from "./Reveal.tsx";

const game = new Game();
if (import.meta.env.DEV) Object.assign(window, { game });
/** Open the table or round named in the link, or the one we were at before a reload. */
function route() {
  const q = new URLSearchParams(location.hash.slice(1));
  const [table, round] = [q.get("table"), q.get("round")];
  if (round) return void game.replay(round, Number(q.get("seat") ?? -1));
  const id = table ?? store.get("table");
  if (id && /^\d+$/.test(id) && BigInt(id) !== game.id) void game.visit(BigInt(id));
}
route();
addEventListener("hashchange", route);

export function App() {
  useSyncExternalStore(game.subscribe, game.version);
  const [muted, setMuted] = useState(sound.muted);
  useEffect(() => {
    void game.warm().catch(() => {});
    const wake = () => sound.wake();
    addEventListener("pointerdown", wake);
    return () => removeEventListener("pointerdown", wake);
  }, []);
  // A new screen starts at its top.
  useEffect(() => { void scrollTo(0, 0); }, [game.stage]);
  const Screen = { hall: Hall, lobby: Lobby, dealing: Dealing, play: Play, reveal: Reveal }[game.stage];
  return (
    <>
      <header className="fascia">
        <button className="plain name" onClick={() => game.stage !== "play" && game.leave()}>
          <span>The Perfectly Safe</span> Savings Bank
        </button>
        <button className="plain mute" aria-pressed={muted} aria-label={muted ? "Sound is off" : "Sound is on"} onClick={() => { sound.mute(!muted); setMuted(!muted); }}>
          <svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" /><path d={muted ? "M16 9l5 6M21 9l-5 6" : "M16 8.500q3 3.500 0 7M18.500 6q5 6 0 12"} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /></svg>
        </button>
      </header>
      <Screen key={game.stage + (game.stage === "reveal" ? game.id : "")} game={game} />
    </>
  );
}
