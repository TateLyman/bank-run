// Everything before the doors open: the front of the bank, the lobby, the deposit.
import { useEffect, useMemo, useState } from "react";
import { CAST, STRANGER, castFor } from "./cast.ts";
import type { Game } from "./game.ts";
import { SEATS } from "./chain.ts";
import { Fine, Portrait, Proof, money } from "./parts.tsx";
import { sound } from "./sound.ts";
import { findWallets } from "./wallet.ts";

const Facade = () => (
  <svg className="facade" viewBox="0 0 400 250" aria-hidden>
    <defs>
      <pattern id="flute" width="6" height="8" patternUnits="userSpaceOnUse"><path d="M1.500 0v8" stroke="#231a10" strokeWidth=".9" opacity=".35" /></pattern>
      <pattern id="shade" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0v5" stroke="#231a10" strokeWidth="1.300" opacity=".4" /></pattern>
    </defs>
    <g stroke="#231a10" strokeWidth="2.600" strokeLinejoin="round">
      <path d="M200 6 376 66H24z" fill="#e9d9b8" /><path d="M200 22 326 62H74z" fill="url(#shade)" stroke="none" />
      <circle cx="200" cy="46" r="13" fill="#e6c46a" />
      <path d="M200 38v8l6 4" fill="none" strokeLinecap="round" />
      <path d="M24 66h352v30H24z" fill="#12372a" />
      <path d="M34 96h332v132H34z" fill="#d8c49a" /><path d="M34 96h332v16H34z" fill="url(#shade)" stroke="none" />
      {[44, 106, 262, 324].map((x) => (
        <g key={x}><path d={`M${x} 104h32v112h-32z`} fill="#f6edd8" /><path d={`M${x + 4} 104h24v112h-24z`} fill="url(#flute)" stroke="none" /><path d={`M${x - 4} 96h40v9h-40zM${x - 4} 214h40v12h-40z`} fill="#f6edd8" /></g>
      ))}
      <path d="M150 228V128q0-22 50-22t50 22v100z" fill="#1f5a43" />
      <path d="M200 107v121M160 136h30v36h-30zM210 136h30v36h-30zM160 182h30v36h-30zM210 182h30v36h-30z" fill="none" />
      <circle cx="194" cy="178" r="3.600" fill="#e6c46a" /><circle cx="206" cy="178" r="3.600" fill="#e6c46a" />
      <path d="M18 226h364v12H18zM6 238h388v12H6z" fill="#e9d9b8" />
    </g>
    <text x="200" y="87" textAnchor="middle" fill="#e6c46a" fontFamily="Ultra" fontSize="16.500" letterSpacing="1">PERFECTLY SAFE SAVINGS</text>
  </svg>
);

export function Hall({ game }: { game: Game }) {
  const [purse, setPurse] = useState<number | null>(null);
  useEffect(() => {
    let on = true;
    setPurse(null);
    game.purse().then((n) => on && setPurse(n)).catch(() => {});
    return () => { on = false; };
  }, [game.wallet]);
  return (
    <main className="hall">
      <h1 className="wood"><span>Bank</span> <span>Run</span></h1>
      <p className="lede">Six depositors. One secret pile of cash. The longer you stay, the more you take. Stay too long and you lose the lot.</p>
      <div className="street">
        <Facade />
        <div className="crowd">{[CAST[1], CAST[0], CAST[5], STRANGER, CAST[2], CAST[3], CAST[6]].map((c, i) => <Portrait key={c.name} who={c} mood={(["uneasy", "shout", "uneasy", "calm", "panic", "shout", "uneasy"] as const)[i]} />)}</div>
      </div>
      <button className="brass" onClick={() => { sound.wake(); sound.play("bell"); void game.playAlone(); }}>
        Deposit $100
        <small>play money, no wallet, no sign-up</small>
      </button>
      <button className="paper" onClick={() => void game.host()}>Bring friends <small>up to six, by link</small></button>
      <Winnings game={game} purse={purse} />
      <Fine />
    </main>
  );
}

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
    <section className="winnings">
      <p>
        {game.wallet ? <>Winnings go to <b>{game.wallet.slice(0, 4)}…{game.wallet.slice(-4)}</b></> : "Winnings are kept in this browser"}
        {purse !== null && <>, which holds <b>{money(purse)}</b></>}.{" "}
        <button className="link" onClick={() => (game.wallet ? game.setWallet(null) : setOpen(!open))}>{game.wallet ? "Keep them here instead" : "Use my wallet"}</button>
      </p>
      {open && (
        <div className="choose">
          {wallets.map((w) => <button key={w.name} className="paper" onClick={() => w.connect().then(use, () => setNote(`${w.name} did not share an address.`))}><img src={w.icon} alt="" width="20" height="20" /> {w.name}</button>)}
          <form onSubmit={(e) => { e.preventDefault(); use(typed); }}>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="or paste a Solana address" aria-label="Solana address for winnings" spellCheck={false} />
            <button className="paper">Save</button>
          </form>
          <p className="fine">Only the address is read. You will never be asked to sign.</p>
        </div>
      )}
      {note && <p className="fine">{note}</p>}
    </section>
  );
}

