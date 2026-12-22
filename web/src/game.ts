// One visitor's round, from deposit to payout. Everything shown comes from
// accounts on the rollup or on Solana; nothing about the round is made up here.
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import type { TransactionInstruction } from "@solana/web3.js";
import * as bank from "./chain.ts";
import type { Books, Round, Seat, Vault } from "./chain.ts";
import { loadBank, payouts, verify } from "./replay.ts";

export const base = new bank.Rpc(bank.BASE_RPC);
/** Measured on the private rollup. Used only to draw the clock between polls. */
const SLOTS_PER_MS = 0.0983;
export const STAKE = 100_00n;
export const POT = STAKE * BigInt(bank.SEATS);

export type Stage = "hall" | "lobby" | "dealing" | "play" | "reveal";
export type Event =
  | { kind: "statement"; exits: number }
  | { kind: "shout"; seat: number; run: boolean }
  | { kind: "dealt" | "opened" | "shut" | "out" | "paid" };

export type Record = { books: Books; raw: Uint8Array; signature: string };
export type Final = { round: Round; humans: number; vrf: Uint8Array; /** Rollup slot the oracle was asked, or just after. */ askedSlot: bigint; void: boolean };

const store = {
  get: (k: string) => { try { return localStorage.getItem(`bank-run.${k}`); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(`bank-run.${k}`, v); } catch { /* private mode */ } },
};
export { store };

function burner(): Keypair {
  const saved = store.get("key");
  if (saved) return Keypair.fromSecretKey(bank.fromBase64(saved));
  const fresh = Keypair.generate();
  store.set("key", bank.toBase64(fresh.secretKey));
  return fresh;
}

