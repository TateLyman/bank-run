# Decisions

Newest last. Each entry says what was chosen and why.

1. **One pure function owns time.** `Books::advance(now)` in `crates/bank-core` applies NPC exits, statements and the collapse in exact slot order. The program and the simulator link the same crate. A test over 20,000 random rounds shows that tick timing cannot change an outcome.
2. **Order inside one slot:** cash running out, then NPC exits by seat, then the statement, then player transactions in the order they land. The withdrawal that empties the bank is honoured; the next one is not.
3. **Rounding dust** goes to whoever held on longest, so payouts always equal stakes to the last unit.
4. **Rules kept as designed.** `evidence/simulator.json` (300,000 rounds a row, shouts included): against five NPCs, reading both clues returns 1.148 per 1.00 staked. The best plan that ignores the drawer returns 1.091, and the best that ignores statements returns 1.003.
5. **Known limit of the rules.** If six humans all optimise against each other, the best reply drifts towards leaving at a fixed time near 29 s. It does not affect rounds with NPCs, whose nerve varies.
6. **Only `Books` is delegated.** Each delegated account costs a flat 0.003 SOL. `Table` and `Seat` are temporary accounts created on the rollup, so opening a round takes one Solana transaction.
7. **`tick`, `settle` and `payout` are open to anyone.** They depend only on slots already passed, so calling one early, late or twice changes nothing. The Hydra crank is the clock; a browser may also tick to see a statement sooner.
8. **`withdraw` never touches `Table` and never fails for being late.** Lateness is written to the player's private seat, so neither a public write nor a failed transaction gives anything away.
9. **The full round goes into the payout transaction's log**, and then every account is closed. Rounds stay checkable forever while the rent goes back to the sponsor.
10. **Shouts move NPCs by one second each, three at most.** Half the NPCs lie. With shouts on, every simulator result moved by less than 0.01.
