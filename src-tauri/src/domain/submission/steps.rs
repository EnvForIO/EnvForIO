//! What each step does to where a submission is.
//!
//! Notable rules:
//! - conferences and journals may take every step: venues differ, and the
//!   user may note only some of them. Refused is only what makes no sense
//! - `needs` says what has to be done, also while a coauthor does it
//! - a decision keeps the venue's words until the next one, which has its own
//!   or none: an accepted paper is not left with "Major revision"
//! - a plan for another venue leaves the choice open: while there is a plan it
//!   is not asked for, and it is again once the plan is gone (`query.rs`)
//! - after a step of the user's own the site is looked at again: on the
//!   venue's dates, on the day the user picks, else in a month. When they
//!   have just read the site and pick no day, they want no reminder

use chrono::{Months, NaiveDate};

use crate::entity::submission::{Need, Noted, Step, SubmissionStage, VenueOutcome};

/// The part of a submission that steps change. Days are 'YYYY-MM-DD'.
#[derive(Debug, Clone, PartialEq)]
pub struct Place {
    pub stage: SubmissionStage,
    pub stage_since: String,
    pub round: u32,
    pub outcome: Option<VenueOutcome>,
    pub decision: String, // the last one, in the venue's words
    pub needs: Option<Need>,
    pub due_at: Option<i64>,
    pub with_coauthor: bool,
    pub noted_at: i64,
    pub look_on: Option<String>,
    pub wrote_editor_on: Option<String>,
    pub reviews_in: Option<u32>,
    pub reviews_of: Option<u32>,
    /// The venue's own dates, which steps only read.
    pub venue_dates: Vec<String>,
}

const DECIDED: &str =
    "there is a decision already. If it is wrong, note first where the paper is now";

/// Why this step cannot be taken from here.
fn refusal(at: &Place, step: &Step) -> Option<&'static str> {
    let is_accepted = at.outcome == Some(VenueOutcome::Accepted);
    match step {
        Step::ReplySent | Step::RevisionSent | Step::WroteToEditor if at.outcome.is_some() => {
            Some(DECIDED)
        }
        Step::FinalSent if !is_accepted => {
            Some("a final version comes after the paper is accepted")
        }
        Step::FinalSent if at.needs != Some(Need::SendFinal) => {
            Some("the final version is sent already")
        }
        Step::LetRest if at.needs != Some(Need::ChooseNext) => {
            Some("only a rejected paper can be let rest")
        }
        Step::Planned { .. } if at.outcome.is_none() || is_accepted => {
            Some("the paper is still at this venue")
        }
        Step::Withdrawn if at.outcome.is_some() && !is_accepted => {
            Some("the paper is no longer at this venue")
        }
        Step::Coauthor { has_it: true } if at.needs.is_none() => {
            Some("there is nothing to do for a coauthor now")
        }
        _ => None,
    }
}

fn in_a_month(today: NaiveDate) -> String {
    (today + Months::new(1)).to_string()
}

impl Place {
    fn is_waited_for(&self) -> bool {
        self.outcome.is_none() && self.needs.is_none()
    }

    /// The day to look again when the user names none.
    pub fn usual_look(&self, today: NaiveDate) -> Option<String> {
        let now = today.to_string();
        let venue_tells = self.venue_dates.iter().any(|day| *day > now);
        (self.is_waited_for() && !venue_tells).then(|| in_a_month(today))
    }

    /// It came to `stage` on `since`, with nothing to do yet.
    fn enter(&mut self, stage: SubmissionStage, since: Option<&str>, today: NaiveDate) {
        let is_new = self.stage != stage;
        if is_new || since.is_some() {
            self.stage_since = since.map_or_else(|| today.to_string(), str::to_string);
        }
        if is_new {
            self.wrote_editor_on = None; // it was about the stage before
        }
        self.stage = stage;
        self.outcome = None;
        self.need(None, None);
    }

    fn need(&mut self, needs: Option<Need>, due_at: Option<i64>) {
        self.needs = needs;
        self.due_at = due_at;
        self.with_coauthor = false;
    }

