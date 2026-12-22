// Development only: show any screen without the network, for screenshots.
// Rounds here come from the program's own code, run in this page.
import { Keypair } from "@solana/web3.js";
import { NEVER, readRound } from "./chain.ts";
import type { Round, Seat, Vault } from "./chain.ts";
import type { Event, Game } from "./game.ts";
import { loadBank, replay } from "./replay.ts";

export async function demo(game: Game, q: URLSearchParams) {
  const bank = await loadBank();
  const id = BigInt(q.get("id") ?? 7);
  const exit = q.has("exit") ? Number(q.get("exit")) : NEVER;
  const from = Number(q.get("at") ?? -300);
  const vrf = Uint8Array.from({ length: 32 }, (_, i) => (Number(q.get("seed") ?? 3) * 97 + i * 31) % 256);
  const whole = (e: number): Round => readRound(replay(bank, vrf, 1, 100, 2n ** 60n, e === NEVER ? [] : [{ slot: e, seat: 0, kind: 2 }]));
  const me = game.me.publicKey;
  const others = Array.from({ length: 5 }, () => Keypair.generate().publicKey);
  const mine = (at: number): Seat => ({ id, index: 0, bump: 0, player: me, dealt: true, drawer: whole(exit).drawers[0], exit: at, late: false });
  const vault = (seated: number) => ({ id, seated, locked: false, players: [me, ...others] }) as unknown as Vault;
  const base = { id, seat: q.has("watch") ? -1 : 0, players: [me], startSlot: 1000, watching: false };
  switch (q.get("demo")) {
    case "lobby": return game.pretend({ stage: "lobby", ...base, vault: vault(Number(q.get("seated") ?? 1)) });
    case "invited": return game.pretend({ stage: "lobby", ...base, seat: -1, vault: vault(2) });
    case "trouble": return game.pretend({ stage: "lobby", error: "The connection dropped. Check your signal and try again." });
    case "dealing": return game.pretend({ stage: "dealing", ...base, took: { stake: 1900 }, txs: { stake: "x" } });
    case "reveal": return game.pretend({ stage: "reveal", ...base, final: { round: whole(exit), humans: 1, vrf, askedSlot: 2n ** 60n, void: q.has("void") }, pressed: exit === NEVER ? null : exit });
  }
  let gone = exit;
  let was = 0, posted = 0;
  const seen = (now: number): Round => {
    const r = whole(gone);
    return { ...r, posted: r.statements.findIndex((_, i) => (i + 1) * 500 > now), said: r.shouts.slice(0, r.said).filter((s) => s.slot <= now).length };
  };
  const t0 = performance.now();
  const clock = () => from + (performance.now() - t0) * 0.0983;
  Object.assign(game, { withdraw: async () => { if (gone === NEVER) { gone = Math.round(clock()) + 20; game.pretend({ pressed: clock() }); } }, shout: async () => {} });
  posted = seen(from).posted;
  was = seen(from).said;
  game.pretend({ stage: "play", ...base, phase: 4, round: seen(from), mine: q.has("watch") ? null : mine(NEVER) }, from);
  const id2 = setInterval(() => {
    const now = clock();
    const r = seen(now);
    const events: Event[] = [];
    for (let i = was; i < r.said; i++) events.push({ kind: "shout", seat: r.shouts[i].seat, run: r.shouts[i].run });
    if (r.posted > posted) events.push({ kind: "statement", exits: r.statements[r.posted - 1] });
    if (gone <= now && game.mine?.exit === NEVER) events.push({ kind: "out" });
    [was, posted] = [r.said, r.posted];
    if (now >= r.shut) {
      clearInterval(id2);
      return game.pretend({ stage: "reveal", final: { round: whole(gone), humans: 1, vrf, askedSlot: 2n ** 60n, void: false } });
    }
    game.pretend({ round: r, mine: q.has("watch") ? null : mine(gone <= now ? gone : NEVER) }, undefined, ...events);
  }, 120);
}
