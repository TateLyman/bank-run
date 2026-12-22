//! Plays Bank Run rounds with the same `bank-core` crate the program runs.
//!
//!   cargo run --release -p sim -- [rounds]      (default 300000)
//!
//! Prints JSON. Returns are per 1.00 staked, averaged over the rounds.
use bank_core::*;
use std::thread;

const SPS: u32 = 100;

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
    /// Roughly normal, mean 0, standard deviation 1.
    fn bell(&mut self) -> f64 {
        (0..12).map(|_| self.below(1 << 20) as f64 / (1u64 << 20) as f64).sum::<f64>() - 6.0
    }
    fn deal(&mut self, npc: [bool; SEATS]) -> Books {
        let mut bytes = [0u8; 128];
        for c in bytes.chunks_mut(8) {
            c.copy_from_slice(&self.next().to_le_bytes());
        }
        Books::deal(&bytes, npc, SPS, LIES_CAPPED_FROM)
    }
}

/// Leave when `t + heed * shown >= base + slope * drawer`, all in seconds.
#[derive(Clone, Copy, Debug)]
struct Plan {
    base: f64,
    slope: f64,
    heed: f64,
    say: Say,
}
/// What the player does with their three shouts.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Say {
    Nothing,
    /// All three, half a second apart, from this second on.
    From(u32, bool),
    /// All three, half a second apart, as soon as they are out.
    Outside(bool),
}
const NEVER_LEAVE: Plan = Plan { base: 1e6, slope: 0.0, heed: 0.0, say: Say::Nothing };
const fn at(s: f64) -> Plan {
    Plan { base: s, slope: 0.0, heed: 0.0, say: Say::Nothing }
}

#[derive(Default, Clone, Copy)]
struct Tally {
    rounds: u64,
    ret: f64,
    ret_sq: f64,
    len_s: f64,
    ruined: u64,
    me_ruined: u64,
    nobody: u64,
    bad_sum: u64,
}

/// Play one round. `None` seats are NPCs. Tallies plan 0, which is dealt a
/// random seat so that same-slot ties never favour it. Humans miss their
/// intended moment by about a second and take 0.25 to 1.15 s to react.
fn play(rng: &mut Rng, plans: &[Option<Plan>; SEATS], t: &mut Tally) {
    let mut plans = *plans;
    let me = rng.below(SEATS as u64) as usize;
    plans.swap(0, me);
    let mut b = rng.deal(core::array::from_fn(|i| plans[i].is_none()));
    let line: [f64; SEATS] = core::array::from_fn(|i| match plans[i] {
        Some(p) => (p.base + p.slope * b.drawers[i] as f64 + rng.bell()).max(3.0),
        None => f64::INFINITY,
    });
    let react: [u32; SEATS] =
        core::array::from_fn(|_| SPS / 4 + rng.below(SPS as u64 * 9 / 10) as u32);
    let say = plans[me].map_or(Say::Nothing, |p| p.say);
    let mut words = 0;
    while !b.is_shut() {
        let last = b.posted as u32 * STATEMENT_S * SPS;
        let shown = if b.posted == 0 { 0 } else { b.statements[b.posted as usize - 1] } as f64;
        let next_post = last + STATEMENT_S * SPS;
        // Who presses first before the next statement?
        let (mut who, mut due) = (SEATS, next_post);
        for i in 0..SEATS {
            let Some(p) = plans[i] else { continue };
            if b.exit[i] != NEVER {
                continue;
            }
            let nerve = ((line[i] - p.heed * shown) * SPS as f64).clamp(0.0, 1e9) as u32;
            let d = if nerve <= last { last + if last > 0 { react[i] } else { 0 } } else { nerve };
            if d < due {
                (who, due) = (i, d);
            }
        }
        let next_word = match say {
            _ if words == 3 => NEVER,
            Say::Nothing => NEVER,
            Say::From(s, _) => s * SPS + words * SPS / 2,
            Say::Outside(_) if b.exit[me] == NEVER => NEVER,
            Say::Outside(_) => b.exit[me] + (words + 1) * SPS / 2,
        };
        if next_word <= due {
            let (Say::From(_, run) | Say::Outside(run)) = say else { unreachable!() };
            let _ = b.shout(me, run, next_word);
            words += 1;
        } else if who < SEATS {
            let _ = b.withdraw(who, due);
        } else {
            b.advance(next_post);
        }
    }
    let pot = 6_000_000u64;
    let out = b.payouts(pot);
    let r = out[me] as f64 / 1_000_000.0;
    t.rounds += 1;
    t.ret += r;
    t.ret_sq += r * r;
    t.len_s += b.shut as f64 / SPS as f64;
    t.nobody += (b.exits == 0) as u64;
    t.bad_sum += (out.iter().sum::<u64>() != pot) as u64;
    if b.exits > 0 {
        t.ruined += b.exit.iter().filter(|e| **e == NEVER).count() as u64;
        t.me_ruined += (b.exit[me] == NEVER) as u64;
    }
}

