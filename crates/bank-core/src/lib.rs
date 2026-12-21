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

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Books {
    pub slots_per_s: u32,
    pub drawers: [u8; SEATS],
    /// True where the program plays the seat.
    pub npc: [bool; SEATS],
    /// Slot at which an NPC loses its nerve, before counting exits.
    pub line: [u32; SEATS],
    /// Slots an NPC needs to react when a statement pushes it over its line.
    pub react: [u32; SEATS],
    /// Slot each seat left, or `NEVER`.
    pub exit: [u32; SEATS],
    pub exits: u8,
    /// Slot the doors shut, or `NEVER`.
    pub shut: u32,
    /// Exits shown on each statement posted so far.
    pub statements: [u8; MAX_STATEMENTS],
    pub posted: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refused {
    DoorsShut,
    AlreadyOut,
}

impl Books {
    /// Deal a round from random bytes. `rand` must be uniform and secret.
    pub fn deal(rand: &[u8; 96], npc: [bool; SEATS], slots_per_s: u32) -> Self {
        let mut b = Books {
            slots_per_s,
            drawers: [0; SEATS],
            npc,
            line: [NEVER; SEATS],
            react: [0; SEATS],
            exit: [NEVER; SEATS],
            exits: 0,
            shut: NEVER,
            statements: [0; MAX_STATEMENTS],
            posted: 0,
        };
        let sps = slots_per_s as i64;
        for i in 0..SEATS {
            // 16 bytes a seat: 2 drawer, 2 reaction, 12 noise.
            let r = &rand[i * 16..(i + 1) * 16];
            b.drawers[i] = (u16::from_le_bytes([r[0], r[1]]) % (DRAWER_MAX as u16 + 1)) as u8;
            if !npc[i] {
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

    /// When an NPC will leave, going only on its line and the last statement.
    fn npc_due(&self, i: usize) -> u32 {
        if !self.npc[i] || self.exit[i] != NEVER {
            return NEVER;
        }
        let nerve = self.line[i].saturating_sub(EXIT_COST_S * self.slots_per_s * self.shown());
        let last = self.posted as u32 * STATEMENT_S * self.slots_per_s;
        if self.posted > 0 && nerve <= last {
            last + self.react[i]
        } else {
            nerve
        }
    }

    fn leave(&mut self, i: usize, slot: u32) {
        self.exit[i] = slot;
        self.exits += 1;
        // The withdrawal that empties the bank is honoured, then the doors shut.
        if self.dry_at() <= slot {
            self.shut = slot;
        }
    }

    /// Apply everything that happens up to and including `now`, in slot order.
    /// Within one slot: the cash running out, then NPC exits by seat, then the
    /// statement. Safe to call at any time and any number of times.
    pub fn advance(&mut self, now: u32) {
        while !self.is_shut() {
            let dry = self.dry_at();
            let (mut who, mut due) = (0, NEVER);
            for i in 0..SEATS {
                let d = self.npc_due(i);
                if d < due {
                    (who, due) = (i, d);
                }
            }
            let post = if (self.posted as usize) < MAX_STATEMENTS {
                (self.posted as u32 + 1) * STATEMENT_S * self.slots_per_s
            } else {
                NEVER
            };
            let next = dry.min(due).min(post);
            if next > now {
                return;
            }
            if dry == next {
                self.shut = dry;
            } else if due == next {
                self.leave(who, due);
            } else {
                self.statements[self.posted as usize] = self.exits;
                self.posted += 1;
            }
        }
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