    fn decide(&mut self, outcome: VenueOutcome, needs: Option<Need>, due_at: Option<i64>) {
        self.outcome = Some(outcome);
        self.need(needs, due_at);
    }
}

/// Where a submission is after `noted`, on `today` at `now` (Unix ms). Its
/// days are checked by the caller.
pub fn note(at: &Place, noted: &Noted, today: NaiveDate, now: i64) -> Result<Place, &'static str> {
    if let Some(why) = refusal(at, &noted.step) {
        return Err(why);
    }
    let since = noted.since.as_deref();
    // Noted again without the date: the one known stays.
    let due = |given: Option<i64>, need| given.or(at.due_at.filter(|_| at.needs == Some(need)));
    let mut to = at.clone();
    match &noted.step {
        // Not news of the venue: when it was last looked at stays.
        Step::Coauthor { has_it } => {
            to.with_coauthor = *has_it;
            if noted.look_on.is_some() {
                to.look_on = noted.look_on.clone();
            }
            return Ok(to);
        }
        Step::NoChange => {}
        Step::WithEditor => to.enter(SubmissionStage::WithEditor, since, today),
        Step::InReview => to.enter(SubmissionStage::InReview, since, today),
        Step::ReviewsOut { reply, due_at } => {
            to.enter(SubmissionStage::ReviewsOut, since, today);
            if *reply {
                to.need(Some(Need::Reply), due(*due_at, Need::Reply));
            }
        }
        Step::ReplySent => to.enter(SubmissionStage::ReplySent, since, today),
        Step::RevisionAsked { due_at, decision } => {
            to.enter(SubmissionStage::Revision, since, today);
            to.decision = decision.trim().to_string();
            to.need(Some(Need::Revise), due(*due_at, Need::Revise));
        }
        Step::RevisionSent => {
            // The next round has its own clock and its own reviews.
            to.enter(
                SubmissionStage::RevisionSent,
                Some(since.unwrap_or(&today.to_string())),
                today,
            );
            to.wrote_editor_on = None;
            to.round += 1;
            to.reviews_in = None;
            to.reviews_of = None;
        }
        Step::Accepted { due_at, decision } => {
            to.decision = decision.trim().to_string();
            to.enter(SubmissionStage::Decided, since, today);
            let due = due(*due_at, Need::SendFinal);
            to.decide(VenueOutcome::Accepted, Some(Need::SendFinal), due);
        }
        Step::Rejected { decision } => {
            to.decision = decision.trim().to_string();
            to.enter(SubmissionStage::Decided, since, today);
            to.decide(VenueOutcome::Rejected, Some(Need::ChooseNext), None);
        }
        Step::Withdrawn => {
            to.enter(SubmissionStage::Decided, since, today);
            to.decide(VenueOutcome::Withdrawn, None, None);
            to.decision.clear(); // it was the user who decided
        }
        Step::FinalSent | Step::LetRest => to.need(None, None),
        Step::Planned { .. } => to.need(Some(Need::ChooseNext), None),
        Step::WroteToEditor => {
            to.wrote_editor_on = Some(since.map_or_else(|| today.to_string(), str::to_string));
        }
    }
    to.noted_at = now;
    to.look_on = noted.look_on.clone().or_else(|| match noted.step {
        // The answer takes a while, whatever the venue's dates.
        Step::WroteToEditor => Some(in_a_month(today)),
        Step::ReplySent | Step::RevisionSent | Step::FinalSent => to.usual_look(today),
        _ => None,
    });
    Ok(to)
}

#[cfg(test)]
mod tests {
    use super::*;
    use SubmissionStage as Stage;

    fn day(text: &str) -> NaiveDate {
        text.parse().unwrap()
    }

