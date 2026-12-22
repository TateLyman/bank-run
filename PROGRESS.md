# Progress

- [x] Round logic and unit tests (`crates/bank-core`)
- [x] Simulator (`cargo run --release -p sim`), results in `evidence/simulator.json`
- [x] Program on devnet: private books, VRF deal, Hydra ticks, settle, automatic payout
- [x] Scripted full round (`web/scripts/round.ts`)
- [x] Privacy break test (`web/scripts/breakin.ts`), results in `evidence/privacy.json`
- [x] Round logic compiled for the browser (`crates/bank-wasm`)
- [x] Web app: every screen, invites for up to six people, replay links, share card
- [x] Recorded sound, measured from the game's own mixer
- [x] Evidence run of 104 rounds, results in `evidence/rounds.json`
- [x] Public address, https://bank-run-sigma.vercel.app, deployed from `main`
- [x] Demo video (`web/public/bank-run.mp4`), `SUBMISSION.md`, `X_POST.md`
- [x] Twelve rounds through the live page, results in `evidence/browser.json`
- [x] A rival at the table as well as a stranger outside, in `evidence/privacy.json`; attempts to spoil a payout, in `evidence/money.json`
- [x] Shouts settled at the deal, so they say nothing about who has left. In force from rollup slot 1,114,430,000
- [x] NPCs believe a person, so lying pays when you play alone. In force from rollup slot 1,114,660,000
- [x] A third review, which broke four things: see 32 to 46 in `DECISIONS.md`. The last rule change is in force from rollup slot 1,115,150,000. The program is final
- [x] Evidence, README and film redone on the final rules

## Working on it

- Deploy with `KEYS=<dir> tools/deploy.sh`. After an upgrade the rollup kept running the old binary for several minutes even though its deployment slot already matched. The script waits until the rollup holds the exact bytes.
- `web/scripts/tables.ts` lists tables that still hold stakes. Add `finish` to complete stuck ones.
- Node scripts need `SPONSOR=<key file>`. The site needs `SPONSOR_KEY`, the contents of a key file.
- `npm run build` in `web` writes `.vercel/output`, which Vercel serves as it is. `vercel.json` at the top does the same when Vercel builds from the repo root.
- In development only, `#demo=play&at=2300&seed=17` and `#demo=reveal&exit=3300&seed=6` open made-up rounds for looking at screens. They are not in the production build.
