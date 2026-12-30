//! Taking a step: what the user says the site says now, or what they did.
//! What it does is in `domain::submission::steps`; here it is checked, saved
//! with its line of the history, and the reply's task follows.

use chrono::NaiveDate;
use rusqlite::{params, Connection};

use super::history::{check_order, event};
use super::mutation::{check_time, past_day};
use super::{days, local, own_dates, plan, projects, query, tasks};
use crate::db::together;
use crate::domain::submission::replay;
use crate::domain::submission::steps::{self, Place};
use crate::entity::submission::{Noted, Step, SubmissionDateInput, SubmissionStage};
use crate::errors::{AppError, AppResult};

fn name(step: &Step) -> &'static str {
    match step {
        Step::NoChange => "NoChange",
        Step::WithEditor => "WithEditor",
        Step::InReview => "InReview",
        Step::ReviewsOut { .. } => "ReviewsOut",
        Step::ReplySent => "ReplySent",
        Step::RevisionAsked { .. } => "RevisionAsked",
        Step::RevisionSent => "RevisionSent",
        Step::Accepted { .. } => "Accepted",
        Step::FinalSent => "FinalSent",
        Step::Rejected { .. } => "Rejected",
        Step::Withdrawn => "Withdrawn",
        Step::LetRest => "LetRest",
        Step::Planned { .. } => "Planned",
        Step::WroteToEditor => "WroteToEditor",
        Step::Coauthor { .. } => "Coauthor",
    }
}

/// The steps in which a venue decides.
pub(super) const DECISIONS: [&str; 3] = ["RevisionAsked", "Accepted", "Rejected"];

/// A few words, not the letter.
pub(super) fn check_words(words: &str) -> AppResult<()> {
    match words.chars().count() <= 200 {
        true => Ok(()),
        false => Err(AppError::invalid(
            "only a few words: the letter goes under Reviews",
        )),
    }
}

/// A moment as the history keeps it: "2027-01-05 04:00", local.
pub(super) fn written(due_at: Option<i64>) -> String {
    let time = due_at.and_then(local);
    time.map_or(String::new(), |t| t.format("%Y-%m-%d %H:%M").to_string())
}

pub(super) fn detail(step: &Step, to: &Place) -> String {
    match step {
        Step::ReviewsOut { .. } | Step::RevisionAsked { .. } | Step::Accepted { .. } => {
            written(to.due_at)
        }
        Step::RevisionSent => format!("R{}", to.round),
        Step::Coauthor { has_it } => if *has_it { "yes" } else { "no" }.into(),
        _ => String::new(),
    }
}

/// Sends what a date of the user's own was for, all as one change: the date is
/// saved first, as a new one or the one with `id`, and the step ends it. That
/// way until when it was due is known. Refused, nothing is kept.
pub fn send_date(
    conn: &Connection,
    submission: i64,
    id: Option<i64>,
    date: &SubmissionDateInput,
    noted: &Noted,
    today: NaiveDate,
    now: i64,
) -> AppResult<()> {
    if date.done_on.is_some() {
        return Err(AppError::invalid("the step says when it was sent"));
    }
    together(conn, || {
        match id {
            Some(id) => own_dates::change(conn, id, date, today)?,
            None => own_dates::add(conn, submission, date, today).map(|_| ())?,
        }
        note(conn, submission, noted, today, now)
    })
}

