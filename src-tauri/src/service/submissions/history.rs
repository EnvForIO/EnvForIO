//! The history of a submission: a line for each step, with its day, what it
//! was about, and what the venue decided in its words.
//!
//! The steps follow each other as they were noted, and so do their days: one
//! cannot be moved past the one before it or after it. What only happens
//! beside them (a letter to the editor, a new date) has no such place.

use chrono::NaiveDate;
use rusqlite::{params, Connection};

use super::mutation::{check_time, past_day};
use super::noting::{check_words, written, DECISIONS};
use super::{again, own_dates, query};
use crate::db::together;
use crate::domain::day;
use crate::domain::submission::steps::Place;
use crate::entity::submission::{Need, SubmissionEvent, VenueKind};
use crate::errors::{AppError, AppResult};
use crate::service::settings;

pub(super) const SUBMITTED: &str = "Submitted";
pub(super) const DUE: &str = "DueAt";
const LAST_DELETED: &str = "submission_events_deleted"; // the highest number

/// Adds a line. It never gets the number of a deleted one: that may come back
/// with Undo, and the numbers say in which order things were noted.
pub(super) fn event(
    conn: &Connection,
    submission: i64,
    date: &str,
    what: &str,
    detail: &str,
) -> AppResult<i64> {
    let deleted = settings::get(conn, LAST_DELETED)?.and_then(|id| id.parse::<i64>().ok());
    conn.execute(
        "INSERT INTO submission_events (id, submission_id, date, what, detail)
         VALUES ((SELECT max(coalesce(max(id), 0), ?5) + 1 FROM submission_events), ?1, ?2, ?3, ?4)",
        params![submission, date, what, detail, deleted.unwrap_or(0)],
    )?;
    Ok(conn.last_insert_rowid())
}

/// The highest number so far. No later line gets it, also when that one goes.
pub(super) fn last_number(conn: &Connection) -> AppResult<i64> {
    let deleted = settings::get(conn, LAST_DELETED)?.and_then(|id| id.parse::<i64>().ok());
    let sql = "SELECT max(coalesce(max(id), 0), ?1) FROM submission_events";
    let last: i64 = conn.query_row(sql, [deleted.unwrap_or(0)], |r| r.get(0))?;
    settings::put(conn, LAST_DELETED, &last.to_string())?;
    Ok(last)
}

/// Takes a line away.
pub(super) fn remove(conn: &Connection, id: i64) -> AppResult<()> {
    let last = settings::get(conn, LAST_DELETED)?.and_then(|id| id.parse::<i64>().ok());
    if last.is_none_or(|last| last < id) {
        settings::put(conn, LAST_DELETED, &id.to_string())?;
    }
    conn.execute("DELETE FROM submission_events WHERE id = ?1", [id])?;
    Ok(())
}

/// The one written last, whatever its day.
pub(super) fn last_event(conn: &Connection, id: i64) -> AppResult<Option<SubmissionEvent>> {
    let all = query::events(conn, id)?;
    Ok(all.into_iter().max_by_key(|event| event.id))
}

/// The deadline changed. The step that asked for it always says the one that
/// holds; the change has a line of its own, one for several tries on a day.
pub(super) fn new_deadline(
    conn: &Connection,
    id: i64,
    at: &Place,
    due_at: Option<i64>,
    today: &str,
) -> AppResult<()> {
    let asking = match at.needs {
        Some(Need::Reply) => Some("ReviewsOut"),
        Some(Need::Revise) => Some("RevisionAsked"),
        Some(Need::SendFinal) => Some("Accepted"),
        Some(Need::ChooseNext) | None => None,
    };
    let sql = "SELECT max(id) FROM submission_events WHERE submission_id = ?1 AND what = ?2";
    let asking: Option<i64> = conn.query_row(sql, params![id, asking], |r| r.get(0))?;
    if let Some(asking) = asking {
        set_deadline(conn, asking, due_at)?;
    }
    let line = match last_event(conn, id)? {
        Some(last) if last.what == DUE && last.date == today => last.id,
        _ => {
            let line = event(conn, id, today, DUE, "")?;
            conn.execute(
                "UPDATE submission_events SET due_was = ?2 WHERE id = ?1",
                params![line, at.due_at],
            )?;
            line
        }
    };
    conn.execute(
        "UPDATE submission_events SET due_at = ?2, detail = ?3 WHERE id = ?1",
        params![line, due_at, written(due_at)],
    )?;
    Ok(())
}

