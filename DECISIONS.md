# Decisions

Newest last. Each entry says what was chosen and why.

1. **One pure function owns time.** `Books::advance(now)` in `crates/bank-core` applies NPC exits, statements and the collapse in exact slot order. The program and the simulator link the same crate. A test over 20,000 random rounds shows that tick timing cannot change an outcome.
2. **Order inside one slot:** cash running out, then NPC exits by seat, then the statement, then player transactions in the order they land. The withdrawal that empties the bank is honoured; the next one is not.
3. **Rounding dust** goes to whoever held on longest, so payouts always equal stakes to the last unit.
4. **Rules kept as designed.** `evidence/simulator.json` (300,000 rounds a row): against five NPCs, reading both clues returns 1.145 per 1.00 staked. The best plan that ignores the drawer returns 1.089, and the best that ignores statements returns 1.000.
5. **Known limit of the rules.** If six humans all optimise against each other, the best reply drifts towards leaving at a fixed time near 29 s. It does not affect rounds with NPCs, whose nerve varies.
