use super::*;

const SPS: u32 = 100;

fn rng(seed: u64) -> impl FnMut() -> u64 {
    let mut s = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1;
    move || {
        s ^= s << 13;
        s ^= s >> 7;
        s ^= s << 17;
        s.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
}

fn deal(seed: u64, humans: usize) -> Books {
    deal_at(seed, humans, LIES_CAPPED_FROM)
}

fn deal_at(seed: u64, humans: usize, asked_slot: u64) -> Books {
    let mut r = rng(seed + 1);
    let mut bytes = [0u8; 128];
    for c in bytes.chunks_mut(8) {
        c.copy_from_slice(&r().to_le_bytes());
    }
    let mut npc = [true; SEATS];
    npc[..humans].fill(false);
    Books::deal(&bytes, npc, SPS, asked_slot)
}

/// No NPCs, so nothing happens unless a test makes it happen.
fn quiet(drawers: [u8; SEATS]) -> Books {
    let mut b = deal(0, SEATS);
    b.drawers = drawers;
    b.npc = [false; SEATS];
    b.due = [NEVER; SEATS];
    b.speak = [NEVER; SEATS];
    b
}

#[test]
fn doors_shut_exactly_when_the_cash_is_gone() {
    let mut b = quiet([5, 5, 5, 5, 5, 5]);
    b.advance(30 * SPS - 1);
    assert!(!b.is_shut());
    b.advance(30 * SPS);
    assert_eq!(b.shut, 30 * SPS);
}

#[test]
fn a_late_tick_shuts_the_doors_at_the_true_slot() {
    let mut b = quiet([5, 5, 5, 5, 5, 5]);
    b.advance(90 * SPS);
    assert_eq!(b.shut, 30 * SPS);
    assert_eq!(b.withdraw(0, 90 * SPS), Err(Refused::DoorsShut));
}

#[test]
fn each_withdrawal_burns_five_seconds() {
    let mut b = quiet([5, 5, 5, 5, 5, 5]);
    b.withdraw(0, 10 * SPS).unwrap();
    b.withdraw(1, 11 * SPS).unwrap();
    b.advance(99 * SPS);
    assert_eq!(b.shut, 20 * SPS);
}

#[test]
fn the_withdrawal_that_empties_the_bank_is_paid() {
    let mut b = quiet([5, 5, 5, 5, 5, 5]);
    b.withdraw(0, 27 * SPS).unwrap();
    assert_eq!(b.shut, 27 * SPS);
    // Same slot, one transaction later: ruined.
    assert_eq!(b.withdraw(1, 27 * SPS), Err(Refused::DoorsShut));
}

#[test]
fn the_round_ends_when_the_last_depositor_leaves() {
    let mut b = quiet([20; SEATS]);
    for i in 0..SEATS {
        b.withdraw(i, 1000 + i as u32).unwrap();
    }
    assert_eq!(b.shut, 1005);
}

#[test]
fn one_slot_decides_it() {
    let mut a = quiet([10, 0, 0, 0, 0, 0]);
    assert!(a.withdraw(0, 10 * SPS - 1).is_ok());
    let mut b = quiet([10, 0, 0, 0, 0, 0]);
    assert_eq!(b.withdraw(0, 10 * SPS), Err(Refused::DoorsShut));
}

#[test]
fn nobody_leaves_twice() {
    let mut b = quiet([20; SEATS]);
    b.withdraw(2, 100).unwrap();
    assert_eq!(b.withdraw(2, 101), Err(Refused::AlreadyOut));
    assert_eq!(b.exits, 1);
}

#[test]
fn an_empty_bank_never_opens() {
    let mut b = quiet([0; SEATS]);
    b.advance(0);
    assert_eq!(b.shut, 0);
    assert_eq!(b.payouts(600), [100; SEATS]);
}

#[test]
fn statements_count_only_earlier_exits() {
    let mut b = quiet([20; SEATS]);
    b.withdraw(0, 5 * SPS - 1).unwrap();
    b.withdraw(1, 5 * SPS).unwrap(); // Lands just after the 5 s statement.
    b.advance(10 * SPS);
    assert_eq!(b.posted, 2);
    assert_eq!(b.statements[..2], [1, 2]);
}

#[test]
fn an_npc_reacts_to_the_statement_not_to_the_exit() {
    let mut b = quiet([20; SEATS]);
    b.npc[5] = true;
    b.line[5] = 13 * SPS;
    b.due[5] = 13 * SPS;
    b.react[5] = 40;
    b.withdraw(0, 6 * SPS).unwrap();
    b.advance(10 * SPS);
    assert_eq!(b.exit[5], NEVER);
    b.advance(12 * SPS);
    assert_eq!(b.exit[5], 10 * SPS + 40);
}

#[test]
fn a_shout_can_tip_an_npc_over() {
    let mut b = quiet([20; SEATS]);
    b.npc[5] = true;
    b.line[5] = 10 * SPS;
    b.due[5] = 10 * SPS;
    b.react[5] = 30;
    b.shout(0, true, 9 * SPS + 50).unwrap();
    b.advance(12 * SPS);
    assert_eq!(b.exit[5], 9 * SPS + 80);
}

#[test]
fn shouts_are_capped_and_never_move_the_speaker() {
    let mut b = quiet([20; SEATS]);
    b.npc[5] = true;
    b.line[5] = 90 * SPS;
    b.due[5] = 90 * SPS;
    for k in 0..3 {
        b.shout(0, true, 100 + k).unwrap();
        b.shout(1, true, 100 + k).unwrap();
    }
    assert_eq!(b.shout(0, true, 200), Err(Refused::HoarseVoice));
    assert_eq!(b.nudge[5], -SHOUT_NUDGE_MAX_S * SPS as i32);
    b.hear(5, true, 300);
    assert_eq!(b.nudge[5], -SHOUT_NUDGE_MAX_S * SPS as i32);
    assert_eq!(b.said, 7);
}

#[test]
fn a_liar_who_has_left_says_safe() {
    let mut b = quiet([20; SEATS]);
    b.npc[5] = true;
    b.liar[5] = true;
    b.line[5] = 8 * SPS;
    b.due[5] = 8 * SPS;
    b.gloat[5] = 150;
    b.advance(10 * SPS);
    assert_eq!(b.shouts[0], Shout { slot: 9 * SPS + 50, seat: 5, run: false });
}

/// The property everything rests on: crank timing cannot change a round.
#[test]
fn outcome_does_not_depend_on_ticks() {
    for seed in 0..20_000 {
        let mut r = rng(seed ^ 0xABCD);
        let humans = 1 + (r() % 6) as usize;
        let mut presses: Vec<(u32, usize)> =
            (0..humans).map(|i| ((r() % 6000) as u32, i)).collect();
        presses.sort();
        let mut lazy = deal(seed, humans);
        let mut eager = lazy;
        let mut t = 0;
        for (slot, seat) in presses {
            while t < slot {
                eager.advance(t);
                t += 1 + (r() % 300) as u32;
            }
            if slot % 3 == 0 {
                assert_eq!(eager.shout(seat, slot % 2 == 0, slot), lazy.shout(seat, slot % 2 == 0, slot));
            }
            assert_eq!(eager.withdraw(seat, slot), lazy.withdraw(seat, slot));
        }
        eager.advance(7000);
        eager.advance(12_000);
        lazy.advance(12_000);
        assert_eq!(eager, lazy, "seed {seed}");
        assert!(lazy.is_shut());
    }
}

#[test]
fn money_out_always_equals_money_in() {
    for seed in 0..20_000 {
        let mut r = rng(seed ^ 0x5151);
        let mut b = deal(seed, 1);
        let _ = b.withdraw(0, (r() % 7000) as u32);
        b.advance(12_000);
        let pot = 1 + r() % 6_000_000_000;
        let out = b.payouts(pot);
        assert_eq!(out.iter().sum::<u64>(), pot);
        for i in 0..SEATS {
            if b.exits > 0 && b.exit[i] == NEVER {
                assert_eq!(out[i], 0);
            }
        }
    }
}

/// Of the NPCs that shout between 25 and 45 s, how many are out, and of all
/// NPCs at the moment of each of those shouts, how many are out?
fn tell(asked_slot: u64) -> (f64, f64) {
    let (mut shouts, mut from_outside, mut others, mut others_out) = (0u32, 0u32, 0u32, 0u32);
    for seed in 0..20_000 {
        let mut b = deal_at(seed, 1, asked_slot);
        b.advance(NEVER - 1);
        for s in &b.shouts[..b.said as usize] {
            if !(25 * SPS..45 * SPS).contains(&s.slot) {
                continue;
            }
            shouts += 1;
            from_outside += (b.exit[s.seat as usize] < s.slot) as u32;
            for i in (1..SEATS).filter(|i| *i != s.seat as usize) {
                others += 1;
                others_out += (b.exit[i] < s.slot) as u32;
            }
        }
    }
    (from_outside as f64 / shouts as f64, others_out as f64 / others as f64)
}

#[test]
fn a_shout_never_tells_who_has_left() {
    // The speaker is no likelier to be out than anyone who kept quiet.
    let (speaker, others) = tell(SHOUTS_DRAWN_FROM);
    assert!((speaker - others).abs() < 0.01, "{speaker:.3} {others:.3}");
    // The rule it replaced gave the speaker away every time.
    assert_eq!(tell(0).0, 1.0);
}

#[test]
fn what_an_npc_says_is_a_coin_toss() {
    let (mut said, mut run) = ([0u32; 2], [0u32; 2]);
    for seed in 0..20_000 {
        let mut b = deal(seed, 1);
        b.advance(NEVER - 1);
        for s in &b.shouts[..b.said as usize] {
            let out = (b.exit[s.seat as usize] < s.slot) as usize;
            said[out] += 1;
            run[out] += s.run as u32;
        }
    }
    for out in 0..2 {
        let share = run[out] as f64 / said[out] as f64;
        assert!((share - 0.5).abs() < 0.01, "{out} {share:.3}");
    }
}

/// How far three shouts from seat 0 move everybody's line, in slots.
fn swayed(asked_slot: u64, run: bool, by: usize) -> i32 {
    let mut b = deal_at(3, 2, asked_slot);
    b.speak = [NEVER; SEATS];
    for k in 0..3 {
        b.shout(by, run, 10 + k).unwrap();
    }
    assert_eq!(b.shout(by, run, 20), Err(Refused::HoarseVoice));
    b.nudge[SEATS - 1]
}

#[test]
fn npcs_believe_a_person_sooner_than_each_other() {
    let sps = SPS as i32;
    assert_eq!(swayed(LIES_CAPPED_FROM, false, 0), SHOUT_NUDGE_MAX_S * sps);
    assert_eq!(swayed(LIES_CAPPED_FROM, true, 1), -SHOUT_NUDGE_MAX_S * sps);
    assert_eq!(swayed(LIES_CAPPED_FROM - 1, false, 0), 9 * sps);
    assert_eq!(swayed(PEOPLE_HEARD_FROM, true, 1), -9 * sps);
    assert_eq!(swayed(PEOPLE_HEARD_FROM - 1, false, 0), 3 * sps);
    // Another NPC still counts for one second, and cannot undo a person.
    let mut b = deal(3, 2);
    b.speak = [NEVER; SEATS];
    b.hear(0, false, 10);
    b.hear(0, false, 11);
    b.hear(SEATS - 1, false, 12);
    assert_eq!(b.nudge[SEATS - 2], 5 * sps);
}

#[test]
fn lying_to_npcs_costs_them_and_never_the_pot() {
    let (mut quiet, mut lied) = (0u32, 0u32);
    for seed in 0..20_000 {
        for lie in [false, true] {
            let mut b = deal(seed, 1);
            b.advance(300);
            for k in 0..3 * lie as u32 {
                b.shout(0, false, 300 + k).unwrap();
            }
            b.advance(NEVER - 1);
            let inside = b.exit[1..].iter().filter(|e| **e == NEVER).count() as u32;
            *(if lie { &mut lied } else { &mut quiet }) += inside;
            assert_eq!(b.payouts(6_000_000).iter().sum::<u64>(), 6_000_000);
        }
    }
    assert!(lied as f64 > quiet as f64 * 1.3, "{quiet} {lied}");
}
