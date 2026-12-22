# Submission text

Paste each block into the matching field.

## Project name

Bank Run

## Description

What if a bank run was a party game?

Six depositors put $100 each into a bank that is secretly running out of cash. One button gets you out: Withdraw. The longer you wait, the more you take. When the cash is gone the doors shut, and anyone still inside pays for everyone who got out. Nobody can see who has left. Anyone can shout "It's safe!", and anyone can lie. The NPCs will believe you. When it is over, the game reads the lies back.

The doors open about eight seconds after one click. Play alone against five NPCs, or send a link and play against your friends. No wallet, no sign-up. Devnet and play money.

How it uses MagicBlock:

- Private Ephemeral Rollup. The six drawers, every withdrawal and the moment the bank dies are in an account no login can read. Without that there is no game. We made 39 attempts to read it, as a stranger with a valid login, as a visitor with none, as a rival at the same table and as a player who had left, and published the answers.
- VRF. The oracle fills the drawers and sets the NPCs' nerve. Nobody can know when the bank dies, us included.
- 10 ms blocks with no fees. When a statement drops, several people press at once. The order they land in decides who is ruined.
- Hydra crank. The bank keeps time, posts statements and shuts its own doors with no server and no open browser tab.
- Magic Action on commit. The round lands on Solana and pays real SPL tokens in the same step, about three and a half seconds after the doors.

Stakes stay in a vault on Solana that is never delegated. There is no house edge: in 104 of 104 scripted devnet rounds, what was paid out matched what was put in to the last unit. At the end of each round your browser replays it from the oracle's number with the program's own code, and compares every byte with what Solana recorded.

## Categories

Games, Consumer, Privacy

## Website

https://bank-run-sigma.vercel.app

## GitHub repository

https://github.com/TateLyman/bank-run

## Pitch and demo

https://bank-run-sigma.vercel.app/bank-run.mp4

## Integration proof (Explorer)

A payout sent by the rollup, with the whole round in its log:
https://explorer.solana.com/tx/4TJvSR9EQs9Dr4KbdkhSfZkvjL3bhTZ9vriaSnmvWDahbmWbtuAKqKhLpYgidGQUPE7sJaiwREXPFRFhE3eiZvDr?cluster=devnet

The stake and delegation that opened the same round:
https://explorer.solana.com/tx/2ZsZmKj24Us3ksFBmhuugGuaZUiW3tbjWdWp2bXEVfZyz4MCFV3mPKZ3Hz5ypvFe4Qd3ETYH3mzxJGaCqDR3o7Na?cluster=devnet

## Program and wallet addresses

Program: H8KgAGRT6q1HK63KjN4QcFLKS7Y8kvsVE3UXtkZMpre7
Sponsor wallet for the site: HLq49wWyAWvLcSCKHbtZMgi7QQVZgb9JfZubXjtzRukH
Sponsor wallet for our test runs: 7GEyyzNZFAA8DMLGeEx4zazEZzBYPjX6Z8h1S6mCPuSP

## Additional information

- The round in the video is a real devnet round between two pages played by our script, one of them the size of a phone. It skips 16 seconds of waiting, and says so. Its payout: https://explorer.solana.com/tx/2wMkQkVtp1rApXFEvEhxAm7rWKYygMWcFgj6Zi2mLjtQD2chbmoag9AQUeTxTTv5nPBcZwDBs5YeTnN9ZFzQv9zZ?cluster=devnet
- 60-second check: start a round, copy the address from the browser's bar and open it in a private window. The page there has one button, "Read the books". It sends a real request with its own valid login, and the rollup answers null.
- Empty seats are NPCs that live in the program. They are labelled everywhere and see only what a player sees.
- Every measurement in the README comes from a file in `evidence/`. The scripts that made them are in the repo.
- What doesn't work yet, and what you have to trust, are listed in the README.
- The animals are J. J. Grandville's engravings, first published in 1842. The bank is from a newspaper of 1873, during its own run. The piano is James P. Johnson in 1921. Nothing was drawn, generated or synthesised for the game. Sources and licences are in CREDITS.md.
