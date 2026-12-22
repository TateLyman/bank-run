use anchor_lang::prelude::*;
use bank_core::{Books as Round, SEATS};

/// Rollup slots per bank second. Measured at 98.3 a second on devnet-tee.
pub const SLOTS_PER_S: u32 = 100;
pub const COUNTDOWN_SLOTS: u64 = 3 * SLOTS_PER_S as u64;
/// How often the crank ticks, and how many times it may.
pub const TICK_SLOTS: u64 = 50;
pub const TICKS: u64 = 480;
/// If the oracle stays silent this long, the round is void and refunded.
pub const DEAL_TIMEOUT_SLOTS: u64 = 30 * SLOTS_PER_S as u64;
/// How long the result stays on the rollup before the accounts go home.
pub const SHOWN_SLOTS: u64 = 2 * SLOTS_PER_S as u64;

/// Solana-side escape hatches, in seconds.
pub const LOBBY_TIMEOUT_S: i64 = 1800;
pub const STUCK_TIMEOUT_S: i64 = 900;
/// A locked table is dealt within this or never. The longest round then ends
/// well before `STUCK_TIMEOUT_S`.
pub const DEAL_BEFORE_S: i64 = 600;

/// Play dollars have two decimals.
pub const MAX_STAKE: u64 = 1_000_00;
pub const FAUCET_FLOOR: u64 = 100_00;
pub const FAUCET_FILL: u64 = 1_000_00;
pub const TILL_SUPPLY: u64 = 10_000_000_000_00;

/// Compute the automatic payout may use. It costs 0.05 lamports a unit.
pub const PAYOUT_UNITS: u32 = 300_000;

/// Lamports `Books` carries to the rollup to rent its temporary accounts.
pub const ROLLUP_BUDGET: u64 = 400_000;

pub const VAULT: &[u8] = b"vault";
pub const CASH: &[u8] = b"cash";
pub const BOOKS: &[u8] = b"books";
pub const TABLE: &[u8] = b"table";
pub const SEAT: &[u8] = b"seat";
pub const HOUSE: &[u8] = b"house";
pub const MINT: &[u8] = b"mint";
pub const TILL: &[u8] = b"till";

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[borsh(use_discriminant = true)]
#[repr(u8)]
pub enum Phase {
    /// On Solana, taking stakes.
    Lobby = 0,
    /// Stakes are in. Ready for the rollup.
    Locked = 1,
    /// On the rollup, unreadable. Nothing secret exists yet.
    Sealed = 2,
    /// Waiting for the oracle.
    Asked = 3,
    /// The drawers are drawn.
    Dealt = 4,
    /// Counting down, or running.
    Open = 5,
    /// The doors have shut.
    Shut = 6,
    /// The oracle never answered.
    Void = 7,
    /// Back on Solana, ready to pay.
    Settled = 8,
}

/// Solana only. Never delegated, so nothing on the rollup can move the money.
#[account]
pub struct Vault {
    pub id: u64,
    pub bump: u8,
    pub cash_bump: u8,
    pub locked: bool,
    pub seated: u8,
    pub stake: u64,
    /// When the table opened, then when it locked. Timeouts count from here.
    pub opened_at: i64,
    pub rent_payer: Pubkey,
    pub host: Pubkey,
    /// Keys that may play each seat. Default for an NPC.
    pub players: [Pubkey; SEATS],
    /// Wallets that receive each seat's winnings. Fixed when the stake is paid.
    pub wallets: [Pubkey; SEATS],
}
impl Vault {
    pub const SPACE: usize = 8 + 8 + 4 + 8 + 8 + 64 + 2 * 32 * SEATS;
}

/// The only delegated account. On the rollup it is private with no members, so
/// no wallet can read it. It lands on Solana once the round is over.
#[account]
pub struct Books {
    pub id: u64,
    pub bump: u8,
    pub phase: Phase,
    pub humans: u8,
    /// Seats whose private accounts exist.
    pub seated: u8,
    pub stake: u64,
    pub asked_slot: u64,
    pub start_slot: u64,
    pub done_slot: u64,
    pub rent_payer: Pubkey,
    pub crank: Pubkey,
    pub players: [Pubkey; SEATS],
    pub wallets: [Pubkey; SEATS],
    /// What the oracle returned. Everything secret derives from this.
    pub vrf: [u8; 32],
    pub round: Round,
}
pub const ROUND_SPACE: usize = 371;
impl Books {
    pub const SPACE: usize = 8 + 8 + 4 + 32 + 64 + 2 * 32 * SEATS + 32 + ROUND_SPACE;

    pub fn now(&self) -> Result<u32> {
        Ok(Clock::get()?.slot.saturating_sub(self.start_slot).min(u32::MAX as u64 - 1) as u32)
    }

    /// Slots into the round, if it has started.
    pub fn running(&self) -> Result<Option<u32>> {
        if self.phase != Phase::Open || Clock::get()?.slot < self.start_slot {
            return Ok(None);
        }
        self.now().map(Some)
    }
}

/// Public. A temporary account on the rollup. `round` holds only what everyone
/// may know until the doors shut, then all of it.
#[account]
pub struct Table {
    pub id: u64,
    pub bump: u8,
    pub phase: Phase,
    pub humans: u8,
    pub stake: u64,
    pub start_slot: u64,
    pub players: [Pubkey; SEATS],
    pub vrf: [u8; 32],
    pub round: Round,
}
impl Table {
    pub const SPACE: usize = 8 + 8 + 3 + 8 + 8 + 32 * SEATS + 32 + ROUND_SPACE;

    pub fn publish(&mut self, books: &Books) {
        self.phase = books.phase;
        self.start_slot = books.start_slot;
        if books.phase == Phase::Shut {
            self.round = books.round;
            self.vrf = books.vrf;
        } else {
            self.round.statements = books.round.statements;
            self.round.posted = books.round.posted;
            self.round.shouts = books.round.shouts;
            self.round.said = books.round.said;
        }
    }
}

/// Readable only by its player. A temporary account on the rollup.
#[account]
pub struct Seat {
    pub id: u64,
    pub index: u8,
    pub bump: u8,
    pub player: Pubkey,
    pub dealt: bool,
    pub drawer: u8,
    /// Slot this player got out, or `u32::MAX`.
    pub exit: u32,
    /// Pressed WITHDRAW after the cash was gone.
    pub late: bool,
}
impl Seat {
    pub const SPACE: usize = 8 + 8 + 2 + 32 + 2 + 4 + 1;
}

/// Stretch the oracle's 32 bytes into the 128 a round needs.
pub fn stretch(vrf: &[u8; 32]) -> [u8; 128] {
    let mut out = [0u8; 128];
    for (n, chunk) in out.chunks_mut(32).enumerate() {
        chunk.copy_from_slice(
            solana_sha256_hasher::hashv(&[b"bank-run", vrf, &[n as u8]]).as_ref(),
        );
    }
    out
}

#[error_code]
pub enum Oops {
    #[msg("That stake is not allowed")]
    BadStake,
    #[msg("The table is full or already locked")]
    TableClosed,
    #[msg("This player already has a seat")]
    AlreadySeated,
    #[msg("Not at this point in the round")]
    WrongPhase,
    #[msg("Only the player in this seat can do that")]
    NotYourSeat,
    #[msg("These are not the accounts for this table")]
    WrongAccounts,
    #[msg("Too early for that")]
    TooEarly,
    #[msg("No shouts left, or the doors have shut")]
    CannotShout,
}