    fn sent() -> Place {
        Place {
            stage: Stage::Submitted,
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

    fn step(at: &Place, step: Step) -> Result<Place, &'static str> {
        let noted = Noted {
            step,
            since: None,
            look_on: None,
        };
        note(at, &noted, day("2026-12-28"), 9)
    }

    #[test]
    fn no_change_only_notes_the_time_and_the_next_look() {
        let at = Place {
            stage: Stage::InReview,
            wrote_editor_on: Some("2026-12-01".into()),
            ..sent()
        };
        let noted = Noted {
            step: Step::NoChange,
            since: None,
            look_on: Some("2027-01-11".into()),
        };
        let to = note(&at, &noted, day("2026-12-28"), 9).unwrap();
        let expected = Place {
            noted_at: 9,
            look_on: Some("2027-01-11".into()),
            ..at
        };
        assert_eq!(to, expected);
    }

    #[test]
    fn a_conference_from_reviews_to_the_final_version() {
        let out = step(
            &sent(),
            Step::ReviewsOut {
                reply: true,
                due_at: Some(500),
            },
        )
        .unwrap();
        assert_eq!(
            (out.stage, out.needs),
            (Stage::ReviewsOut, Some(Need::Reply))
        );
        assert_eq!((out.due_at, out.look_on.as_deref()), (Some(500), None));

        let shared = step(&out, Step::Coauthor { has_it: true }).unwrap();
        assert!(shared.with_coauthor);
        assert_eq!((shared.due_at, shared.noted_at), (Some(500), 9));

        let replied = step(&shared, Step::ReplySent).unwrap();
        assert_eq!((replied.stage, replied.needs), (Stage::ReplySent, None));
        assert_eq!((replied.due_at, replied.with_coauthor), (None, false));
        assert_eq!(replied.look_on.as_deref(), Some("2027-01-28"));

        let accepted = step(
            &replied,
            Step::Accepted {
                due_at: None,
                decision: String::new(),
            },
        )
        .unwrap();
        assert_eq!(accepted.outcome, Some(VenueOutcome::Accepted));
        assert_eq!(accepted.needs, Some(Need::SendFinal));
        let done = step(&accepted, Step::FinalSent).unwrap();
        assert_eq!((done.needs, &done.look_on), (None, &None));
        assert!(step(&done, Step::FinalSent).is_err());
    }

    #[test]
    fn noted_again_without_a_date_the_known_one_stays() {
        let with = |due_at| Step::ReviewsOut {
            reply: true,
            due_at,
        };
        let out = step(&sent(), with(Some(500))).unwrap();
        assert_eq!(step(&out, with(None)).unwrap().due_at, Some(500));
        assert_eq!(step(&out, with(Some(600))).unwrap().due_at, Some(600));
        // A reply's date is not the revision's.
        let asked = step(
            &out,
            Step::RevisionAsked {
                due_at: None,
                decision: String::new(),
            },
        )
        .unwrap();
        assert_eq!(asked.due_at, None);
    }

    #[test]
    fn a_revision_starts_its_own_round_and_clock() {
        let at = Place {
            reviews_in: Some(2),
            reviews_of: Some(3),
            ..sent()
        };
        let asked = step(
            &at,
            Step::RevisionAsked {
                due_at: Some(5),
                decision: String::new(),
            },
        )
        .unwrap();
        assert_eq!((asked.needs, asked.round), (Some(Need::Revise), 0));
        let noted = Noted {
            step: Step::RevisionSent,
            since: Some("2026-12-20".into()),
            look_on: None,
        };
        let once = note(&asked, &noted, day("2026-12-28"), 9).unwrap();
        assert_eq!((once.round, once.stage_since.as_str()), (1, "2026-12-20"));
        assert_eq!((once.reviews_in, once.reviews_of), (None, None));
        let twice = step(&once, Step::RevisionSent).unwrap();
        assert_eq!((twice.round, twice.stage_since.as_str()), (2, "2026-12-28"));
    }

    #[test]
    fn rejected_asks_where_next_until_it_may_rest() {
        let out = step(
            &sent(),
            Step::Rejected {
                decision: String::new(),
            },
        )
        .unwrap();
        assert_eq!(
            (out.needs, out.stage),
            (Some(Need::ChooseNext), Stage::Decided)
        );
        assert_eq!(step(&out, Step::LetRest).unwrap().needs, None);
        assert_eq!(step(&sent(), Step::Withdrawn).unwrap().needs, None);
        // A slip is put right by saying where it is.
        let back = step(&out, Step::InReview).unwrap();
        assert_eq!((back.outcome, back.needs), (None, None));
    }

    #[test]
    fn what_makes_no_sense_is_refused() {
        assert!(step(&sent(), Step::FinalSent).is_err());
        assert!(step(&sent(), Step::LetRest).is_err());
        assert!(step(&sent(), Step::Coauthor { has_it: true }).is_err());
        let rejected = step(
            &sent(),
            Step::Rejected {
                decision: String::new(),
            },
        )
        .unwrap();
        for late in [
            Step::ReplySent,
            Step::RevisionSent,
            Step::WroteToEditor,
            Step::Withdrawn,
        ] {
            assert!(step(&rejected, late).is_err());
        }
        // An editor may still ask for a new version.
        assert!(step(
            &rejected,
            Step::RevisionAsked {
                due_at: None,
                decision: String::new()
            }
        )
        .is_ok());
    }

    #[test]
    fn the_same_stage_again_keeps_its_day_unless_another_is_given() {
        let at = step(&sent(), Step::InReview).unwrap();
        let old = Place {
            stage_since: "2026-11-02".into(),
            ..at
        };
        assert_eq!(
            step(&old, Step::InReview).unwrap().stage_since,
            "2026-11-02"
        );
        let noted = Noted {
            step: Step::InReview,
            since: Some("2026-11-05".into()),
            look_on: None,
        };
        let to = note(&old, &noted, day("2026-12-28"), 9).unwrap();
        assert_eq!(to.stage_since, "2026-11-05");
    }

    #[test]
    fn own_steps_are_followed_by_a_look_and_read_ones_only_if_asked() {
        let look = |dates: &[&str]| {
            let at = Place {
                venue_dates: dates.iter().map(|d| d.to_string()).collect(),
                ..sent()
            };
            step(&at, Step::ReplySent).unwrap().look_on
        };
        assert_eq!(look(&[]).as_deref(), Some("2027-01-28"));
        assert_eq!(look(&["2026-12-20"]).as_deref(), Some("2027-01-28"));
        assert_eq!(look(&["2027-01-05"]), None); // the venue's day will do
        let wrote = step(&sent(), Step::WroteToEditor).unwrap();
        assert_eq!(wrote.wrote_editor_on.as_deref(), Some("2026-12-28"));
        assert_eq!(wrote.look_on.as_deref(), Some("2027-01-28"));
        let quiet = Step::ReviewsOut {
            reply: false,
            due_at: None,
        };
        for read in [Step::NoChange, Step::WithEditor, Step::InReview, quiet] {
            assert_eq!(step(&wrote, read).unwrap().look_on, None); // the old one goes
        }
        assert_eq!(step(&wrote, Step::InReview).unwrap().wrote_editor_on, None);
    }

    #[test]
    fn a_decision_keeps_the_venues_words() {
        let asked = |decision: &str| Step::RevisionAsked {
            due_at: None,
            decision: decision.into(),
        };
        let major = step(&sent(), asked(" Major revision ")).unwrap();
        assert_eq!(major.decision, "Major revision");
        let back = step(&major, Step::RevisionSent).unwrap();
        let back = step(&back, Step::InReview).unwrap();
        assert_eq!(back.decision, "Major revision");
        assert_eq!(
            step(&back, asked("Minor revision")).unwrap().decision,
            "Minor revision"
        );
        assert_eq!(step(&back, asked("")).unwrap().decision, ""); // another one
        assert_eq!(step(&back, rejected()).unwrap().decision, "");
        assert_eq!(step(&back, Step::Withdrawn).unwrap().decision, "");
    }

    fn rejected() -> Step {
        Step::Rejected {
            decision: String::new(),
        }
    }
}