pub fn note(
    conn: &Connection,
    id: i64,
    noted: &Noted,
    today: NaiveDate,
    now: i64,
) -> AppResult<()> {
    let at = query::place(conn, id)?;
    let since = noted.since.as_deref().map(|since| past_day(since, today));
    let since = since.transpose()?;
    if let Some(since) = &since {
        check_order(conn, id, name(&noted.step), None, since)?;
    }
    let look_on = days(noted.look_on.as_deref())?;
    if look_on
        .as_ref()
        .is_some_and(|day| *day <= today.to_string())
    {
        return Err(AppError::invalid(
            "the day to look again has to be a later one",
        ));
    }
    if let Step::ReviewsOut { due_at, .. }
    | Step::RevisionAsked { due_at, .. }
    | Step::Accepted { due_at, .. } = &noted.step
    {
        check_time(*due_at)?;
    }
    let noted = Noted {
        step: noted.step.clone(),
        since,
        look_on,
    };
    let mut to = steps::note(&at, &noted, today, now).map_err(AppError::invalid)?;
    check_words(&to.decision)?;
    together(conn, || {
        own_dates::keep_unsaid(conn, id)?;
        let today = today.to_string();
        let date = noted.since.as_deref().unwrap_or(&today);
        let taken = own_dates::take_over(conn, id, &noted.step, &mut to)?;
        save(conn, id, &to)?;
        let detail = match noted.step {
            Step::Planned { project_id } => projects::venue_by_id(conn, project_id)?,
            _ => detail(&noted.step, &to),
        };
        let line = event(conn, id, date, name(&noted.step), &detail)?;
        keep(conn, line, &noted, &at, &to)?;
        if let Step::Planned { project_id } = noted.step {
            let sql = "SELECT idea_id FROM submissions WHERE id = ?1";
            if let Some(idea) = conn.query_row(sql, [id], |r| r.get(0))? {
                plan::hold(conn, line, idea, project_id)?;
            }
        }
        own_dates::belongs_to(conn, id, line, &noted.step, date, taken)?;
        tasks::follow(conn, id, &at, &to)?;
        let is_sent = matches!(noted.step, Step::ReplySent | Step::RevisionSent);
        let ended = if is_sent {
            tasks::finish(conn, id)?
        } else if is_over(&at, &noted.step) {
            tasks::close(conn, id)?
        } else {
            tasks::Ended::default()
        };
        tasks::remember_ended(conn, line, &ended)
    })
}

/// Writes into its line all that the step did, for when another is deleted.
fn keep(conn: &Connection, line: i64, noted: &Noted, at: &Place, to: &Place) -> AppResult<()> {
    let (reply, given) = match &noted.step {
        Step::ReviewsOut { reply, due_at } => (Some(*reply), *due_at),
        Step::RevisionAsked { due_at, .. } | Step::Accepted { due_at, .. } => (None, *due_at),
        _ => (None, None),
    };
    let asks = replay::asks(&noted.step).is_some();
    let is_decision = DECISIONS.contains(&name(&noted.step));
    let look_on = match noted.step {
        Step::Coauthor { .. } => &noted.look_on, // else it leaves that as it is
        _ => &to.look_on,
    };
    let is_sent = noted.step == Step::RevisionSent;
    conn.execute(
        "UPDATE submission_events SET decision = ?2, reply = ?3, due_at = ?4, due_given = ?5,
             dated = ?6, noted_at = ?7, look_on = ?8, reviews_in = ?9, reviews_of = ?10,
             project_id = ?11
          WHERE id = ?1",
        params![
            line,
            if is_decision {
                to.decision.as_str()
            } else {
                ""
            },
            reply,
            to.due_at.filter(|_| asks),
            given.is_some(),
            noted.since.is_some(),
            to.noted_at,
            look_on,
            at.reviews_in.filter(|_| is_sent),
            at.reviews_of.filter(|_| is_sent),
            match noted.step {
                Step::Planned { project_id } => Some(project_id),
                _ => None,
            },
        ],
    )?;
    Ok(())
}

/// Does this step leave nothing to send to the venue? One of the venue's own
/// does so only once a reply was asked for: reviews may be pasted, and tasks
/// made, before the user notes where the paper is.
fn is_over(at: &Place, step: &Step) -> bool {
    match step {
        Step::Accepted { .. }
        | Step::Rejected { .. }
        | Step::Withdrawn
        | Step::FinalSent
        | Step::LetRest
        | Step::Planned { .. } => true,
        Step::WithEditor | Step::InReview | Step::ReviewsOut { reply: false, .. } => {
            let was_sent = matches!(
                at.stage,
                SubmissionStage::ReplySent | SubmissionStage::RevisionSent
            );
            was_sent || tasks::is_asked(at)
        }
        _ => false,
    }
}

pub(super) fn save(conn: &Connection, id: i64, to: &Place) -> AppResult<()> {
    conn.execute(
        "UPDATE submissions SET stage = ?2, stage_since = ?3, round = ?4, outcome = ?5,
             needs = ?6, due_at = ?7, with_coauthor = ?8, noted_at = ?9, look_on = ?10,
             wrote_editor_on = ?11, reviews_in = ?12, reviews_of = ?13,
             decision = ?14
         WHERE id = ?1",
        params![
            id,
            to.stage,
            to.stage_since,
            to.round,
            to.outcome,
            to.needs,
            to.due_at,
            to.with_coauthor,
            to.noted_at,
            to.look_on,
            to.wrote_editor_on,
            to.reviews_in,
            to.reviews_of,
            to.decision,
        ],
    )?;
    Ok(())
}