fn run(rounds: u64, plans: [Option<Plan>; SEATS]) -> Tally {
    let cores = thread::available_parallelism().map_or(4, |n| n.get()) as u64;
    let parts: Vec<_> = (0..cores)
        .map(|c| {
            thread::spawn(move || {
                // Every plan meets the same deals, so comparisons are paired.
                let (mut rng, mut t) = (Rng(0xBA2C ^ (c << 40)), Tally::default());
                for _ in 0..rounds / cores {
                    play(&mut rng, &plans, &mut t);
                }
                t
            })
        })
        .collect();
    let mut sum = Tally::default();
    for p in parts {
        let t = p.join().unwrap();
        sum.rounds += t.rounds;
        sum.ret += t.ret;
        sum.ret_sq += t.ret_sq;
        sum.len_s += t.len_s;
        sum.ruined += t.ruined;
        sum.me_ruined += t.me_ruined;
        sum.nobody += t.nobody;
        sum.bad_sum += t.bad_sum;
    }
    sum
}

fn vs_npcs(p: Plan) -> [Option<Plan>; SEATS] {
    [Some(p), None, None, None, None, None]
}

/// Best plan for seat 0 against `rest`, by grid search on `n` rounds each.
fn best(n: u64, rest: Option<Plan>, say: Say, slopes: &[f64], heeds: &[f64]) -> Plan {
    let mut top = (f64::MIN, at(0.0));
    for base in (8..=56).step_by(3) {
        for &slope in slopes {
            for &heed in heeds {
                let p = Plan { base: base as f64, slope, heed, say };
                let mut plans = [rest; SEATS];
                plans[0] = Some(p);
                let r = run(n, plans).ret;
                if r > top.0 {
                    top = (r, p);
                }
            }
        }
    }
    top.1
}

fn row(name: &str, p: Plan, t: Tally) -> String {
    let n = t.rounds as f64;
    let mean = t.ret / n;
    let se = ((t.ret_sq / n - mean * mean) / n).sqrt();
    format!(
        "    {{\"plan\":\"{name}\",\"base\":{},\"per_drawer\":{},\"per_exit_shown\":{},\"return\":{mean:.4},\"std_err\":{se:.4},\"mean_round_s\":{:.1},\"this_player_ruined\":{:.3},\"all_six_ruined_on_average\":{:.3},\"nobody_escaped\":{:.4},\"payout_mismatches\":{}}}",
        p.base, p.slope, p.heed, t.len_s / n, t.me_ruined as f64 / n, t.ruined as f64 / n / 6.0, t.nobody as f64 / n, t.bad_sum
    )
}

