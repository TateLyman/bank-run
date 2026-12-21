# Progress

- [x] Round logic and unit tests (`crates/bank-core`)
- [x] Simulator (`cargo run --release -p sim`), results in `evidence/simulator.json`
- [x] Program on devnet: private books, VRF deal, Hydra ticks, settle, automatic payout
- [x] Scripted full round (`web/scripts/round.ts`)
- [x] Privacy break test (`web/scripts/breakin.ts`), results in `evidence/privacy.json`
- [x] Round logic compiled for the browser (`crates/bank-wasm`)
- [ ] Web app
- [ ] Evidence run
- [ ] Video, submission text

## Working on it

- Deploy with `KEYS=<dir> tools/deploy.sh`. After an upgrade the rollup kept running the old binary for several minutes even though its deployment slot already matched. The script waits until the rollup holds the exact bytes.
- `web/scripts/tables.ts` lists tables that still hold stakes. Add `finish` to complete stuck ones.
- Node scripts need `SPONSOR=<key file>`.