async function ask<T>(service: string, body: unknown): Promise<T> {
  const res = await fetch(`/api?do=${service}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const got = await res.json().catch(() => ({ error: "The bank did not answer. Try again." }));
  if (!res.ok) throw new Error(got.error);
  return got;
}

export class Game {
  me = burner();
  wallet: string | null = store.get("wallet");
  stage: Stage = "hall";
  busy: string | null = null;
  error: string | null = null;
  id: bigint | null = null;
  seat = -1;
  vault: Vault | null = null;
  players: PublicKey[] = [];
  phase = -1;
  round: Round | null = null;
  mine: Seat | null = null;
  startSlot = 0;
  final: Final | null = null;
  record: Record | null = null;
  verified: boolean | null = null;
  /** Milliseconds each step took, for the proof strip. */
  took: { stake?: number; deal?: number; withdraw?: number } = {};
  txs: { stake?: string; seal?: string; withdraw?: string } = {};
  /** Where the clock stood when the player pressed. */
  pressed: number | null = null;
  shouted = 0;
  watching = false;
  /** On the way back into a round that is already running. */
  finding = false;
  /** Whose end a shared link shows, when it is not ours. */
  about = -1;
  /** When the rollup last answered, to notice a dead connection. */
  heard = 0;
  /** A press that has not got through at the first attempt. */
  stuck = false;

  #tee: Promise<bank.Rpc> | null = null;
  #teeSince = 0;
  #clock: { rtt: number; at: number; slot: number }[] = [];
  #seenSlot = 0;
  #hash: { value: string; at: number } | null = null;
  #sent = Math.floor(Math.random() * 256);
  #ticked = 0;
  #run = 0;
  #version = 0;
  #views = new Set<() => void>();
  #ears = new Set<(e: Event) => void>();

  subscribe = (f: () => void) => { this.#views.add(f); return () => void this.#views.delete(f); };
  version = () => this.#version;
  listen = (f: (e: Event) => void) => { this.#ears.add(f); return () => void this.#ears.delete(f); };
  #set(change: Partial<Game> = {}) {
    Object.assign(this, change);
    this.#version++;
    this.#views.forEach((f) => f());
  }
  #emit(e: Event) { this.#ears.forEach((f) => f(e)); }

  /** Development only: put the page in a state so it can be looked at. */
  pretend(change: Partial<Game>, slot?: number, ...events: Event[]) {
    if (slot !== undefined) this.#clock = [{ rtt: 0, at: performance.now(), slot: slot + (change.startSlot ?? this.startSlot) }];
    this.#set(change);
    events.forEach((e) => this.#emit(e));
  }

  /** Log in to the private rollup early, so the first click has less to wait for. */
  warm() {
    if (!this.#tee || Date.now() - this.#teeSince > 20 * 60_000) {
      this.#teeSince = Date.now();
      this.#tee = bank.teeRpc(this.me).catch((e) => { this.#tee = null; throw e; });
      this.#tee.catch(() => {});
      void loadBank().catch(() => {});
    }
    return this.#tee;
  }

  /** Slots since the doors opened, by our best estimate. Negative in the countdown. */
  now(): number {
    if (!this.startSlot || !this.#clock.length) return -300;
    const best = this.#clock.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    return best.slot + (performance.now() - best.at) * SLOTS_PER_MS - this.startSlot;
  }

  setWallet(address: string | null) {
    if (address) new PublicKey(address);
    store.set("wallet", address ?? "");
    this.#set({ wallet: address || null });
  }

  async purse(): Promise<number | null> {
    const a = await base.account(bank.purseOf(this.wallet ? new PublicKey(this.wallet) : this.me.publicKey));
    return a && Number(new DataView(a.data.buffer, a.data.byteOffset).getBigUint64(64, true)) / 100;
  }

  // -------------------------------------------------------------- the way in

  #fresh() {
    this.#run++;
    this.#clock = [];
    this.#seenSlot = this.#ticked = 0;
    Object.assign(this, {
      error: null, id: null, seat: -1, vault: null, players: [], phase: -1, round: null, mine: null, startSlot: 0,
      final: null, record: null, verified: null, took: {}, txs: {}, pressed: null, stuck: false, shouted: 0, watching: false, finding: false, about: -1,
    });
    return this.#run;
  }

  leave = () => {
    this.#fresh();
    store.set("table", "");
    history.replaceState(null, "", location.pathname);
    this.#set({ stage: "hall", busy: null });
  };

  async #guard(stage: Stage, work: (run: number) => Promise<void>) {
    const run = this.#fresh();
    this.#set({ stage });
    try {
      await work(run);
    } catch (e) {
      console.error(e);
      if (run !== this.#run) return;
      this.#set({ error: e instanceof Error ? friendly(e) : String(e), busy: null });
    }
  }

  async #sponsored(service: string, body: object): Promise<bigint> {
    const t0 = performance.now();
    const { id, tx } = await ask<{ id: string; tx: string }>(service, { player: this.me.publicKey.toBase58(), wallet: this.wallet ?? undefined, ...body });
    const signed = Transaction.from(bank.fromBase64(tx) as Buffer);
    // The server wrote this. Sign nothing that would pay our winnings to anyone else.
    const mine = bank.join(this.me.publicKey, this.wallet ? new PublicKey(this.wallet) : this.me.publicKey, BigInt(id));
    const seats = signed.instructions.filter((ix) => bank.isJoin(ix));
    if (seats.length !== Number(service === "open" || service === "join") || seats.some((ix) => !bank.sameStep(ix, mine)) || signed.instructions.some((ix) => bank.isForeign(ix, this.me.publicKey))) throw new Error("The server sent back the wrong deposit, so nothing was signed.");
    signed.partialSign(this.me);
    const raw = signed.serialize();
    const signature = await base.sendRaw(raw);
    this.#set({ txs: { ...this.txs, stake: this.txs.stake ?? signature } });
    await base.confirm(signature, raw);
    this.took.stake ??= Math.round(performance.now() - t0);
    return BigInt(id);
  }

  /** One player, five NPCs, no waiting. */
  playAlone = () => this.#guard("dealing", async (run) => {
    void this.warm();
    const id = await this.#sponsored("open", { alone: true });
    if (run !== this.#run) return;
    store.set("table", id.toString());
    // A round in play always has its own link: to reload, or for a stranger to try the books.
    history.replaceState(null, "", `#table=${id}`);
    this.#set({ id, seat: 0, players: [this.me.publicKey] });
    // If this fails the watch below tries again: the stake is already down.
    await this.#deal(id, 1).catch(console.warn);
    await this.#watch(run);
  });

  /** Open a table and wait for friends. */
  host = () => this.#guard("lobby", async (run) => {
    void this.warm();
    const id = await this.#sponsored("open", {});
    if (run !== this.#run) return;
    store.set("table", id.toString());
    history.replaceState(null, "", `#table=${id}`);
    this.#set({ id, seat: 0 });
    await this.#lobby(run);
  });

  join = (id: bigint) => this.#guard("lobby", async (run) => {
    void this.warm();
    this.#set({ busy: "Taking your place" });
    await this.#sponsored("join", { id: id.toString() });
    if (run !== this.#run) return;
    store.set("table", id.toString());
    const vault = await this.#vault(id).catch(() => null);
    if (run !== this.#run) return;
    this.#set({ id, busy: null });
    if (vault) this.#seated(vault);
    await this.#lobby(run);
  });

  /** Alone, straight into another round. With friends, back to a queue they will find too. */
  again = () => {
    const { id, seat, final } = this;
    const friends = this.players.map((p) => p.toBase58());
    if (id === null || seat < 0 || !final || final.humans < 2) return this.playAlone();
    return this.#guard("lobby", async (run) => {
      void this.warm();
      this.#set({ busy: "Back in the queue" });
      // Two can open it at once. The slower one is refused, waits a moment and joins.
      const sit = (tries: number): Promise<bigint> => this.#sponsored("open", { after: id.toString(), friends }).catch(async (e) => {
        if (!(e instanceof bank.RpcError) || !tries) throw e;
        await bank.sleep(900);
        return sit(tries - 1);
      });
      const next = await sit(3);
      if (run !== this.#run) return;
      store.set("table", next.toString());
      history.replaceState(null, "", `#table=${next}`);
      const vault = await this.#vault(next).catch(() => null);
      if (run !== this.#run) return;
      this.#set({ id: next, busy: null });
      if (vault) this.#seated(vault);
      await this.#lobby(run);
    });
  };

  /** Look at a table from its link, before sitting down or after a reload. */
  visit = (id: bigint) => this.#guard("lobby", async (run) => {
    void this.warm();
    this.#set({ id, busy: "Finding the table" });
    const vault = await this.#vault(id);
    if (run !== this.#run) return;
    if (!vault) return this.#payday(run);
    if (vault.stake !== STAKE) throw new Error("That table asks for a different stake.");
    this.#seated(vault);
    if (vault.locked) {
      this.#set({ busy: null, finding: true, stage: "dealing" });
      return this.#watch(run);
    }
    this.#set({ busy: null });
    await this.#lobby(run);
  });

  async #vault(id: bigint) {
    const a = await base.account(bank.addressesOf(id).vault);
    return a && bank.readVault(a.data);
  }
  #seated(vault: Vault) {
    const seat = vault.players.slice(0, vault.seated).findIndex((p) => p.equals(this.me.publicKey));
    this.#set({ vault, seat, players: vault.players.slice(0, vault.seated), watching: seat < 0 && vault.locked });
  }

  async #lobby(run: number) {
    const id = this.id!;
    while (run === this.#run) {
      const vault = await this.#vault(id).catch(() => this.vault);
      if (run !== this.#run) return;
      if (!vault) throw new Error("This table was closed and every stake was returned.");
      this.#seated(vault);
      if (vault.locked) {
        this.#set({ stage: "dealing" });
        return this.#watch(run);
      }
      if (vault.seated === bank.SEATS && this.seat === 0 && !this.busy) void this.start();
      await bank.sleep(900);
    }
  }

  /** Nobody else is coming. The host gives every stake back and goes home. */
  close = async () => {
    this.#run++; // stop looking at a table that is about to be gone
    this.#set({ busy: "Hold on" });
    try {
      await this.#sponsored("close", { id: this.id!.toString() });
      this.leave();
    } catch (e) {
      console.error(e);
      this.#set({ error: friendly(e as Error), busy: null });
    }
  };

  /** The host shuts the queue; NPCs take the seats nobody came for. */
  start = async () => {
    const [id, humans] = [this.id!, this.vault!.seated];
    this.#set({ busy: "Hold on", error: null });
    try {
      await this.#sponsored("lock", { id: id.toString() });
      await this.#deal(id, humans).catch(console.warn);
    } catch (e) {
      console.error(e);
      this.#set({ error: friendly(e as Error) });
    }
    this.#set({ busy: null });
  };

  /** Seal the books, give every human a private seat, then ask for the drawers. */
  async #deal(id: bigint, humans: number) {
    const t0 = performance.now();
    const tee = await this.warm();
    const seal = await bank.setOut(tee, id, humans, this.me);
    this.#set({ txs: { ...this.txs, seal: this.txs.seal ?? seal } });
    this.took.deal = Math.round(performance.now() - t0);
  }

  // -------------------------------------------------------------- the round

  /** Ask for the table five times a second without waiting for slow answers. */
  async #watch(run: number) {
    const tee = await this.warm();
    const at = bank.addressesOf(this.id!);
    const look = this.seat >= 0 ? [at.table, at.seat(this.seat)] : [at.table];
    let [flying, missing, dealtBy, helpAt] = [0, 0, performance.now() + 4000, performance.now() + 60_000];
    while (run === this.#run && !this.final) {
      if (flying < 4) {
        flying++;
        const sent = performance.now();
        tee.accounts(look).then(({ slot, data }) => {
          if (run !== this.#run || this.final) return;
          const back = (this.heard = performance.now());
          this.#clock = [...this.#clock.slice(-24), { rtt: back - sent, at: (back + sent) / 2, slot }];
          if (slot < this.#seenSlot) return;
          this.#seenSlot = slot;
          if (!data[0]) return void missing++;
          missing = 0;
          this.#see(bank.readTable(data[0]), data[1] ? bank.readSeat(data[1]) : null);
        }).catch(() => {}).finally(() => flying--);
      }
      if (this.phase === bank.Phase.Open) this.#nudge(tee);
      // Nobody set the table, or somebody stopped half way: any player may do it.
      if (this.seat >= 0 && performance.now() > dealtBy && (this.phase < 0 ? missing > 5 : this.phase < bank.Phase.Open)) {
        dealtBy = performance.now() + 6000;
        void this.#deal(this.id!, this.players.length).catch(() => {});
      }
      // A minute and no doors: have the bank look at it, and see if the money is already back.
      if (this.phase < bank.Phase.Open && performance.now() > helpAt) {
        helpAt = performance.now() + 30_000;
        void ask("tidy", { id: this.id!.toString() }).catch(() => {});
        if ((await this.#vault(this.id!).catch(() => this.vault ?? undefined)) === null && !(await findRecord(at.vault).catch(() => null))) throw new Error("This table never opened, so everyone got their $100 back.");
      }
      // The table is gone but we never saw the end, after a reload for example.
      if (missing > 20 && !(await this.#vault(this.id!).catch(() => this.vault))) return this.#payday(run);
      await bank.sleep(this.phase === bank.Phase.Open ? 170 : 250);
    }
  }

  /** The crank posts statements within half a second. Ask for ours right away. */
  #nudge(tee: bank.Rpc) {
    const due = Math.floor((this.now() + 8) / 500);
    if (due > this.#ticked && due > (this.round?.posted ?? 0)) {
      this.#ticked = due;
      void this.#fire(tee, bank.tick(this.id!, this.players.length)).catch(() => {});
    }
    if (!this.#hash || performance.now() - this.#hash.at > 12_000) void this.#freshHash(tee).catch(() => {});
  }
  async #freshHash(tee: bank.Rpc) {
    this.#hash = { value: this.#hash?.value ?? "", at: performance.now() };
    this.#hash = { value: await tee.blockhash(), at: performance.now() };
  }
  /** Sign with a hash we already hold, so a press costs one trip, not two. The
   *  same word shouted twice on one hash would be the same transaction, which
   *  the rollup drops, so each one ends in a counter the program never reads. */
  async #fire(tee: bank.Rpc, ix: TransactionInstruction) {
    if (!this.#hash?.value) await this.#freshHash(tee);
    this.#sent = (this.#sent + 1) % 256;
    ix.data = Uint8Array.of(...ix.data, this.#sent) as Buffer;
    const tx = new Transaction({ feePayer: this.me.publicKey, recentBlockhash: this.#hash!.value }).add(ix);
    tx.sign(this.me);
    return tee.sendRaw(tx.serialize());
  }

  #see(t: bank.Table, mine: Seat | null) {
    const was = this.round;
    const events: Event[] = [];
    if (mine?.dealt && !this.mine?.dealt) events.push({ kind: "dealt" });
    if (was) {
      for (let i = was.said; i < t.round.said; i++) events.push({ kind: "shout", seat: t.round.shouts[i].seat, run: t.round.shouts[i].run });
      if (t.round.posted > was.posted) events.push({ kind: "statement", exits: t.round.statements[t.round.posted - 1] });
    }
    if (mine && mine.exit !== bank.NEVER && (this.mine?.exit ?? bank.NEVER) === bank.NEVER) events.push({ kind: "out" });
    const over = t.phase === bank.Phase.Shut || t.phase === bank.Phase.Void;
    if (over) events.push({ kind: "shut" });
    this.#set({
      phase: t.phase, round: t.round, mine: mine ?? this.mine, startSlot: Number(t.startSlot),
      shouted: Math.max(this.shouted, t.round.shouts.slice(0, t.round.said).filter((s) => s.seat === this.seat).length),
      players: t.players.slice(0, t.humans), error: null, finding: false,
      stage: t.phase >= bank.Phase.Open ? "play" : "dealing",
    });
    if (over) this.#over({ round: t.round, humans: t.humans, vrf: t.vrf, askedSlot: t.startSlot, void: t.phase === bank.Phase.Void });
    events.forEach((e) => this.#emit(e));
  }

  #over(final: Final) {
    const run = this.#run;
    store.set("table", "");
    this.#set({ final, stage: "reveal" });
    void this.#payday(run);
  }

  withdraw = async () => {
    if (this.pressed !== null || this.phase !== bank.Phase.Open || this.seat < 0 || this.now() < 0) return;
    const [t0, run] = [performance.now(), this.#run];
    this.#set({ pressed: this.now() });
    const tee = await this.warm();
    const at = bank.addressesOf(this.id!).seat(this.seat);
    // Pressing twice is harmless, so keep trying until the seat says it is done
    // or the doors shut. Giving up any sooner would ruin somebody in a tunnel.
    while (run === this.#run && !this.final) {
      const seat = await this.#untilOut(tee, at, this.#fire(tee, bank.withdraw(this.me.publicKey, this.id!, this.seat)));
      if (run !== this.#run) return;
      if (seat) {
        this.took.withdraw ??= Math.round(performance.now() - t0);
        const first = (this.mine?.exit ?? bank.NEVER) === bank.NEVER;
        this.#set({ mine: seat, stuck: false });
        if (first && seat.exit !== bank.NEVER) this.#emit({ kind: "out" });
        return;
      }
      this.#hash = null;
      this.#set({ stuck: true });
    }
  };
  /** Ask for the seat while the withdrawal is still on its way, so the answer
   *  costs one trip instead of two or three. */
  #untilOut(tee: bank.Rpc, at: PublicKey, sent: Promise<string>) {
    return new Promise<Seat | null>((done) => {
      let asking = 0;
      const stop = (seat: Seat | null) => { clearInterval(again); clearTimeout(late); done(seat); };
      const again = setInterval(() => {
        if (asking > 5) return;
        asking++;
        tee.accounts([at]).then(({ data }) => {
          const seat = data[0] && bank.readSeat(data[0]);
          if (seat && (seat.exit !== bank.NEVER || seat.late)) stop(seat);
        }).catch(() => {}).finally(() => asking--);
      }, 70);
      const late = setTimeout(() => stop(null), 3000);
      sent.then((withdraw) => this.#set({ txs: { ...this.txs, withdraw } }), (e) => { console.warn(e); setTimeout(() => stop(null), 200); });
    });
  }

  shout = async (run: boolean) => {
    if (this.shouted >= 3 || this.phase !== bank.Phase.Open || this.seat < 0 || this.now() < 0) return;
    this.#set({ shouted: this.shouted + 1 });
    const tee = await this.warm();
    await this.#fire(tee, bank.shout(this.me.publicKey, this.id!, this.seat, run)).catch(() => this.#set({ shouted: this.shouted - 1 }));
  };

  /** Ask for the sealed books with this browser's own valid login. */
  async peek(): Promise<{ rollup: boolean; solana: boolean }> {
    const { books } = bank.addressesOf(this.id!);
    const tee = await this.warm();
    const [rollup, solana] = await Promise.all([tee.account(books, "processed"), base.account(books)]);
    return { rollup: !!rollup, solana: !!solana };
  }

  // -------------------------------------------------------------- the money

  /** Wait for the payout on Solana, then check the round it recorded. */
  async #payday(run: number) {
    const { vault } = bank.addressesOf(this.id!);
    const t0 = performance.now();
    let [settleAt, tidyAt] = [8_000, 20_000];
    while (run === this.#run) {
      const found = await findRecord(vault).catch(() => null);
      if (run !== this.#run) return;
      if (found) return this.#recorded(found);
      const waited = performance.now() - t0;
      // The crank does this. If it has stopped, anyone may, and so do we.
      if (waited > settleAt && this.players.length) {
        settleAt = waited + 10_000;
        void this.warm().then((tee) => tee.send([bank.settle(this.id!, this.players.length)], [this.me])).catch(() => {});
      }
      if (waited > tidyAt) {
        tidyAt = waited * 1.6;
        void ask("tidy", { id: this.id!.toString() }).catch(() => {});
        if (this.final && (await this.#vault(this.id!).catch(() => this.vault ?? {})) === null && !(await findRecord(vault).catch(() => null))) throw new Error("The rollup went quiet, so everyone got their $100 back.");
      }
      if (waited > 9_000 && !this.final) throw new Error("There is no table at that link. It may have closed before it started.");
      await bank.sleep(900);
    }
  }
  async #recorded(record: Record) {
    const { books } = record;
    const seat = this.seat >= 0 ? this.seat : books.players.slice(0, books.humans).findIndex((p) => p.equals(this.me.publicKey));
    store.set("table", "");
    this.#set({
      record, seat, busy: null, stage: "reveal", players: books.players.slice(0, books.humans),
      final: this.final ?? { round: books.round, humans: books.humans, vrf: books.vrf, askedSlot: books.askedSlot, void: books.round.shut === bank.NEVER },
    });
    this.#emit({ kind: "paid" });
    if (!this.watching) void ask("tidy", {}).catch(() => {}); // and look in on tables that others left half done
    this.#set({ verified: await verify(books, record.raw).catch(() => null) });
  }

  /** Show any finished round from its payout transaction alone. */
  replay = (signature: string, seat: number) => this.#guard("dealing", async (run) => {
    this.#set({ busy: "Reading the round from Solana", watching: true });
    const found = await recordOf(signature).catch((e) => { if (e instanceof bank.RpcError) return null; throw e; });
    if (run !== this.#run) return;
    if (!found) throw new Error("That link does not lead to a finished round.");
    // Only the browser that held the seat may say "you".
    this.#set({ id: found.books.id, about: seat >= 0 && seat < bank.SEATS ? seat : -1 });
    await this.#recorded(found);
  });

  payoutOf(seat: number): number {
    if (!this.final || seat < 0) return 0;
    if (this.final.void) return Number(STAKE) / 100;
    return Number(payouts(this.final.round, POT)[seat]) / 100;
  }
}

type Logged = { meta: { err: unknown; logMessages: string[] } } | null;
async function recordOf(signature: string): Promise<Record | null> {
  const tx = await base.call<Logged>("getTransaction", [signature, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 1 }]);
  const found = tx && !tx.meta.err && bank.recordFromLogs(tx.meta.logMessages);
  return found ? { ...found, signature } : null;
}
async function findRecord(vault: PublicKey): Promise<Record | null> {
  const list = await base.call<{ signature: string; err: unknown }[]>("getSignaturesForAddress", [vault.toBase58(), { limit: 6, commitment: "confirmed" }]);
  for (const { signature, err } of list) {
    const found = err ? null : await recordOf(signature);
    if (found) return found;
  }
  return null;
}

function friendly(e: Error): string {
  if (/fetch|network|load failed/i.test(e.message)) return "The connection dropped. Check your signal and try again.";
  if (e instanceof bank.RpcError || /did not land/.test(e.message)) return "Devnet did not take that transaction. Your play money is safe. Try again.";
  return e.message;
}
