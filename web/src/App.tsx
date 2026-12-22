import { useEffect, useRef, useSyncExternalStore } from "react";
import { Game, store } from "./game.ts";
import { sound } from "./sound.ts";
import { stage } from "./stage.ts";
import { Dealing, Hall, Lobby } from "./Hall.tsx";
import { Play } from "./Play.tsx";
import { jolt, landOn } from "./parts.tsx";
import { Reveal } from "./Reveal.tsx";

const game = new Game();
if (import.meta.env.DEV) Object.assign(window, { game, stage, sound, jolt });
/** Open the table or round named in the link, or the one we were at before a reload. */
function route() {
  const q = new URLSearchParams(location.hash.slice(1));
  if (import.meta.env.DEV && q.has("demo")) return void import("./demo.ts").then((d) => d.demo(game, q));
  const [table, round] = [q.get("table"), q.get("round")];
  if (round) return void (game.record?.signature !== round && game.replay(round, Number(q.get("seat") ?? -1)));
  const id = table ?? store.get("table");
  if (id && /^\d+$/.test(id) && BigInt(id) !== game.id) void game.visit(BigInt(id));
}
route();
addEventListener("hashchange", route);
void stage.preload(["hoopoe"]);

export function App() {
  useSyncExternalStore(game.subscribe, game.version);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => stage.mount(canvas.current!), []);
  useEffect(() => {
    void game.warm().catch(() => {});
    sound.preload();
    const wake = () => sound.wake();
    // Safari only lets sound restart on a finished tap, after a phone call for one.
    const taps = ["pointerdown", "click"];
    const hush = () => sound.hush(document.hidden);
    taps.forEach((t) => addEventListener(t, wake));
    document.addEventListener("visibilitychange", hush);
    return () => { taps.forEach((t) => removeEventListener(t, wake)); document.removeEventListener("visibilitychange", hush); };
  }, []);
  // A new screen starts at its top, for the eye and for the keyboard.
  useEffect(() => { void scrollTo(0, 0); landOn(game.stage === "play" ? "main > .ink" : "main"); }, [game.stage]);
  const Screen = { hall: Hall, lobby: Lobby, dealing: Dealing, play: Play, reveal: Reveal }[game.stage];
  return (
    <div className="sheet">
      <canvas ref={canvas} className="stage" aria-hidden />
      <Screen key={game.stage + (game.stage === "reveal" ? game.id : "")} game={game} />
    </div>
  );
}
