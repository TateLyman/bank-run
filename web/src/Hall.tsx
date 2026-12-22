// Everything before the doors open: the street, the queue, the deposit.
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { Game } from "./game.ts";
import { SEATS } from "./chain.ts";
import { Plate, Proof, REPO, SoundSwitch, money, useScene } from "./parts.tsx";
import type { Who } from "./puppets.ts";
import { isWide, queue, solo } from "./scenes.ts";
import { sound } from "./sound.ts";
import { WHO, calmer, stage } from "./stage.ts";
import { NUMBER, cap, castFor, many, nameOf } from "./story.ts";
import { findWallets } from "./wallet.ts";

export function Hall({ game }: { game: Game }) {
  const [purse, setPurse] = useState<number | null>(null);
  useScene(solo("hoopoe"), "calm", []);
  useEffect(() => {
    let on = true;
    setPurse(null);
    game.purse().then((n) => on && setPurse(n)).catch(() => {});
    return () => { on = false; };
  }, [game.wallet]);
  return (
    <main>
      <div className="hero hall">
        <header data-above>
          <h1>Bank <span>Run</span></h1>
          <p className="lede">The last one out takes the most. Anyone still inside gets nothing.</p>
        </header>
        <div className="ink" data-below>
          <button className="go" onClick={() => { sound.wake(); sound.play("coins"); void game.playAlone(); }}>Put in $100</button>
          <p className="under">Play money on Solana devnet. MagicBlock keeps the secret. No wallet, no sign‑up.</p>
          <button className="peek" onClick={() => { sound.wake(); void game.host(); }}>Or play with friends</button>
        </div>
      </div>
      <div className="ink more street">
        <section>
          <h2>How it goes</h2>
          <p>Six of you put $100 in a bank. Nobody knows how much cash it has. Some of it burns every second. Your share grows the longer you stay.</p>
          <p>Every five seconds the bank says how many have left. It never says who. Each one who leaves burns five more seconds of cash.</p>
          <p>Shout that it’s safe. Shout run. Nobody checks. When the cash is gone the doors shut, and those outside split all $600.</p>
        </section>
        <section>
          <h2>Bring friends</h2>
          <p>Up to six of you, by link. NPCs fill the empty places.</p>
          <button className="second" onClick={() => { sound.wake(); void game.host(); }}>Open a table</button>
        </section>
        <Plate who="gossips" />
        <Winnings game={game} purse={purse} />
        <section>
          <h2>What runs the bank</h2>
          <p>MagicBlock’s private rollup. The cash, and who has left, sit in there until the doors shut, and no login can read them. Not even ours.</p>
          <p>MagicBlock’s oracle fills the drawers. A crank in the rollup keeps the time and shuts the doors, even if everyone closes the page. A press counts to the hundredth of a second.</p>
          <p>Then the rollup pays the winners on Solana, and the whole round is there for anyone to check.</p>
          <p>What leaving “usually pays” is a guess, from four million simulated rounds. The rest is real.</p>
          <p><a href={REPO}>Read the code</a></p>
          <p><a href="/bank-run.mp4">Watch a real round, 73 seconds with sound</a></p>
        </section>
        <Plate who="crow" />
        <Credits />
      </div>
    </main>
  );
}

const Credits = () => (
  <section>
    <h2>Who made this</h2>
    <p>The animals were drawn by J. J. Grandville and cut in wood by his engravers for a book printed in 1842. They were not drawn for this game. The bank with the crowd outside is the Fourth National in New York, drawn during its own run in 1873, from the Library of Congress.</p>
    <p>The piano is James P. Johnson, playing “Carolina Shout” in 1921. Every other sound is a recording too, mostly from old Hollywood effects reels in the USC and Sunset Editorial library, kept by Craig Smith. The animals speak for themselves.</p>
    <p>The letters are Besley, by Owen Earl. <a href={`${REPO}/blob/main/CREDITS.md`}>Every source and licence</a></p>
  </section>
);

