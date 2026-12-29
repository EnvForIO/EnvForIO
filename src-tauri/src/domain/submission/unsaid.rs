//! Dates that a step sent without saying so. Since migration 35 a date knows
//! the step that sent it; before that the step only ticked it with its own
//! day. Migration 36 joined the two where the days agree. Where the step's day
//! was corrected in between they do not, and one letter is there twice.
//!
//! Notable rules:
//! - only steps from before 35 are asked; one noted since then says it itself
//! - a step's day never passes the step before it or after it, so what it
//!   sent was done between those two
//! - a step sends one date: the one added last, as in migration 36
//! - a past round that the user wrote down has one day, when it was sent. It
//!   stays a round of its own where the step's number says there were some

use std::collections::{HashMap, HashSet};

use crate::entity::submission::SubmissionDateKind as Kind;

/// A step that has a place in the order, in which they are given.
#[derive(Debug, Clone)]
pub struct Step {
    pub id: i64,
    pub date: String,
    pub sends: Option<Kind>,  // from before 35, and no date says it was by it
    pub round: Option<usize>, // the number it began: 1 is R1
}

/// A date that is done, nobody knows by what.
#[derive(Debug, Clone)]
pub struct Done {
    pub id: i64,
    pub kind: Kind,
    pub day: String, // when it was due
    pub on: String,
}

/// The step of each such date that has one.
pub fn steps_of(dates: &[Done], steps: &[Step]) -> HashMap<i64, i64> {
    let mut last_first: Vec<&Done> = dates.iter().collect();
    last_first.sort_by_key(|date| -date.id);
    let mut taken = HashSet::new();
    let mut found = HashMap::new();
    for date in last_first {
        let mut began = 0; // rounds, up to this step
        for (i, step) in steps.iter().enumerate() {
            began += usize::from(step.round.is_some());
            let is_after = i == 0 || steps[i - 1].date <= date.on;
            let is_before = steps.get(i + 1).is_none_or(|next| date.on <= next.date);
            let is_round = date.day == date.on && step.round.is_some_and(|n| n > began);
            let is_its = step.sends == Some(date.kind) && is_after && is_before && !is_round;
            if is_its && taken.insert(step.id) {
                found.insert(date.id, step.id);
                break;
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    fn step(id: i64, date: &str, sends: Option<Kind>, round: Option<usize>) -> Step {
        let date = date.into();
        Step {
            id,
            date,
            sends,
            round,
        }
    }

    fn done(id: i64, day: &str, on: &str) -> Done {
        Done {
            id,
            kind: Kind::Revise,
            day: day.into(),
            on: on.into(),
        }
    }

    #[test]
    fn between_the_steps_around_it_and_once() {
        let steps = [
            step(1, "2026-01-09", None, None),
            step(2, "2026-06-05", Some(Kind::Revise), Some(1)),
            step(3, "2026-08-01", None, None),
            step(4, "2026-09-01", Some(Kind::Revise), Some(2)),
        ];
        let of = |dates: &[Done]| {
            let mut found: Vec<_> = steps_of(dates, &steps).into_iter().collect();
            found.sort_unstable();
            found
        };
        assert_eq!(of(&[done(7, "2026-06-10", "2026-06-01")]), [(7, 2)]);
        assert_eq!(of(&[done(7, "2026-09-10", "2026-09-05")]), [(7, 4)]);
        assert_eq!(of(&[done(7, "2025-06-10", "2025-06-01")]), []);
        let two = [
            done(7, "2026-06-10", "2026-06-01"),
            done(8, "2026-06-20", "2026-06-02"),
        ];
        assert_eq!(of(&two), [(8, 2)]);
        // Sent on the day it was due.
        assert_eq!(of(&[done(7, "2026-06-01", "2026-06-01")]), [(7, 2)]);
    }

    #[test]
    fn a_round_nobody_noted_is_not_taken_for_the_next() {
        let steps = [
            step(1, "2026-01-09", None, None),
            step(2, "2026-06-05", Some(Kind::Revise), Some(2)),
        ];
        let by_hand = done(7, "2026-03-01", "2026-03-01");
        assert!(steps_of(&[by_hand], &steps).is_empty());
        let planned = done(7, "2026-06-10", "2026-06-01");
        assert_eq!(steps_of(&[planned], &steps)[&7], 2);
    }
}