/// The deadline that the step `asking` has now, said by the user.
pub(super) fn set_deadline(conn: &Connection, asking: i64, due_at: Option<i64>) -> AppResult<()> {
    conn.execute(
        "UPDATE submission_events SET due_at = ?2, detail = ?3, due_given = 1 WHERE id = ?1",
        params![asking, due_at, written(due_at)],
    )?;
    own_dates::corrected(conn, asking, due_at)
}

// ---------------------------------------------------------------------------
// The order of the steps

/// A step in a sentence: "the revision was marked as sent". None for what has
/// no place in the order.
fn told(what: &str, venue: VenueKind) -> Option<&'static str> {
    let is_journal = venue == VenueKind::Journal;
    Some(match what {
        SUBMITTED => "the paper was sent",
        "WithEditor" => "the paper was with the editor",
        "InReview" => "the paper was in review",
        "ReviewsOut" => "the reviews were out",
        "ReplySent" if is_journal => "the reply was marked as sent",
        "ReplySent" => "the rebuttal was marked as sent",
        "RevisionAsked" => "a revision was asked for",
        "RevisionSent" if is_journal => "the response letter was marked as sent",
        "RevisionSent" => "the revision was marked as sent",
        "Accepted" => "the paper was accepted",
        "FinalSent" if is_journal => "the final files were marked as sent",
        "FinalSent" => "the camera-ready was marked as sent",
        "Rejected" => "the paper was rejected",
        "Withdrawn" => "the paper was withdrawn",
        "LetRest" => "the paper was put to rest",
        "Planned" => "the paper was planned for another venue",
        _ => return None,
    })
}

/// Does it have a place in the order of the steps?
pub(super) fn has_place(what: &str) -> bool {
    told(what, VenueKind::Journal).is_some()
}

/// May the step `what` have this day? `id`: its line, None for one that is
/// about to be noted. Refused is a day before the step before it or after the
/// next one; the sentence names that one, which may be the wrong one.
pub(super) fn check_order(
    conn: &Connection,
    submission: i64,
    what: &str,
    id: Option<i64>,
    date: &str,
) -> AppResult<()> {
    let venue = query::get(conn, submission)?.kind;
    let mut steps = query::events(conn, submission)?;
    steps.sort_by_key(|step| step.id);
    // What has no place in the order still comes after the paper was sent.
    let is_in_order = has_place(what);
    steps.retain(|step| match is_in_order {
        true => has_place(&step.what),
        false => step.what == SUBMITTED,
    });
    let is_it = |step: &SubmissionEvent| match id {
        Some(id) => step.id == id,
        None => what == SUBMITTED && step.what == SUBMITTED,
    };
    let at = steps.iter().position(is_it);
    let before = match at {
        Some(at) => at.checked_sub(1).and_then(|i| steps.get(i)),
        None => steps.last(),
    };
    let after = at.and_then(|at| steps.get(at + 1));
    let wrong = before
        .filter(|step| date < step.date.as_str())
        .or(after.filter(|step| date > step.date.as_str()));
    let Some(step) = wrong else {
        return Ok(());
    };
    let known = told(&step.what, venue).unwrap_or("something was noted");
    let on: NaiveDate = step.date.parse().unwrap_or_default();
    let on = day::month_day(on, day::today().parse().unwrap_or(on));
    Err(AppError::invalid(format!(
        "{known} on {on}. Correct that day first"
    )))
}

