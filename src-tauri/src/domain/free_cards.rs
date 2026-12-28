//! Are the cards a researcher waits for free? Told from readings of the
//! servers that arrive one by one, once a minute in the background and once
//! a second while Monitor is open.
//!
//! Notable rules:
//! - a free card is what Monitor's "Free now" calls one (`facts.ts`):
//!   nothing runs on it, under 5% use and under 10% memory
//! - it has to stay so for two minutes: a script that trains one seed after
//!   the other leaves its card for as long as the next takes to load, mostly
//!   under a minute. Two minutes are three background readings in a row, and
//!   short enough to be there first
//! - all cards on one server: a run cannot spread over two
//! - no answer says nothing: after a lost connection, or a gap in the
//!   readings (this PC slept), the two minutes start again

use std::collections::HashMap;

use crate::entity::card_request::{CardWish, FreeCard};
use crate::entity::monitor::{GpuSample, MonitorTarget, Sample};

const BUSY_USE: f32 = 5.0; // percent
const TAKEN_MEMORY: f64 = 0.1; // of the card's
/// Two minutes, less what a background reading can come early.
const STEADY_MS: i64 = 110_000;
/// Two and a half background readings: longer without one is a gap.
const GAP_MS: i64 = 150_000;

/// What the readings of one server have shown so far.
struct Seen {
    last_at: i64,
    free_since: HashMap<u32, i64>, // by the card's index
}

/// The servers looked at while a request waits.
#[derive(Default)]
pub struct CardWatch(HashMap<MonitorTarget, Seen>);

fn is_free(gpu: &GpuSample) -> bool {
    let used = gpu.memory_used.unwrap_or(0) as f64;
    let total = gpu.memory_total.unwrap_or(0) as f64;
    gpu.processes.is_empty()
        && gpu.usage.unwrap_or(0.0) < BUSY_USE
        && (total == 0.0 || used < total * TAKEN_MEMORY)
}

fn free_memory(gpu: &GpuSample) -> u64 {
    let total = gpu.memory_total.unwrap_or(0);
    total.saturating_sub(gpu.memory_used.unwrap_or(0))
}

/// In GB of 10^9 bytes, though Monitor shows 2^30: a card sold as "24 GB"
/// reports 22.5 to 24 of the latter, and must not miss a wish for 24.
/// `fitting` in `wish.ts` counts the same way.
fn is_large_enough(gpu: &GpuSample, memory_gb: Option<u32>) -> bool {
    memory_gb.is_none_or(|gb| free_memory(gpu) >= u64::from(gb) * 1_000_000_000)
}

impl CardWatch {
    /// Takes in a server's newest reading, also one seen before. The cards
    /// that fit, all of them, once there are as many as wished for.
    pub fn read(
        &mut self,
        server: &MonitorTarget,
        sample: &Sample,
        wish: &CardWish,
        now: i64, // Unix ms, as the sample's time
    ) -> Option<Vec<FreeCard>> {
        if sample.error.is_some() {
            self.0.remove(server);
            return None;
        }
        // The cards or their programs were not told this time: wait for the
        // next reading, which is a gap if it takes too long.
        if sample.gpus.is_empty() || sample.programs_unknown {
            return None;
        }
        let at = i64::try_from(sample.at_ms).unwrap_or(i64::MAX);
        if !(0..GAP_MS).contains(&(now - at)) {
            return None; // an old one, from before this PC slept
        }
        let seen = self.0.entry(server.clone()).or_insert(Seen {
            last_at: at,
            free_since: HashMap::new(),
        });
        if !(0..GAP_MS).contains(&(at - seen.last_at)) {
            seen.free_since.clear();
        }
        seen.last_at = at;
        let free: Vec<_> = sample.gpus.iter().filter(|g| is_free(g)).collect();
        seen.free_since
            .retain(|index, _| free.iter().any(|g| g.index == *index));
        for gpu in &free {
            seen.free_since.entry(gpu.index).or_insert(at);
        }

        let cards: Vec<_> = free
            .into_iter()
            .filter(|g| at - seen.free_since[&g.index] >= STEADY_MS)
            .filter(|g| is_large_enough(g, wish.memory_gb))
            .map(|g| FreeCard {
                index: g.index,
                name: g.name.clone(),
                memory_free: free_memory(g),
            })
            .collect();
        (cards.len() >= wish.count as usize).then_some(cards)
    }