/** Winnings are real tokens. Send them to a wallet of your own if you like. */
function Winnings({ game, purse }: { game: Game; purse: number | null }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState("");
  const wallets = useMemo(() => (open ? findWallets() : []), [open]);
  const use = (address: string) => {
    try {
      game.setWallet(address.trim());
      setOpen(false);
      setNote("");
    } catch {
      setNote("That does not look like a Solana address.");
    }
  };
  return (
    <section>
      <h2>Your winnings</h2>
      <p>{game.wallet ? `They go to ${game.wallet.slice(0, 4)}…${game.wallet.slice(-4)}` : "They go to a key kept in this browser"}{purse !== null && `, which holds ${money(purse)}`}. They are play-money tokens on devnet, worth nothing.</p>
      <button className="second" onClick={() => (game.wallet ? game.setWallet(null) : setOpen(!open))}>{game.wallet ? "Keep them here" : "Use my wallet"}</button>
      {open && (
        <div className="choose">
          {wallets.map((w) => <button key={w.name} className="second" onClick={() => w.connect().then(use, () => setNote(`${w.name} said no. Nothing changed. Try again, or paste an address.`))}>{w.name}</button>)}
          <form onSubmit={(e) => { e.preventDefault(); use(typed); }}>
            <label>Or paste a Solana address<input value={typed} onChange={(e) => setTyped(e.target.value)} spellCheck={false} autoComplete="off" /></label>
            <button className="second">Use it</button>
          </form>
          <p>Only the address is read. You will never be asked to sign.</p>
        </div>
      )}
      <p role="status">{note}</p>
    </section>
  );
}

/** Friends come as animals. Say which, or nobody knows who lied to them. */
const friends = (who: Who[]) => {
  const names = who.map(nameOf);
  if (names.length > 3) return "The others are your friends.";
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return names.length ? `${cap(list)} ${names.length > 1 || many(who[0]) ? "are" : "is"} ${names.length > 1 ? "your friends" : "your friend"}.` : "";
};

/** Seats as people: the ones sitting are on stage, the rest are not here yet. */
function useQueue(who: Who[], known: boolean, me?: Who) {
  const [seen] = useState(() => new Set<Who>());
  const here = known ? who : [];
  useScene(queue(me), "calm", []);
  useEffect(() => stage.replan(queue(me)), [me]);
  useEffect(() => {
    if (!known && seen.size) return; // taking a seat: everyone stays where they are
    for (const w of WHO) {
      const [is, was] = [here.includes(w), seen.has(w)];
      if (is && !was) {
        seen.add(w);
        const from = !isWide() && stage.of(w)[0]?.x < stage.w / 2 ? -1 : 1; // never across the words
        if (calmer()) stage.of(w).forEach((p) => (p.on = true));
        else stage.arrive(w, from, seen.size * 0.16);
        sound.play("felt", { delay: seen.size * 0.16 + 0.5 });
      }
      if (!is) {
        seen.delete(w);
        stage.of(w).forEach((p) => (p.on = false));
      }
    }
    stage.touch();
  }, [here.join(), known]);
}