/// What leaving at each second usually pays, going only on what everyone can
/// see: the clock and the last count. Median in whole dollars of a $100 stake
/// against five NPCs, over rounds whose doors were still open. The page shows it
/// under the player's shares.
fn usual(rounds: u64) -> String {
    const LAST: usize = 70;
    let mut rng = Rng(0x5AFE);
    let mut paid: Vec<[Vec<u32>; SEATS]> = (0..=LAST).map(|_| Default::default()).collect();
    for n in 0..rounds {
        let s = 1 + n as usize % LAST;
        let me = rng.below(SEATS as u64) as usize;
        let mut b = rng.deal(core::array::from_fn(|i| i != me));
        if b.withdraw(me, s as u32 * SPS).is_err() {
            continue;
        }
        let shown = if b.posted == 0 { 0 } else { b.statements[b.posted as usize - 1] } as usize;
        b.advance(NEVER - 1);
        paid[s][shown].push((b.payouts(60_000)[me] / 100) as u32);
    }
    let rows: Vec<String> = paid[1..]
        .iter_mut()
        .map(|by_count| {
            let all: Vec<String> = by_count
                .iter_mut()
                .map(|p| {
                    p.sort_unstable();
                    // Too rare to say anything about.
                    if p.len() < 60 { "null".into() } else { p[p.len() / 2].to_string() }
                })
                .collect();
            format!("[{}]", all.join(","))
        })
        .collect();
    format!("[\n{}\n]", rows.join(",\n"))
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("usual") {
        return println!("{}", usual(4_000_000));
    }
    let rounds: u64 = std::env::args().nth(1).and_then(|a| a.parse().ok()).unwrap_or(300_000);
    let grid = rounds / 15;
    let slopes = [0.0, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8];
    let heeds = [0.0, 2.5, 5.0, 7.5, 10.0, 12.5, 15.0, 17.5];

    let informed = best(grid, None, Say::Nothing, &slopes[1..], &heeds);
    let steady = best(grid, None, Say::Nothing, &[0.0], &heeds);
    let mut rows = vec![];
    for (name, p) in [
        ("informed: best plan using drawer and statements", informed),
        ("steady: best plan ignoring own drawer", steady),
        ("npc temperament without the noise", Plan { base: 26.0, slope: 1.6, heed: 5.0, say: Say::Nothing }),
        ("always leave at 20 s", at(20.0)),
        ("panic at 8 s", at(8.0)),
        ("never leave", NEVER_LEAVE),
    ] {
        rows.push(row(name, p, run(rounds, vs_npcs(p))));
    }

    // Is it worth shouting? Three shouts, and the best plan to go with them.
    for (name, say) in [
        ("both clues, and three times it's safe at the start", Say::From(3, false)),
        ("both clues, and three times it's safe at 25 s", Say::From(25, false)),
        ("both clues, and three times it's safe once outside", Say::Outside(false)),
        ("both clues, and three times run at the start", Say::From(3, true)),
        ("both clues, and three times run once outside", Say::Outside(true)),
    ] {
        let p = best(grid, None, say, &slopes[1..], &heeds);
        rows.push(row(name, p, run(rounds, vs_npcs(p))));
    }
    // And with no clue at all, only a clock?
    for (name, say) in [
        ("no clues, only the clock", Say::Nothing),
        ("no clues, and three times it's safe at the start", Say::From(3, false)),
        ("no clues, and three times it's safe at 25 s", Say::From(25, false)),
    ] {
        let p = best(grid, None, say, &[0.0], &[0.0]);
        rows.push(row(name, p, run(rounds, vs_npcs(p))));
    }

    // Is each clue worth reading? Drop one at a time and re-tune the rest.
    let deaf = best(grid, None, Say::Nothing, &slopes, &[0.0]);
    rows.push(row("best plan ignoring statements", deaf, run(rounds, vs_npcs(deaf))));

    // Six humans: one deviates while five follow the temperament rule.
    let rule = Plan { base: 26.0, slope: 1.6, heed: 5.0, say: Say::Nothing };
    let mut six = vec![];
    for (name, p) in [
        ("follows the rule like the others", rule),
        ("best reply to the rule", best(grid, Some(rule), Say::Nothing, &slopes, &heeds)),
        ("best reply ignoring own drawer", best(grid, Some(rule), Say::Nothing, &[0.0], &heeds)),
        ("best reply ignoring statements", best(grid, Some(rule), Say::Nothing, &slopes, &[0.0])),
        ("the rule without the drawer (+16 s flat)", Plan { base: 42.0, slope: 0.0, heed: 5.0, say: Say::Nothing }),
        ("the rule without the statements", Plan { heed: 0.0, ..rule }),
    ] {
        let mut s = [Some(rule); SEATS];
        s[0] = Some(p);
        six.push(row(name, p, run(rounds, s)));
    }
    let npc = run(rounds, [None; SEATS]);
    println!(
        "{{\n  \"rounds_per_row\":{rounds},\n  \"one_player_vs_five_npcs\":[\n{}\n  ],\n  \"one_human_vs_five_humans_on_the_rule\":[\n{}\n  ],\n  \"six_npcs\":[\n{}\n  ]\n}}",
        rows.join(",\n"),
        six.join(",\n"),
        row("npc", NEVER_LEAVE, npc)
    );
}
