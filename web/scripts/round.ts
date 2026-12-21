// Play one full round on devnet: stake, seal, deal, play, settle, payout.
//   SPONSOR=path/to/key.json node scripts/round.ts [seconds to hold]
import * as bank from "../src/chain.ts";
import { STAKE, base, finish, logger, sponsor, startRound } from "./lib.ts";

const log = logger();
const hold = Number(process.argv[2] ?? 25) * 100;
if (!(await base.account(bank.MINT))) log("init_house", await base.send([bank.initHouse(sponsor.publicKey)], [sponsor]));

const round = await startRound();
const { me, id, at, tee } = round;
log("table", id.toString(), "staked", round.stakeTx);
const purse = async () => {
  const a = (await base.account(bank.purseOf(me.publicKey)))!.data;
  return new DataView(a.buffer, a.byteOffset).getBigUint64(64, true);
};
const before = await purse();

let seen = "";
let out = false;
for (;;) {
  const [slot, table, seat] = await Promise.all([tee.slot(), tee.account(at.table, "processed"), tee.account(at.seat(0), "processed")]);
  if (!table) throw new Error("the table vanished");
  const t = bank.readTable(table.data);
  const mine = seat && bank.readSeat(seat.data);
  const now = `phase ${t.phase} drawer ${mine?.dealt ? mine.drawer : "?"} statements [${t.round.statements.slice(0, t.round.posted)}] shouts ${t.round.said}`;
  if (now !== seen) log((seen = now));
  if (t.phase === bank.Phase.Shut || t.phase === bank.Phase.Void) {
    const s = (x: number) => (x === bank.NEVER ? "ruined" : (x / 100).toFixed(2));
    log("shut at", s(t.round.shut), "drawers", t.round.drawers.join(" "), "exits", t.round.exit.map(s).join(" "));
    break;
  }
  if (t.phase === bank.Phase.Open && !out && slot - Number(t.startSlot) >= hold) {
    out = true;
    log("withdraw", await tee.send([bank.withdraw(me.publicKey, id, 0)], [me]));
  }
  await bank.sleep(200);
}
const end = await finish(round);
log(end.automatic ? "paid automatically" : "paid by hand", end.signature);
log(`received ${Number((await purse()) - before) / 100} for a stake of ${Number(STAKE) / 100}`);
log(end.logs.filter((l) => l.includes("consumed")).at(-1));