export const Lobby = ({ game }: { game: Game }) => (game.error ? <Trouble game={game} /> : <Waiting game={game} />);
function Waiting({ game }: { game: Game }) {
  const [copied, setCopied] = useState(false);
  const { vault, seat, busy } = game;
  const link = game.id === null ? "" : `${location.origin}/#table=${game.id}`;
  const cast = castFor(game.id ?? 0n);
  // Until somebody comes, there is only the bank, and the crowd outside it.
  const alone = seat <= 0 && (vault?.seated ?? 1) < 2 && !(vault && seat < 0);
  useQueue(alone ? [] : cast.slice(0, vault?.seated ?? 0), !!vault, cast[Math.max(0, seat)]);
  useEffect(() => { stage.street(alone); return () => stage.street(false); }, [alone]);
  const share = async () => {
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ title: "Bank Run", text: "Come and stand in a queue with me.", url: link });
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch { /* closed the sheet */ }
  };
  const empty = SEATS - (vault?.seated ?? 0);
  const [title, line] = !vault ? [busy ?? "Opening a table", "This takes a few seconds."]
    : seat < 0 ? ["You are invited to a bank run", "Six people, $100 each, one bank. Play money. No wallet."]
    : seat === 0 ? [empty === 5 ? "The bank is open" : `${NUMBER[vault.seated]} in the queue`, empty === 5 ? "NPCs take the empty places." : friends(cast.slice(1, vault.seated))]
    : [`You are ${nameOf(cast[seat])}`, `${NUMBER[vault.seated]} in the queue. ${cap(nameOf(cast[0]))} sent the link, and opens the doors.`];
  // Longer words push the queue down, so nobody's hat hides them.
  useLayoutEffect(() => stage.refit(), [title, line, !!vault]);
  return (
    <main className="hero queue">
      <header data-above role="status">
        <h1 className="line">{title}</h1>
        <p className="lede">{line}</p>
      </header>
      <div className="ink" data-below>
        {vault && seat < 0 && <button className="go" disabled={!!busy} onClick={() => { sound.wake(); sound.play("coins"); void game.join(game.id!); }}>Put in $100</button>}
        {vault && seat >= 0 && <button className="second" onClick={share}>{copied ? "Link copied" : "Send the link"}</button>}
        {vault && seat === 0 && <button className="go doorman" disabled={!!busy} onClick={() => { sound.wake(); void game.start(); }}>{busy ?? "Open the doors"}</button>}
        {vault && seat === 0 && <p className="under">{empty ? `You start with ${NUMBER[empty].toLowerCase()} NPC${empty > 1 ? "s" : ""}.` : "Six people, no NPCs."}</p>}
        {vault && seat >= 0 && <div className="top"><button className="peek" disabled={!!busy} onClick={seat ? game.leave : game.close}>{seat ? "Go home. Your $100 stays in the game" : vault.seated > 1 ? "Close it and give the money back" : "Close it and take your $100 back"}</button><SoundSwitch /></div>}
        {!vault && <p className="under">Play money on Solana devnet.</p>}
      </div>
    </main>
  );
}

export function Trouble({ game }: { game: Game }) {
  useScene(solo("cat"), "worried", []);
  return (
    <main className="hero">
      <header data-above role="alert">
        <h1 className="line">The bank is sorry</h1>
        <p className="lede">{game.error}</p>
      </header>
      <div className="ink" data-below><button className="go" onClick={game.leave}>Start again</button></div>
    </main>
  );
}

/** A few seconds of real work while the queue gathers. */
export const Dealing = ({ game }: { game: Game }) => (game.error ? <Trouble game={game} /> : <Gathering game={game} />);
function Gathering({ game }: { game: Game }) {
  const cast = castFor(game.id ?? 0n);
  useQueue(game.id === null ? ["hoopoe"] : cast, true, cast[Math.max(0, game.seat)]);
  useEffect(() => {
    const id = setInterval(() => { sound.music(true); sound.crowd(0); }, 400);
    return () => clearInterval(id);
  }, []);
  const [title, line] = game.watching && game.busy ? [game.busy, "Every finished round stays on the chain."]
    : game.finding ? game.seat < 0 ? ["Finding the round", "You can watch. You can’t look in the books."] : ["Getting you back in", "Your place is kept in the rollup, not on this page."]
    : game.id !== null && game.seat < 0 && game.phase < 0 ? ["The queue is closed", "You can watch. You can’t look in the books."]
    : !game.took.stake && game.phase < 0 ? ["Your $100 is going in", "So is everyone else’s."]
    : !game.txs.seal && game.phase < 2 ? ["The books are being sealed", "In MagicBlock’s private rollup. Nobody can see who leaves, not even this page."]
    : ["The cash is being counted", `By MagicBlock’s oracle. ${game.seat < 0 ? "Nobody may look." : "You will only see your own drawer."}`];
  const npcs = SEATS - Math.max(1, game.players.length);
  useLayoutEffect(() => stage.refit(), [title, line]);
  return (
    <main className="hero queue">
      <header data-above role="status">
        <h1 className="line">{title}</h1>
        <p className="lede">{line}</p>
      </header>
      <div className="ink" data-below>
        <div className="top"><p className="under">{game.watching || game.id === null ? "Play money on Solana devnet." : `You are ${nameOf(cast[Math.max(0, game.seat)])}. ${npcs === 5 ? "The other five are NPCs." : `${friends(cast.slice(0, game.players.length).filter((_, i) => i !== Math.max(0, game.seat)))} ${npcs ? `The other ${npcs > 1 ? `${NUMBER[npcs].toLowerCase()} are NPCs` : "one is an NPC"}.` : "No NPCs."}`}`}</p><SoundSwitch /></div>
        <Proof game={game} />
      </div>
    </main>
  );
}
