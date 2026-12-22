//! Replays a finished round in the browser with the code the program runs.
//!
//! The page writes the oracle's 32 bytes and the human actions into `buffer`,
//! calls `replay`, and compares the bytes that come back with what Solana holds.
use bank_core::{Books, NEVER, SEATS};
use sha2::{Digest, Sha256};

const SIZE: usize = 1024;
static mut BUFFER: [u8; SIZE] = [0; SIZE];

#[no_mangle]
pub extern "C" fn buffer() -> *mut u8 {
    &raw mut BUFFER as *mut u8
}

/// In: 32 oracle bytes, then `actions` records of
/// `[slot: u32 LE][seat: u8][kind: u8]`, in the order they landed.
/// Kind 0 is SAFE, 1 is RUN, 2 is WITHDRAW. Out: the round, serialized as the
/// program stores it. Returns its length. `asked_slot` comes from the same record.
#[no_mangle]
pub extern "C" fn replay(humans: u32, slots_per_s: u32, actions: u32, asked_slot: u64) -> u32 {
    let buffer = unsafe { core::slice::from_raw_parts_mut(buffer(), SIZE) };
    let mut rand = [0u8; 128];
    for (n, chunk) in rand.chunks_mut(32).enumerate() {
        let mut h = Sha256::new();
        h.update(b"bank-run");
        h.update(&buffer[..32]);
        h.update([n as u8]);
        chunk.copy_from_slice(&h.finalize());
    }
    let npc = core::array::from_fn(|i| i >= (humans as usize).min(SEATS));
    let mut round = Books::deal(&rand, npc, slots_per_s, asked_slot);
    for a in buffer[32..].chunks(6).take(actions as usize) {
        let slot = u32::from_le_bytes([a[0], a[1], a[2], a[3]]);
        let seat = (a[4] as usize).min(SEATS - 1);
        let _ = match a[5] {
            2 => round.withdraw(seat, slot),
            kind => round.shout(seat, kind == 1, slot),
        };
    }
    round.advance(NEVER - 1);
    let bytes = borsh::to_vec(&round).unwrap_or_default();
    buffer[..bytes.len()].copy_from_slice(&bytes);
    bytes.len() as u32
}
