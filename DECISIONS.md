# Decisions

Newest last. Each entry says what was chosen and why.

1. **One pure function owns time.** `Books::advance(now)` in `crates/bank-core` applies NPC exits, statements and the collapse in exact slot order. The program and the simulator link the same crate. A test over 20,000 random rounds shows that tick timing cannot change an outcome.
2. **Order inside one slot:** cash running out, then NPC exits by seat, then the statement, then player transactions in the order they land. The withdrawal that empties the bank is honoured; the next one is not.
3. **Rounding dust** goes to whoever held on longest, so payouts always equal stakes to the last unit.
4. **Rules kept as designed.** `evidence/simulator.json` (300,000 rounds a row, shouts included): against five NPCs, reading both clues returns 1.152 per 1.00 staked. The best plan that ignores the drawer returns 1.099, and the best that ignores statements returns 1.002.
5. **Known limit of the rules.** If six humans all optimise against each other, the best reply drifts towards everyone leaving at about the same time. We saw this in early runs that the current simulator does not repeat. It does not affect rounds with NPCs, whose nerve varies.
6. **Only `Books` is delegated.** Each delegated account costs a flat 0.003 SOL. `Table` and `Seat` are temporary accounts created on the rollup, so opening a round takes one Solana transaction.
7. **`tick`, `settle` and `payout` are open to anyone.** They depend only on slots already passed, so calling one early, late or twice changes nothing. The Hydra crank is the clock; a browser may also tick to see a statement sooner.
8. **`withdraw` never touches `Table` and never fails for being late.** Lateness is written to the player's private seat, so neither a public write nor a failed transaction gives anything away.
9. **The full round goes into the payout transaction's log**, and then every account is closed. Rounds stay checkable forever while the rent goes back to the sponsor.
10. **Shouts move NPCs by one second each, three at most.** Half the NPCs lie. With shouts on, every simulator result moved by less than 0.01. (When NPCs shout changed later, see 21.)

11. **A table waits half an hour for its host** (`LOBBY_TIMEOUT_S`). Then anyone can refund it. A locked table that never comes home can be refunded by anyone after 15 minutes.
12. **The site signs with its own key**, separate from the one that can upgrade the program. If the site's key leaked, it could spend its devnet SOL and nothing else.
13. **Every picture was made by a person and every sound was recorded.** The first look and the first, synthesised sound were thrown away. Figures are Grandville's engravings, cut into parts; sounds are cut from archive recordings. See `CREDITS.md`.
14. **Paper changes only on public facts.** Yellow from 25 seconds of cash known to be burnt, red from 42, black when the doors shut. Known means the clock plus five seconds for every departure the bank has admitted, so the colour never gives away more than the last statement did.
15. **An animal's call depends on who speaks and which word, never on whether it is true.** Otherwise a careful listener could hear a lie.
16. **Figures are painted on one canvas at 12 frames a second** and only when something moved. In the dark they get a rim in red ink, because the engravings must not be turned inside out.
17. **The page shake is not a Web Animation.** Starting one in the frame the paper changed sometimes left the old colours on everything inside it.
18. **A stranger's page has one button, "Read the books".** It sends a real request to the rollup and prints the real answer at full size. Privacy is easier to believe when you have tried to break it.
19. **The bank in the lobby is a bank on its own worst day.** It is the Fourth National in New York, engraved for a newspaper in 1873, and it stands there until somebody joins the queue.
20. **A press costs one trip to the rollup.** The page signs with a blockhash it already holds, sends, and starts reading its own seat before the send has answered. Requests to the rollup go as plain text, because a JSON request from a browser needs a permission check first and the rollup does not let browsers remember the answer. Measured in the same headless Chrome, a withdrawal went from about 1.5 s to 0.8 s, on a machine whose proxy makes every Chrome request take three trips.
21. **What an NPC shouts, and when, is settled at the deal.** NPCs used to shout around the time they left, so a careful listener could tell who was gone. Now each one shouts once, at a moment between 6 and 46 seconds drawn before the doors open, whether it is inside or out by then, and the word is a coin toss. Two tests hold this down. Rounds asked for before rollup slot 1,114,430,000 used the old rule and still replay by it, so older evidence stays checkable.
22. **Nobody can spoil a payout.** Solana pays each winner's own token account. If a winner has closed it or given it away, their share goes to the till and everyone else is paid as usual. Before this, one spoiler could have made the whole payout fail.
23. **The refund clock starts again when the doors open**, and a settled table cannot be refunded. Otherwise somebody losing could have refunded a table that had waited long enough in the lobby.
24. **The site limits what it spends, not how often it is asked.** It stops opening tables once 1.2 SOL has gone in an hour, counted from its own transactions. Counting mentions of its address would have let a stranger close the bank for free.
25. **The end reads back two calls at most, the plainest lies first.** With all six it took half a minute, and the best lie was often fifth.
