![Bank Run](docs/header.png)

# Bank Run

**What if a bank run was a party game?**

**[Play it now](https://bank-run-sigma.vercel.app)**, one click, no wallet. Or [watch a real round](https://bank-run-sigma.vercel.app/bank-run.mp4), 60 seconds with sound.

Six depositors put $100 each into a bank that is secretly running out of cash. One button gets you out: Withdraw. The longer you wait, the more you take. When the cash is gone the doors shut, and anyone still inside pays for everyone who got out.

Nobody can see who has left. Every five seconds the bank admits how many. In between, anyone can shout "It's safe!" or "Run!", and anyone can lie. The NPCs believe people. When it is over, the game reads the lies back.

It runs on Solana devnet with play money, inside a MagicBlock Private Ephemeral Rollup. Without the private rollup there is no game: if the drawers or the withdrawals could be read, everyone would know when to leave.

![Your friend is still inside. The hoopoe says it's safe. The doors shut. The replay shows that the hoopoe had left three seconds before it said so.](docs/round.gif)

A real devnet round, 22 December 2026, with our script on both pages: yours, and a friend's at the size of a phone. [Its payout on Solana](https://explorer.solana.com/tx/2wMkQkVtp1rApXFEvEhxAm7rWKYygMWcFgj6Zi2mLjtQD2chbmoag9AQUeTxTTv5nPBcZwDBs5YeTnN9ZFzQv9zZ?cluster=devnet) holds the whole round. The film skips 16 seconds of waiting, and says so.

## Try it in 30 seconds

1. Open [bank-run-sigma.vercel.app](https://bank-run-sigma.vercel.app) and press **Put in $100**. There is no wallet, no sign-up and nothing to approve.
2. You get one drawer to look in. The other five are hidden.
3. Watch your share grow. Press **Withdraw** before the cash runs out. Half of all rounds are over in 36 seconds.

Empty seats are filled by NPCs, and the game says so wherever they appear. Press **Or play with friends** to get a link. Whoever opens it takes one of those seats.

## 60-second check for judges

| Claim | How to check it |
|---|---|
| It is a real round on Solana | At the end press **What happened**, then open the payout transaction |
| Nobody can read the books | Start a round, copy the address from your browser’s bar and open it in a private window. That is a stranger. Its page has one button, **Read the books**. It sends a real request with its own valid login, and the rollup answers `null`. Players get the same button once they are out |
| The round follows from the oracle's number, to the last byte | The end screen replays it with the program's own code and compares every byte with what Solana recorded. We could not have picked the number: only MagicBlock's VRF program can call [`on_deal`](programs/bank-run/src/lib.rs#L458) |
| Payouts match stakes | `cd web && npm install && node scripts/replay.ts` reads 116 finished rounds back from Solana, with no key, in a few seconds, and replays and adds up each one. They are listed in [`evidence/rounds.json`](evidence/rounds.json) |
| The code here is the code on Solana | `cargo build-sbf --tools-version v1.57 --arch v3` in `programs/bank-run` gives the deployed bytes, SHA-256 `2ac67df8d4006b870afaaaf344de0d67b93a397c9a2d7fbe15ac6b30381d4429` |
| Nobody got in, from outside or from the next seat | 39 attempts by a stranger, a visitor with no login, a rival at the table and a player who had already left, with the raw answers, in [`evidence/privacy.json`](evidence/privacy.json) |

Program: [`H8KgAGRT6q1HK63KjN4QcFLKS7Y8kvsVE3UXtkZMpre7`](https://explorer.solana.com/address/H8KgAGRT6q1HK63KjN4QcFLKS7Y8kvsVE3UXtkZMpre7?cluster=devnet)

## How a round works

1. **Stake.** When you play alone, one Solana transaction opens a table, takes $100 of play money from every seat into a vault, and delegates `Books` to the private rollup. With friends, each guest's stake is a transaction of its own. The vault itself never leaves Solana.
2. **Seal.** On the rollup, `Books` gets a permission with no members, so no login can read it. Each player gets a private `Seat` that only they can read. Only then is randomness requested, so a secret is never written somewhere readable.
3. **Deal.** VRF fills six drawers with 0 to 20 seconds of cash each, and draws every NPC's nerve. It also settles when each NPC will shout and whether it will lie, before the doors open, so a shout never tells you who has left.
4. **Run.** Every second burns cash. Every withdrawal burns five seconds more. The doors shut the instant `seconds + 5 × withdrawals` reaches the total in the drawers. A withdrawal at second *t* earns *t*⁴ shares of the $600.
5. **Shut.** The result is published, the temporary accounts are closed and `Books` is committed to Solana.
6. **Pay.** Solana pays the winners in the same step, as a scheduled action. The full round goes into that transaction's log, and the rent goes back.

If nobody gets out, everyone is refunded. There is no house edge: what is paid out always equals what was put in. If the rollup never answers, anyone can have every stake refunded from the vault after 15 minutes. A table that has not been dealt within ten can no longer be, so nobody is playing when that happens. [We tried it](evidence/stuck.json).

All timing lives in one pure function, [`advance`](crates/bank-core/src/lib.rs#L254), shared by the program, the simulator and the browser. It applies departures, statements and the collapse in exact slot order, so it makes no difference when the crank fires.

## What MagicBlock does here

| Piece | What it does | Why the game needs it | Code | On devnet |
|---|---|---|---|---|
| Private Ephemeral Rollup | Holds `Books` and each `Seat` where only the right login can read them | If drawers or withdrawals were public, there would be nothing to guess | [`seal`](programs/bank-run/src/lib.rs#L267), [`take_seat`](programs/bank-run/src/lib.rs#L363) | [39 attempts to read them](evidence/privacy.json) |
| Delegation | Hands `Books` to the TEE validator in the staking transaction | One signature takes a table from Solana to the rollup | [`send_in`](programs/bank-run/src/lib.rs#L191) | [stake and delegate](https://explorer.solana.com/tx/2ZsZmKj24Us3ksFBmhuugGuaZUiW3tbjWdWp2bXEVfZyz4MCFV3mPKZ3Hz5ypvFe4Qd3ETYH3mzxJGaCqDR3o7Na?cluster=devnet) |
| VRF | Draws the drawers and the NPCs' nerve | Nobody can know when the bank dies, us included | [`deal`](programs/bank-run/src/lib.rs#L409), [`on_deal`](programs/bank-run/src/lib.rs#L458) | The oracle's number is in every payout log |
| 10 ms blocks, no fees | Orders withdrawals to the hundredth of a second | After a statement several people press at once, and the order decides who is ruined | [`withdraw`](programs/bank-run/src/lib.rs#L507) | Slots of every withdrawal in [`rounds.json`](evidence/rounds.json) |
| Hydra crank | Ticks every half second, posts statements, shuts the doors, settles | The bank keeps time with no server and no open browser tab | [`seal`](programs/bank-run/src/lib.rs#L322), [`tick`](programs/bank-run/src/lib.rs#L470) | 104 of 104 rounds settled by themselves |
| Ephemeral accounts | Create `Table` and `Seat` on the rollup only | Opening a round takes one Solana transaction instead of many | [`take_seat`](programs/bank-run/src/lib.rs#L363) | Closed again in [`settle`](programs/bank-run/src/lib.rs#L541) |
| Commit with a Magic Action | Brings `Books` home and runs the payout with it | Winnings are real tokens in your wallet about three and a half seconds after the doors | [`settle`](programs/bank-run/src/lib.rs#L633), [`payout`](programs/bank-run/src/lib.rs#L207) | [payout, sent by the rollup](https://explorer.solana.com/tx/4TJvSR9EQs9Dr4KbdkhSfZkvjL3bhTZ9vriaSnmvWDahbmWbtuAKqKhLpYgidGQUPE7sJaiwREXPFRFhE3eiZvDr?cluster=devnet) |

`withdraw` writes only to private accounts and never fails for being late. A public write or a failed transaction would have told the table that somebody had pressed the button.

## Measured

From [`evidence/rounds.json`](evidence/rounds.json): 104 rounds played by our own scripts on devnet on 22 December 2026, with one to six scripted players, who also shout, and NPCs in the other seats. These are our test runs. Nobody else played them.

| | Median | 95th percentile |
|---|---|---|
| Withdrawal, from pressing to confirmed | 498 ms | 966 ms |
| Slots from sending a withdrawal to its landing | 28 | 48 |
| Stake confirmed on Solana | 1,190 ms | 6,858 ms |
| Oracle's number, from asking to having all six drawers full | 510 ms | 560 ms |
| Doors shut to winners paid on Solana | 3,500 ms | 4,197 ms |
| Length of a round | 36.0 s | 48.0 s |

| | |
|---|---|
| Payouts matched stakes to the last unit | 104 of 104 |
| Replay in the program's own code matched byte for byte | 104 of 104 |
| Paid by the rollup with no help from us | 104 of 104 |
| Attempts that failed and were run again | 0 |

The scripts ran in a cloud machine behind a proxy, so the times include its distance from the rollup.

From [`evidence/browser.json`](evidence/browser.json): 12 rounds our script played through this site in headless Chrome on 22 December 2026, against five NPCs, at phone, tablet and desktop sizes. All 12 were paid on Solana, all 12 replays matched, and the page threw no errors.

| | Median | Slowest |
|---|---|---|
| Opening the page to the button | 1,298 ms | 2,632 ms |
| Pressing **Put in $100** to the round | 6,038 ms | 7,871 ms |
| Pressing **Put in $100** to the doors opening | 7,619 ms | 8,251 ms |
| Withdrawal, from pressing to the page saying so (10 withdrawals) | 855 ms | 1,000 ms |

The proxy slows each request from Chrome on that machine, so a browser on an ordinary connection should see shorter times.

## Is it a fair game?

`cargo run --release -p sim` plays 300,000 rounds for each plan with the program's own code. Results are in [`evidence/simulator.json`](evidence/simulator.json). One player against five NPCs:

| Plan | Back per $1.00 | How often you are ruined |
|---|---|---|
| Use your drawer and the statements | $1.152 | 20% |
| Ignore your drawer | $1.099 | 17% |
| Ignore the statements | $1.002 | 23% |
| Always leave at 20 seconds | $0.518 | 1% |
| Panic at 8 seconds | $0.073 | 0% |
| Never leave | $0.007 | 99% |

NPCs believe people. Each time you shout "It's safe!", every NPC still inside holds on about two seconds longer, and "Run!" sends it out two seconds sooner. These are the best plans we could find with three shouts:

| What you do | Back per $1.00 | How often you are ruined |
|---|---|---|
| Read both clues, say nothing | $1.152 | 20% |
| Read both, shout "It's safe!" at the start | $1.224 | 12% |
| Read both, shout "It's safe!" at 25 seconds | $1.277 | 14% |
| Read both, shout "It's safe!" once you are out | $1.184 | 20% |
| Read both, shout "Run!" at the start | $1.194 | 22% |
| Read nothing, say nothing, leave by the clock | $0.970 | 26% |
| Read nothing, shout "It's safe!" at 25 seconds, leave by the clock | $1.149 | 16% |

So lying pays. A good lie and a stopwatch do about as well as reading both clues in silence, and lying while you read beats either.

Across all six seats, 24% are still inside when the doors shut in a round with the best plan. Both clues are worth money, waiting blindly is not, and no row had a single payout mismatch. NPCs see only what a player sees: their own drawer, the statements and the shouts.

While you play, a line under your shares says what leaving now "usually pays". That is a guess and the only one on the screen. It is the middle result of the simulated rounds with the same clock and the same count, out of four million (`cargo run --release -p sim -- usual`), and it knows nothing about the round you are in.

## Trying to break in

**The secrets.** [`web/scripts/breakin.ts`](web/scripts/breakin.ts) plays a live table with two people and sets four kinds of spy on it: a stranger with a valid rollup login, a visitor with none, the rival in the next seat, and a player who has already left. They ask for the accounts directly, read their histories, follow the oracle, subscribe to every feed, simulate transactions, run a [hostile program](programs/peek/src/lib.rs) that tries to log the books, and count compute units to guess at departures. That is 39 attempts. None gave away a drawer, a departure or the moment the doors would shut. Two controls that should work did.

One thing can be learnt. Whoever holds the signature of a withdrawal can ask the rollup which slot it landed in. Only the browser that sent it has that signature, and the script records this case separately. The raw answers are in [`evidence/privacy.json`](evidence/privacy.json).

**The money.** [`web/scripts/grief.ts`](web/scripts/grief.ts) plays the spoiler. It gives away its own token account in the middle of a round to jam the payout, tries to refund a table before its 15 minutes are up, and closes a table that is not its own. All 6 checks passed: the honest player was paid by the rollup on time and the spoiler lost their share. See [`evidence/money.json`](evidence/money.json).

## What doesn't work yet

- It is devnet only, with play dollars that are worth nothing.
- MagicBlock's public crank keeps the time. If it stops, the players' own browsers and our server do its work, more slowly.
- The site's sponsor wallet pays for every round. If it runs out of devnet SOL, or too many people play in one hour, new tables wait.
- Your playing key lives in the browser's storage. Clear it in the middle of a round and you can no longer withdraw. You can name another wallet for the winnings before you stake.
- Who staked at a table is public on Solana, as is the moment the round ends. What happens in between is not.
- People can team up. Friends on a call, or one person in several seats, can add up the drawers they see and beat everyone else. The rollup hides the books from the table, not from people who tell each other. Play it with people you would play cards with.
- Alone, there is nothing to read in the voices. An NPC lies half the time, at random, so that its shouts never give away who has left. Your own shouts always pay, because NPCs believe people. Both change when friends sit down.
- We have not watched a round between six practised people. The simulator covers six people who all follow the same simple rule.
- There is no matchmaking. You play NPCs, or people you send the link to.
- The program has not been audited.

## What you have to trust

- **The rollup's operator and its hardware.** The secrets sit in a trusted execution environment run by MagicBlock. If the enclave were broken, or its operator could see inside, they could read the drawers. They could also write a false result, and so choose which of the six gets paid. They could not pay anyone who had not staked, or take more than the table holds: the vault stays on Solana, and pays only the wallets named when the stakes went in.
- **The oracle**, to be unpredictable. Its number is recorded, so anyone can replay a round, but only the proof checked by the VRF program shows that it was not chosen.
- **The upgrade key.** We can still change this program. A finished version would give that up.
- **Not our server.** It pays the opening fees and hands out play money. It never sees a drawer, and it cannot withdraw for you. It writes the staking transaction, so your browser [checks where the winnings go](web/src/game.ts#L168) before it signs.

## Run it yourself

You need Rust 1.89, the Solana CLI 4.4 or later, Node 24 and a devnet key with a little SOL.

```sh
cargo test -p bank-core                 # the rules
cargo run --release -p sim > evidence/simulator.json
cargo run --release -p sim -- usual > web/src/usual.json

cd web && npm install
export SPONSOR=path/to/devnet-key.json
node scripts/round.ts                   # one whole round, printed as it happens
node scripts/evidence.ts 104 8          # rewrites evidence/rounds.json
node scripts/browser.ts <address> 12 3  # rewrites evidence/browser.json, needs Playwright
node scripts/replay.ts                  # replays every recorded round from Solana, needs no key
node scripts/grief.ts                   # rewrites evidence/money.json
PEEK=6gVkSMraL2BaTXVEmvHZVqtThGFWVvmffmxs4o56brNf node scripts/breakin.ts ../evidence/privacy.json
node scripts/stuck.ts                   # rewrites evidence/stuck.json, takes 15 minutes

SPONSOR_KEY="$(cat $SPONSOR)" npx vite  # the game, at localhost:5173
```

`cargo build --release --target wasm32-unknown-unknown -p bank-wasm` makes `web/public/bank.wasm`, the copy of the rules the browser replays with. `KEYS=dir tools/deploy.sh` builds the program, upgrades it and waits until the rollup runs the same bytes.

| Folder | |
|---|---|
| `programs/bank-run` | The Solana program |
| `crates/bank-core` | The rules, shared by the program, the simulator and the browser |
| `sim` | The simulator |
| `web` | The game, and the scripts behind the numbers above |
| `evidence` | What those scripts recorded |
| `tools` | Cuts the figures and the sounds, and deploys the program |

## Pictures and sound

The depositors are engravings from J. J. Grandville's books of the 1840s, cut into parts and moved like paper puppets. They are historical and were not drawn for this game. The music is James P. Johnson at the piano in 1921. Every other sound is a recording too, down to the animals. Sources and licences are in [`CREDITS.md`](CREDITS.md).
