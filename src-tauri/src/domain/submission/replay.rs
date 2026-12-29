//! Where a submission is by the steps in its history: each is taken again,
//! as it was noted. Once a step is deleted, this says what the submission
//! would be if it had never been noted.
//!
//! Notable rules:
//! - a step that no longer makes sense ("final version sent" without an
//!   acceptance) does nothing, but keeps its line
//! - the user's dates that a deleted step took over or ended are free again:
//!   a later step may take or end them, as it would have

use std::collections::{HashMap, HashSet};

use chrono::NaiveDate;

use super::steps::{note, Place};
use crate::entity::submission::{Noted, Step, SubmissionDateKind as Kind};

/// A line of the history that is a step.
#[derive(Debug, Clone)]
pub struct Line {
    pub id: i64,
    pub step: Step, // without its deadline, which is `due_at`
    pub date: String,
    pub is_dated: bool, // the user said since when
    pub noted_at: i64,
    pub look_on: Option<String>,
    pub due_at: Option<i64>,
    pub is_due_given: bool,
}

/// A date of the user's that the step `by` took over or ended.
#[derive(Debug, Clone)]
pub struct Held {
    pub id: i64,
    pub kind: Kind,
    pub day: String,
    pub due_at: Option<i64>, // the end of the day where the hour is not known
    pub by: i64,
}

/// What becomes of such a date.
#[derive(Debug, Clone, PartialEq)]
pub enum Fate {
    Open,
    Taken { by: i64 },
    Done { by: i64, on: String },
}

#[derive(Debug, Clone)]
pub struct Replayed {
    pub place: Place,
    /// The step that says when the site was looked at last, and when next.
    pub looked: i64,
    /// The steps that did something, in their order.
    pub taken: Vec<i64>,
    /// The deadline that each asking step came to have.
    pub due: HashMap<i64, Option<i64>>,
    pub fates: HashMap<i64, Fate>,
}

/// The kind of date that a step asks for.
pub fn asks(step: &Step) -> Option<Kind> {
    match step {
        Step::ReviewsOut { reply: true, .. } => Some(Kind::Reply),
        Step::RevisionAsked { .. } => Some(Kind::Revise),
        Step::Accepted { .. } => Some(Kind::SendFinal),
        _ => None,
    }
}

/// Does `step` send what the date `kind` is for? Then it was done that day.
pub fn sends(step: &Step, kind: Kind) -> bool {
    matches!(
        (step, kind),
        (Step::ReplySent, Kind::Reply) | (Step::RevisionSent, Kind::Revise)
    )
}

