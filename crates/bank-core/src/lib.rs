//! The rules of a Bank Run round, as pure integer functions.
//!
//! The on-chain program and the simulator both link this crate. All times are
//! rollup slots since the round started. Nothing here reads a clock, so the
//! outcome depends only on the drawers, the lines and the exit slots, never on
//! when a crank happened to fire.
#![cfg_attr(not(test), no_std)]

pub const SEATS: usize = 6;
pub const DRAWER_MAX: u8 = 20;
/// Seconds of cash each withdrawal burns.
pub const EXIT_COST_S: u32 = 5;
/// Seconds between public statements.
pub const STATEMENT_S: u32 = 5;
/// Six full drawers last 120 s, so there are never more statements than this.
pub const MAX_STATEMENTS: usize = 24;
/// "Has not left" / "not shut yet".
pub const NEVER: u32 = u32::MAX;

/// Depositor temperament: leave at `26 + 1.6 * drawer + noise` seconds, never below 3.
pub const LINE_BASE_DS: i64 = 260;
pub const LINE_PER_DRAWER_DS: i64 = 16;
pub const LINE_MIN_S: i64 = 3;

/// Shouts kept for one round, three a seat with room to spare.
pub const MAX_SHOUTS: usize = 24;
pub const SHOUTS_PER_HUMAN: usize = 3;
/// How far one shout moves an NPC's line, and the most all shouts together can.
/// NPCs believe a person sooner than they believe each other.
pub const SHOUT_NUDGE_S: i32 = 1;
pub const PERSON_NUDGE_S: i32 = 2;
/// Three shouts' worth, however many people shout.
pub const SHOUT_NUDGE_MAX_S: i32 = 3 * PERSON_NUDGE_S;
/// Rounds asked for from this rollup slot on use the two lines above. At three
/// seconds a shout, three lies and a stopwatch beat reading the clues.
pub const LIES_CAPPED_FROM: u64 = 1_115_150_000;
/// From this slot until then a person's shout moved an NPC by three seconds,
/// nine at most. Before it, by one second like any other, three at most.
pub const PEOPLE_HEARD_FROM: u64 = 1_114_660_000;
const LOUD_NUDGE_S: i32 = 3;
const FIRST_NUDGE_MAX_S: i32 = 3;
/// When an NPC shouts, in seconds: drawn before the doors open.
pub const SHOUT_FROM_S: i64 = 6;
pub const SHOUT_SPAN_S: i64 = 40;
/// Rounds asked for from this rollup slot on draw every NPC's shout in advance.
/// Before it, half the NPCs shouted only once they were out, so a late shout
/// gave its speaker away. Older rounds still replay by the rule they were
/// played under.
pub const SHOUTS_DRAWN_FROM: u64 = 1_114_430_000;
/// An NPC this close to leaving counts as worried.
pub const WORRY_S: u32 = 6;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
#[cfg_attr(feature = "borsh", derive(borsh::BorshSerialize, borsh::BorshDeserialize))]
pub struct Shout {
    pub slot: u32,
    pub seat: u8,
    /// True for RUN, false for SAFE.
    pub run: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[cfg_attr(feature = "borsh", derive(borsh::BorshSerialize, borsh::BorshDeserialize))]
pub struct Books {
    pub slots_per_s: u32,
    pub drawers: [u8; SEATS],
    /// True where the program plays the seat.
    pub npc: [bool; SEATS],
    /// Slot at which an NPC loses its nerve, before counting exits.
    pub line: [u32; SEATS],
    /// Slots an NPC needs to react when a statement pushes it over its line.
    pub react: [u32; SEATS],
    /// NPCs that say the opposite of what they think.
    pub liar: [bool; SEATS],
    /// Slot an NPC will shout, whether or not it has left by then.
    pub speak: [u32; SEATS],
    /// For a person: how many slots one of their shouts moves an NPC, 0 in
    /// rounds before `PEOPLE_HEARD_FROM`. For an NPC: slots from leaving to
    /// shouting, 0 since `SHOUTS_DRAWN_FROM`.
    pub gloat: [u32; SEATS],
    /// Net effect of shouts on each NPC's line, in slots.
    pub nudge: [i32; SEATS],
    /// Slot each NPC now intends to leave.
    pub due: [u32; SEATS],
    /// NPCs already on their way to the door.
    pub going: [bool; SEATS],
    /// Slot each seat left, or `NEVER`.
    pub exit: [u32; SEATS],
    pub exits: u8,
    /// Slot the doors shut, or `NEVER`.
    pub shut: u32,
    /// Exits shown on each statement posted so far.
    pub statements: [u8; MAX_STATEMENTS],
    pub posted: u8,
    pub shouts: [Shout; MAX_SHOUTS],
    pub said: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refused {
    DoorsShut,
    AlreadyOut,
    HoarseVoice,
}

impl Books {
    /// A round with nothing in it yet.
    pub fn blank(slots_per_s: u32) -> Self {
        Books {
            slots_per_s,
            drawers: [0; SEATS],
            npc: [false; SEATS],
            line: [NEVER; SEATS],
            react: [0; SEATS],
            liar: [false; SEATS],
            speak: [NEVER; SEATS],
            gloat: [0; SEATS],
            nudge: [0; SEATS],
            due: [NEVER; SEATS],
            going: [false; SEATS],
            exit: [NEVER; SEATS],
            exits: 0,
            shut: NEVER,
            statements: [0; MAX_STATEMENTS],
            posted: 0,
            shouts: [Shout::default(); MAX_SHOUTS],
            said: 0,
        }
    }