export function Lobby({ game }: { game: Game }) {
  const [copied, setCopied] = useState(false);
  const { vault, seat, busy, error } = game;
  const link = game.id === null ? "" : `${location.origin}/#table=${game.id}`;
  const cast = castFor(game.id ?? 0n, seat);
  const share = async () => {
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ title: "Bank Run", text: "The bank is running out of cash. Come and queue.", url: link });
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch { /* closed the sheet */ }
  };
  if (error) return <Trouble game={game} />;
  if (!vault) return <main className="notice"><h2>{busy ?? "Opening a table"}</h2><Dots /></main>;
  return (
    <main className="notice">
      <h2>{seat < 0 ? "You are invited to a bank run" : seat === 0 ? "Your table is open" : "You are in the queue"}</h2>
      <p>{seat < 0 ? "Each depositor puts in $100 of play money. No wallet and no sign-up." : seat === 0 ? "Send the link. NPCs take any seat still empty when you start." : "Waiting for the host to start."}</p>
      <div className="bench">
        {Array.from({ length: SEATS }, (_, i) => (
          <figure key={i} className={i < vault.seated ? "" : "empty"}>
            <Portrait who={cast[i]} mood="calm" />
            <figcaption>{i === seat ? "You" : cast[i].first}<small>{i === seat ? "ready" : i < vault.seated ? "human" : "empty"}</small></figcaption>
          </figure>
        ))}
      </div>
      {seat < 0 ? (
        <button className="brass" disabled={!!busy} onClick={() => { sound.wake(); void game.join(game.id!); }}>Deposit $100<small>and join the queue</small></button>
      ) : (
        <>
          <button className="paper" onClick={share}>{copied ? "Link copied" : "Send the link"}<small>{link.replace(/^https?:\/\//, "").slice(0, 44)}</small></button>
          {seat === 0 && <button className="brass" disabled={!!busy} onClick={() => { sound.wake(); void game.start(); }}>{busy ?? "Open the doors"}<small>{SEATS - vault.seated > 0 ? `with ${SEATS - vault.seated} NPC${SEATS - vault.seated > 1 ? "s" : ""}` : "everyone is here"}</small></button>}
        </>
      )}
      <Fine />
    </main>
  );
}

const Dots = () => <p className="dots" aria-hidden><i /><i /><i /></p>;

export function Trouble({ game }: { game: Game }) {
  return (
    <main className="notice">
      <h2>The bank regrets</h2>
      <p>{game.error}</p>
      <button className="brass" onClick={game.leave}>Back to the street</button>
      <Fine />
    </main>
  );
}

/** A few seconds of real work, shown as the passbook being stamped. */
export function Dealing({ game }: { game: Game }) {
  if (game.error) return <Trouble game={game} />;
  if (game.watching && game.busy) return <main className="notice"><h2>{game.busy}</h2><Dots /></main>;
  const alone = game.players.length < 2;
  const steps: [string, string, boolean][] = [
    ["Your $100 goes in", alone ? "Five NPC depositors put in the same." : "Everyone puts in the same.", !!game.took.stake || game.phase >= 0],
    ["The books are sealed", "Nobody can see the cash, or who leaves. Not even this page.", !!game.txs.seal || game.phase >= 2],
    ["The cash is counted", "An oracle fills six drawers at random. You get to look inside one.", game.phase >= 4 || !!game.mine?.dealt],
  ];
  const at = steps.findIndex((s) => !s[2]);
  return (
    <main className="notice passbook">
      <h2>Deposit book</h2>
      <ol>{steps.map(([what, why, done], i) => (
        <li key={what} className={done ? "done" : i === at ? "doing" : ""}><b>{what}</b><span>{why}</span><em aria-hidden>{done ? "DONE" : ""}</em></li>
      ))}</ol>
      <Proof game={game} />
    </main>
  );
}
