// Everything before the doors open: the street, the queue, the deposit.
import { useEffect, useMemo, useState } from "react";
import type { Game } from "./game.ts";
import { SEATS } from "./chain.ts";
import { Proof, REPO, money, useScene } from "./parts.tsx";
import type { Who } from "./puppets.ts";
import { isWide, queue, solo } from "./scenes.ts";
import { sound } from "./sound.ts";
import { WHO, calmer, stage } from "./stage.ts";
import { NUMBER, castFor, nameOf } from "./story.ts";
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
          <p className="under">Play money on Solana devnet. No wallet, no sign-up.</p>
        </div>
      </div>
      <div className="ink more">
        <section>
          <h2>How it goes</h2>
          <p>Six of you put $100 in a bank. It has a secret pile of cash, and it burns down every second. Your share grows the longer you stay.</p>
          <p>Every five seconds the bank says how many have left. It never says who. Each one who leaves burns five more seconds of cash.</p>
          <p>Shout that it’s safe. Shout run. Nobody checks. When the cash is gone the doors shut, and those outside split all $600.</p>
        </section>
        <section>
          <h2>Bring friends</h2>
          <p>Up to six of you, by link. NPCs fill the empty places.</p>
          <button className="second" onClick={() => { sound.wake(); void game.host(); }}>Open a table</button>
        </section>
        <Winnings game={game} purse={purse} />
        <section>
          <h2>Who can see what</h2>
          <p>The cash, and who has left, sit in a private rollup until the doors shut. Not even this page can read them. Then everything lands on Solana, where you can check it.</p>
          <p><a href={REPO}>Read the code</a></p>
          <p><a href="/bank-run.mp4">Watch a real round, 63 seconds with sound</a></p>
        </section>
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
      <p>{game.wallet ? `They go to ${game.wallet.slice(0, 4)}…${game.wallet.slice(-4)}` : "They are kept in this browser"}{purse !== null && `, which holds ${money(purse)}`}. They are play-money tokens on devnet, worth nothing.</p>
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

/** Seats as people: the ones sitting are on stage, the rest are not here yet. */
function useQueue(who: Who[], known: boolean) {
  const [seen] = useState(() => new Set<Who>());
  const here = known ? who : [];
  useScene(queue(), "calm", []);
  useEffect(() => {
    for (const w of WHO) {
      const [is, was] = [here.includes(w), seen.has(w)];
      if (is && !was) {
        seen.add(w);
        const from = !isWide() && stage.of(w)[0]?.x < stage.w / 2 ? -1 : 1; // never across the words
        if (calmer()) stage.of(w).forEach((p) => (p.on = true));
        else stage.arrive(w, from, seen.size * 0.16);
        sound.play("felt", { delay: seen.size * 0.16 + 0.5 });
      }
      if (!is) stage.of(w).forEach((p) => (p.on = false));
    }
    stage.touch();
  }, [here.join()]);
}

export const Lobby = ({ game }: { game: Game }) => (game.error ? <Trouble game={game} /> : <Waiting game={game} />);
function Waiting({ game }: { game: Game }) {
  const [copied, setCopied] = useState(false);
  const { vault, seat, busy } = game;
  const link = game.id === null ? "" : `${location.origin}/#table=${game.id}`;
  const cast = castFor(game.id ?? 0n);
  // Until somebody comes, there is only the bank, and the crowd outside it.
  const alone = seat <= 0 && (vault?.seated ?? 1) < 2 && !(vault && seat < 0);
  useQueue(alone ? [] : cast.slice(0, vault?.seated ?? 0), !!vault);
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
    : seat === 0 ? [empty === 5 ? "The bank is open" : `${NUMBER[vault.seated]} in the queue`, "Send the link. NPCs take the empty places."]
    : [`You are ${nameOf(cast[seat])}`, `${NUMBER[vault.seated]} in the queue. The host opens the doors.`];
  return (
    <main className="hero">
      <header data-above role="status">
        <h1 className="line">{title}</h1>
        <p className="lede">{line}</p>
      </header>
      <div className="ink" data-below>
        {vault && seat < 0 && <button className="go" disabled={!!busy} onClick={() => { sound.wake(); sound.play("coins"); void game.join(game.id!); }}>Put in $100</button>}
        {vault && seat >= 0 && <button className="second" onClick={share}>{copied ? "Link copied" : "Send the link"}</button>}
        {vault && seat === 0 && <button className="go" disabled={!!busy} onClick={() => { sound.wake(); void game.start(); }}>{busy ?? "Open the doors"}</button>}
        {vault && seat === 0 && !busy && <p className="under">{empty ? `You start with ${NUMBER[empty].toLowerCase()} NPC${empty > 1 ? "s" : ""}.` : "Everyone is here."}</p>}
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
  useQueue(game.id === null ? ["hoopoe"] : cast, true);
  useEffect(() => {
    const id = setInterval(() => { sound.music(true); sound.crowd(0); }, 400);
    return () => clearInterval(id);
  }, []);
  const [title, line] = game.watching && game.busy ? [game.busy, "Every finished round stays on the chain."]
    : !game.took.stake && game.phase < 0 ? ["Your $100 is going in", "So is everyone else’s."]
    : !game.txs.seal && game.phase < 2 ? ["The books are being sealed", "Nobody can see who leaves. Not even this page."]
    : ["The cash is being counted", "It will not tell you how much. Only your own drawer."];
  const npcs = SEATS - Math.max(1, game.players.length);
  return (
    <main className="hero">
      <header data-above role="status">
        <h1 className="line">{title}</h1>
        <p className="lede">{line}</p>
      </header>
      <div className="ink" data-below>
        <p className="under">{game.watching || game.id === null ? "Play money on Solana devnet." : `You are ${nameOf(cast[Math.max(0, game.seat)])}. ${npcs === 5 ? "The other five are NPCs." : npcs ? `${NUMBER[npcs]} of the others ${npcs > 1 ? "are NPCs" : "is an NPC"}.` : "Everyone else is human."}`}</p>
        <Proof game={game} />
      </div>
    </main>
  );
}