/// Takes the steps `lines` one after the other from `start`, which the line
/// `first` ("Submitted") stands for.
pub fn replay(start: Place, first: i64, lines: &[Line], held: &[Held]) -> Replayed {
    let mut now = Replayed {
        place: start,
        looked: first,
        taken: Vec::new(),
        due: HashMap::new(),
        fates: HashMap::new(),
    };
    let mut free: Vec<&Held> = Vec::new();
    let mut waiting: Vec<&Held> = held.iter().collect();
    waiting.sort_by_key(|date| (date.by, date.id));
    let there: HashSet<i64> = lines.iter().map(|line| line.id).collect();
    for line in lines {
        // Those of steps that are gone, from where these stood.
        let (come, rest) = waiting
            .into_iter()
            .partition(|date| date.by < line.id && !there.contains(&date.by));
        free.extend::<Vec<&Held>>(come);
        waiting = rest;
        let (its_own, rest): (Vec<&Held>, Vec<&Held>) =
            waiting.into_iter().partition(|date| date.by == line.id);
        waiting = rest;

        let today: NaiveDate = line.date.parse().unwrap_or_default();
        let noted = Noted {
            step: line.step.clone(),
            since: line.is_dated.then(|| line.date.clone()),
            look_on: line.look_on.clone(),
        };
        let Ok(mut to) = note(&now.place, &noted, today, line.noted_at) else {
            free.extend(its_own);
            continue;
        };
        if !matches!(line.step, Step::Coauthor { .. }) {
            to.look_on.clone_from(&line.look_on); // as it was worked out then
            now.looked = line.id;
        }
        let mut near: Vec<&Held> = its_own;
        near.append(&mut free);
        for date in near {
            let fate = if asks(&line.step) == Some(date.kind) {
                to.due_at = to.due_at.or(date.due_at);
                Some(Fate::Taken { by: line.id })
            } else {
                let by = line.id;
                // An acceptance ended them before 0.3.0 was out.
                let was_ended = matches!(line.step, Step::Accepted { .. }) && date.by == by;
                let on = match sends(&line.step, date.kind) {
                    true => Some(line.date.clone()),
                    false => was_ended.then(|| date.day.clone()),
                };
                on.map(|on| Fate::Done { by, on })
            };
            match fate {
                Some(fate) => {
                    now.fates.insert(date.id, fate);
                }
                None => free.push(date),
            }
        }
        if asks(&line.step).is_some() {
            if line.is_due_given {
                to.due_at = line.due_at;
            }
            now.due.insert(line.id, to.due_at);
        }
        now.taken.push(line.id);
        now.place = to;
    }
    for date in free.into_iter().chain(waiting) {
        now.fates.insert(date.id, Fate::Open);
    }
    now
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::entity::submission::{Need, SubmissionStage, VenueOutcome};

    fn start() -> Place {
        Place {
            stage: SubmissionStage::Submitted,
            stage_since: "2026-10-01".into(),
            round: 0,
            outcome: None,
            decision: String::new(),
            needs: None,
            due_at: None,
            with_coauthor: false,
            noted_at: 1,
            look_on: None,
            wrote_editor_on: None,
            reviews_in: None,
            reviews_of: None,
            venue_dates: Vec::new(),
        }
    }

    fn line(id: i64, step: Step) -> Line {
        Line {
            id,
            step,
            date: format!("2026-11-{id:02}"),
            is_dated: false,
            noted_at: id,
            look_on: None,
            due_at: None,
            is_due_given: false,
        }
    }

    fn asked() -> Step {
        Step::RevisionAsked {
            due_at: None,
            decision: "Major revision".into(),
        }
    }

    fn accepted() -> Step {
        Step::Accepted {
            due_at: None,
            decision: String::new(),
        }
    }

    #[test]
    fn steps_without_what_they_follow_from_do_nothing() {
        let lines = [
            line(2, asked()),
            line(4, Step::FinalSent),
            line(5, Step::NoChange),
        ];
        let now = replay(start(), 1, &lines, &[]);
        assert_eq!(now.taken, [2, 5]);
        assert_eq!(now.place.needs, Some(Need::Revise));
        assert_eq!(
            (now.place.stage_since.as_str(), now.looked),
            ("2026-11-02", 5)
        );
        let whole = [
            line(2, asked()),
            line(3, accepted()),
            line(4, Step::FinalSent),
        ];
        let now = replay(start(), 1, &whole, &[]);
        assert_eq!(
            (now.place.needs, now.place.outcome),
            (None, Some(VenueOutcome::Accepted))
        );
    }

    #[test]
    fn a_freed_date_goes_to_the_step_that_would_have_had_it() {
        let date = Held {
            id: 7,
            kind: Kind::Revise,
            day: "2027-03-03".into(),
            due_at: Some(99),
            by: 2,
        };
        let fate = |lines: &[Line]| {
            let now = replay(start(), 1, lines, std::slice::from_ref(&date));
            (now.fates[&7].clone(), now.place.due_at)
        };
        let (first, sent, second) = (
            line(2, asked()),
            line(3, Step::RevisionSent),
            line(4, asked()),
        );
        assert_eq!(
            fate(&[first.clone(), sent.clone()]),
            (Fate::Taken { by: 2 }, None)
        );
        assert_eq!(fate(&[]), (Fate::Open, None));
        let on = "2026-11-03".to_string();
        assert_eq!(
            fate(&[sent.clone(), second.clone()]),
            (Fate::Done { by: 3, on }, None)
        );
        assert_eq!(fate(&[second]), (Fate::Taken { by: 4 }, Some(99)));
        // It was in the step that asked before the paper was accepted.
        assert_eq!(fate(&[line(3, accepted())]).0, Fate::Open);
    }
}