// ---------------------------------------------------------------------------
// Editing

/// The day it was sent, also in its history; it waits since then if nothing
/// has happened yet.
pub(super) fn sent_on(conn: &Connection, id: i64, day: &str) -> AppResult<()> {
    check_order(conn, id, SUBMITTED, None, day)?;
    own_dates::keep_unsaid(conn, id)?;
    conn.execute(
        "UPDATE submissions SET submitted_on = ?2,
             stage_since = iif(stage = 'Submitted' OR stage_since < ?2, ?2, stage_since)
         WHERE id = ?1",
        params![id, day],
    )?;
    conn.execute(
        "UPDATE submission_events SET date = ?2 WHERE submission_id = ?1 AND what = 'Submitted'",
        params![id, day],
    )?;
    Ok(())
}

/// The step that the submission's decision is of; none once it is withdrawn.
pub(super) fn last_decision(conn: &Connection, id: i64) -> AppResult<Option<SubmissionEvent>> {
    let is_one = |e: &SubmissionEvent| DECISIONS.contains(&e.what.as_str());
    let all = query::events(conn, id)?.into_iter();
    let last = all
        .filter(|event| is_one(event) || event.what == "Withdrawn")
        .max_by_key(|event| event.id);
    Ok(last.filter(is_one))
}

pub(super) fn set_event(conn: &Connection, id: i64, date: &str, decision: &str) -> AppResult<()> {
    conn.execute(
        "UPDATE submission_events SET date = ?2, decision = ?3 WHERE id = ?1",
        params![id, date, decision],
    )?;
    Ok(())
}

/// The submission a line of the history is of.
pub fn submission_of_event(conn: &Connection, id: i64) -> AppResult<i64> {
    let sql = "SELECT submission_id FROM submission_events WHERE id = ?1";
    conn.query_row(sql, [id], |r| r.get(0))
        .map_err(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => AppError::not_found("step", id),
            other => other.into(),
        })
}

/// Another day for a step noted before, other words for its decision, and
/// another deadline for what it asked (None: no date, or it asked nothing).
/// What the submission has of it follows (`again`): since when it is where it
/// is, the day the editor was written to, the last decision.
pub fn change_event(
    conn: &Connection,
    id: i64,
    date: &str,
    decision: &str,
    due_at: Option<i64>,
    today: NaiveDate,
) -> AppResult<()> {
    let of = submission_of_event(conn, id)?;
    let date = past_day(date, today)?;
    let decision = decision.trim();
    check_words(decision)?;
    let mut all = query::events(conn, of)?;
    all.sort_by_key(|event| event.id);
    let Some(old) = all.iter().find(|event| event.id == id) else {
        return Err(AppError::not_found("step", id));
    };
    let is_decision = DECISIONS.contains(&old.what.as_str());
    if !is_decision && !decision.is_empty() {
        return Err(AppError::invalid("the venue decided nothing in this step"));
    }
    check_time(due_at)?;
    if due_at.is_some() && !again::asks_for_something(conn, id)? {
        return Err(AppError::invalid(
            "the venue asked for nothing in this step",
        ));
    }
    if old.what == SUBMITTED {
        return together(conn, || sent_on(conn, of, &date));
    }
    if date != old.date {
        check_order(conn, of, &old.what, Some(id), &date)?;
    }
    if date < query::get(conn, of)?.submitted_on {
        return Err(AppError::invalid("the paper was not sent by then"));
    }
    together(conn, || {
        own_dates::keep_unsaid(conn, of)?;
        let before = again::replayed(conn, of)?;
        set_event(conn, id, &date, decision)?;
        // The history shows it to the minute.
        let is_step_asking = again::asks_for_something(conn, id)?;
        if is_step_asking && written(due_at) != old.detail {
            set_deadline(conn, id, due_at)?;
        }
        let after = again::replayed(conn, of)?;
        again::apply(conn, of, &before, &after, today)
    })
}