    /// Deal a round from random bytes. `rand` must be uniform and secret.
    /// `asked_slot` is when the oracle was asked, and picks the shouting rule.
    pub fn deal(rand: &[u8; 128], npc: [bool; SEATS], slots_per_s: u32, asked_slot: u64) -> Self {
        let mut b = Books { npc, ..Self::blank(slots_per_s) };
        let sps = slots_per_s as i64;
        for i in 0..SEATS {
            // 16 bytes a seat: 2 drawer, 2 reaction, 12 noise.
            let r = &rand[i * 16..(i + 1) * 16];
            b.drawers[i] = (u16::from_le_bytes([r[0], r[1]]) % (DRAWER_MAX as u16 + 1)) as u8;
            if !npc[i] {
                let step = match asked_slot {
                    LIES_CAPPED_FROM.. => PERSON_NUDGE_S,
                    PEOPLE_HEARD_FROM.. => LOUD_NUDGE_S,
                    _ => 0,
                };
                b.gloat[i] = step as u32 * slots_per_s;
                continue;
            }
            // 0.25 s to 1.15 s.
            let u = u16::from_le_bytes([r[2], r[3]]) as i64;
            b.react[i] = ((250 * sps + 900 * sps * u / 65535) / 1000) as u32;
            // Twelve uniform bytes sum to mean 1530, sd 256: a bell curve.
            // Dividing by 32 scales that to a standard deviation of 8 seconds.
            let sum: i64 = r[4..16].iter().map(|x| *x as i64).sum();
            let base = (LINE_BASE_DS + LINE_PER_DRAWER_DS * b.drawers[i] as i64) * sps / 10;
            b.line[i] = (base + (sum - 1530) * sps / 32).max(LINE_MIN_S * sps) as u32;
            b.due[i] = b.line[i];
            // 4 bytes a seat: temper, then timing. Half lie, so what an NPC says
            // is a coin toss to anyone who cannot see its temper.
            let v = &rand[96 + i * 4..100 + i * 4];
            let when = u16::from_le_bytes([v[2], v[3]]) as i64;
            b.liar[i] = v[0] & 1 == 1;
            if asked_slot >= SHOUTS_DRAWN_FROM {
                b.speak[i] = (SHOUT_FROM_S * sps + SHOUT_SPAN_S * sps * when / 65535) as u32;
                continue;
            }
            // The first rule: some shout from the queue at 6 to 25 s, the rest
            // 1 to 4 s after they have left.
            b.gloat[i] = ((sps + 3 * sps * when / 65535) as u32).max(1);
            if v[1] < 128 {
                b.speak[i] = (6 * sps + 19 * sps * when / 65535) as u32;
            }
        }
        b
    }

    /// Seconds of cash in the bank at the start.
    pub fn cash_s(&self) -> u32 {
        self.drawers.iter().map(|d| *d as u32).sum()
    }

    pub fn is_shut(&self) -> bool {
        self.shut != NEVER
    }

    /// Slot at which the cash runs out if nobody else leaves.
    fn dry_at(&self) -> u32 {
        (self.cash_s() * self.slots_per_s)
            .saturating_sub(EXIT_COST_S * self.slots_per_s * self.exits as u32)
    }

    fn shown(&self) -> u32 {
        match self.posted {
            0 => 0,
            n => self.statements[n as usize - 1] as u32,
        }
    }

    /// An NPC rethinks after a statement or a shout, going only on its own
    /// line and what everyone can see. Once it is on its way it does not stop.
    fn rethink(&mut self, i: usize, now: u32) {
        if !self.npc[i] || self.going[i] || self.exit[i] != NEVER {
            return;
        }
        let shown = (EXIT_COST_S * self.slots_per_s * self.shown()) as i64;
        let nerve = (self.line[i] as i64 + self.nudge[i] as i64 - shown).max(0) as u32;
        if nerve <= now {
            self.due[i] = now + self.react[i];
            self.going[i] = true;
        } else {
            self.due[i] = nerve;
        }
    }