    /// Nobody waits any more.
    pub fn clear(&mut self) {
        self.0.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::entity::monitor::GpuProcess;

    const MINUTE: i64 = 60_000;
    const GB: u64 = 1 << 30;

    fn lab() -> MonitorTarget {
        MonitorTarget::Ssh { host: "lab".into() }
    }

    fn wish(count: u32, memory_gb: Option<u32>) -> CardWish {
        CardWish {
            count,
            memory_gb,
            servers: vec![],
        }
    }

    /// A card with somebody's program on it, or free.
    fn card(index: u32, busy: bool) -> GpuSample {
        GpuSample {
            index,
            usage: Some(if busy { 90.0 } else { 0.0 }),
            memory_used: Some(if busy { 20 * GB } else { 0 }),
            memory_total: Some(24 * GB),
            processes: vec![GpuProcess::default(); usize::from(busy)],
            ..GpuSample::default()
        }
    }

    fn reading(at: i64, busy: &[bool]) -> Sample {
        Sample {
            at_ms: at as u64,
            gpus: (0..).zip(busy).map(|(i, b)| card(i, *b)).collect(),
            ..Sample::default()
        }
    }

    /// The cards told after each reading of `lab`, one a minute.
    fn told(wish: &CardWish, readings: &[&[bool]]) -> Vec<Vec<u32>> {
        let mut watch = CardWatch::default();
        (0..)
            .zip(readings)
            .map(|(minute, busy)| {
                let at = (minute + 1) * MINUTE;
                let found = watch.read(&lab(), &reading(at, busy), wish, at);
                let cards = found.unwrap_or_default();
                cards.iter().map(|c| c.index).collect()
            })
            .collect()
    }

    #[test]
    fn cards_count_once_they_stayed_free_for_two_minutes() {
        let told = told(
            &wish(2, None),
            &[
                &[true, false, true],
                &[true, false, false],
                &[true, false, false],
                &[true, false, false],
            ],
        );
        assert_eq!(told, [vec![], vec![], vec![], vec![1, 2]]);
    }

    #[test]
    fn the_gap_between_two_jobs_of_somebody_is_not_free() {
        // Free at one reading, or at two, then the next seed runs.
        let free: &[bool] = &[false];
        let busy: &[bool] = &[true];
        let told = told(
            &wish(1, None),
            &[busy, free, busy, free, free, busy, free, free, free],
        );
        assert!(told[..8].iter().all(Vec::is_empty));
        assert_eq!(told[8], [0]);
    }

    #[test]
    fn the_cards_must_be_on_one_server() {
        let mut watch = CardWatch::default();
        let dgx = MonitorTarget::Ssh { host: "dgx".into() };
        for minute in 1..6 {
            let at = minute * MINUTE;
            let one = reading(at, &[false, true]);
            for server in [lab(), dgx.clone()] {
                assert_eq!(watch.read(&server, &one, &wish(2, None), at), None);
            }
        }
    }

    #[test]
    fn a_lost_connection_is_not_free_and_starts_the_wait_again() {
        let mut watch = CardWatch::default();
        let lost = Sample {
            error: Some("timed out".into()),
            ..reading(3 * MINUTE, &[])
        };
        let mut read = |sample: &Sample, at| watch.read(&lab(), sample, &wish(1, None), at);
        for minute in 1..3 {
            assert_eq!(
                read(&reading(minute * MINUTE, &[false]), minute * MINUTE),
                None
            );
        }
        assert_eq!(read(&lost, 3 * MINUTE), None);
        assert_eq!(read(&reading(4 * MINUTE, &[false]), 4 * MINUTE), None);
        assert_eq!(read(&reading(5 * MINUTE, &[false]), 5 * MINUTE), None);
        assert!(read(&reading(6 * MINUTE, &[false]), 6 * MINUTE).is_some());
    }

    #[test]
    fn what_was_free_before_this_pc_slept_does_not_count() {
        let mut watch = CardWatch::default();
        let mut read = |at, now| watch.read(&lab(), &reading(at, &[false]), &wish(1, None), now);
        let woken = 500 * MINUTE;
        assert_eq!(read(MINUTE, MINUTE), None);
        assert_eq!(read(2 * MINUTE, 2 * MINUTE), None);
        assert_eq!(read(2 * MINUTE, woken), None);
        assert_eq!(read(woken, woken), None);
        assert!(read(woken + 2 * MINUTE, woken + 2 * MINUTE).is_some());
    }

    #[test]
    fn unknown_programs_do_not_make_a_card_free() {
        let mut watch = CardWatch::default();
        for minute in 1..6 {
            let at = minute * MINUTE;
            let unknown = Sample {
                programs_unknown: true,
                ..reading(at, &[false])
            };
            assert_eq!(watch.read(&lab(), &unknown, &wish(1, None), at), None);
        }
    }

    #[test]
    fn held_memory_and_a_little_use_are_not_free() {
        let mut held = card(0, false);
        held.memory_used = Some(3 * GB);
        assert!(!is_free(&held));
        held.memory_used = Some(2 * GB);
        assert!(is_free(&held));
        held.usage = Some(5.0);
        assert!(!is_free(&held));
    }

    #[test]
    fn a_card_is_as_large_as_it_was_sold() {
        let mut a10 = card(0, false);
        a10.memory_total = Some(23_028 << 20); // an A10, "24 GB"
        assert!(is_large_enough(&a10, None));
        assert!(is_large_enough(&a10, Some(24)));
        assert!(!is_large_enough(&a10, Some(32)));
    }
}