    fn hear(&mut self, speaker: usize, run: bool, slot: u32) {
        if (self.said as usize) < MAX_SHOUTS {
            self.shouts[self.said as usize] = Shout { slot, seat: speaker as u8, run };
            self.said += 1;
        }
        let sps = self.slots_per_s as i32;
        let person = |i: usize| if self.npc[i] { 0 } else { self.gloat[i] as i32 };
        let loudest = (0..SEATS).map(person).max().unwrap_or(0);
        let step = person(speaker).max(SHOUT_NUDGE_S * sps) * if run { -1 } else { 1 };
        let cap = if loudest > 0 { 3 * loudest } else { FIRST_NUDGE_MAX_S * sps };
        for i in (0..SEATS).filter(|i| *i != speaker) {
            self.nudge[i] = (self.nudge[i] + step).clamp(-cap, cap);
            self.rethink(i, slot);
        }
    }

    fn npc_shout(&mut self, i: usize, slot: u32) {
        self.speak[i] = NEVER;
        self.gloat[i] = 0;
        let worried = self.exit[i] != NEVER || self.due[i] < slot + WORRY_S * self.slots_per_s;
        self.hear(i, worried != self.liar[i], slot);
    }

    fn leave(&mut self, i: usize, slot: u32) {
        self.exit[i] = slot;
        self.exits += 1;
        if self.npc[i] && self.gloat[i] > 0 && self.speak[i] == NEVER {
            self.speak[i] = slot + self.gloat[i];
        }
        // The withdrawal that empties the bank is honoured, then the doors shut.
        // They also shut once nobody is left inside.
        if self.dry_at() <= slot || self.exits as usize == SEATS {
            self.shut = slot;
        }
    }

    /// Apply everything that happens up to and including `now`, in slot order.
    /// Within one slot: the cash running out, NPC exits by seat, NPC shouts by
    /// seat, then the statement. Safe to call at any time, any number of times.
    pub fn advance(&mut self, now: u32) {
        let first = |at: &[u32; SEATS]| {
            let mut who = 0;
            for i in 1..SEATS {
                if at[i] < at[who] {
                    who = i;
                }
            }
            who
        };
        while !self.is_shut() {
            let dry = self.dry_at();
            let (goer, talker) = (first(&self.due), first(&self.speak));
            let (leave, speak) = (self.due[goer], self.speak[talker]);
            let post = if (self.posted as usize) < MAX_STATEMENTS {
                (self.posted as u32 + 1) * STATEMENT_S * self.slots_per_s
            } else {
                NEVER
            };
            let next = dry.min(leave).min(speak).min(post);
            if next > now {
                return;
            }
            if dry == next {
                self.shut = dry;
            } else if leave == next {
                self.due[goer] = NEVER;
                self.leave(goer, leave);
            } else if speak == next {
                self.npc_shout(talker, speak);
            } else {
                self.statements[self.posted as usize] = self.exits;
                self.posted += 1;
                for i in 0..SEATS {
                    self.rethink(i, post);
                }
            }
        }
    }

    /// A player shouts SAFE or RUN in slot `now`. Anyone may, in or out.
    pub fn shout(&mut self, seat: usize, run: bool, now: u32) -> Result<(), Refused> {
        self.advance(now);
        if self.is_shut() {
            return Err(Refused::DoorsShut);
        }
        let mine = self.shouts[..self.said as usize].iter().filter(|s| s.seat == seat as u8);
        if mine.count() >= SHOUTS_PER_HUMAN {
            return Err(Refused::HoarseVoice);
        }
        self.hear(seat, run, now);
        Ok(())
    }

    /// A player presses WITHDRAW in slot `now`.
    pub fn withdraw(&mut self, seat: usize, now: u32) -> Result<(), Refused> {
        self.advance(now);
        if self.exit[seat] != NEVER {
            return Err(Refused::AlreadyOut);
        }
        if self.is_shut() {
            return Err(Refused::DoorsShut);
        }
        self.leave(seat, now);
        Ok(())
    }

    /// Split `pot` by the fourth power of exit time. Always sums to `pot`.
    /// If nobody got out, every seat gets its stake back.
    pub fn payouts(&self, pot: u64) -> [u64; SEATS] {
        let mut out = [0u64; SEATS];
        if self.exits == 0 {
            let each = pot / SEATS as u64;
            out = [each; SEATS];
            out[0] += pot - each * SEATS as u64;
            return out;
        }
        let w = |i: usize| -> u128 {
            match self.exit[i] {
                NEVER => 0,
                t => (t.max(1) as u128).pow(4),
            }
        };
        let total: u128 = (0..SEATS).map(w).sum();
        let (mut paid, mut last) = (0u64, 0);
        for i in 0..SEATS {
            out[i] = (pot as u128 * w(i) / total) as u64;
            paid += out[i];
            if w(i) > w(last) {
                last = i;
            }
        }
        // Rounding dust goes to whoever held on longest.
        out[last] += pot - paid;
        out
    }
}

#[cfg(test)]
mod tests;
