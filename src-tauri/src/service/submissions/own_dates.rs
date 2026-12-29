//! Dates the user adds to a submission: when a reply, a revision or a final
//! version will be due, known before the venue asks for it, and any of their
//! own ("Copyright form").
//!
//! Notable rules:
//! - at most one open date of each kind but Other, and none of what is asked
//!   for now: then the submission's `due_at` is the date. The step that asks
//!   for it takes the open one over (`take_over`); the row stays, unseen, and
//!   is open again when that step is deleted
//! - what is sent without being asked for is done
//! - a decision ends what was planned before it (`is_over`). The rows stay as
//!   they are: they count again when it is deleted, or the paper goes on
//! - with an hour, `day` is the day of that moment here

use chrono::{Local, NaiveDate, NaiveTime, TimeZone};
use rusqlite::{params, Connection, Row};

use super::mutation::{check_time, past_day};
use super::{day, finish_on, local, query};
use crate::domain::submission::replay::{self, Fate, Held};
use crate::domain::submission::steps::Place;
use crate::entity::submission::{
    Need, Step, SubmissionDate, SubmissionDateInput, SubmissionDateKind as Kind, VenueOutcome,
};
use crate::errors::{AppError, AppResult};

const COLUMNS: &str = "id, submission_id, kind, name, day, due_at, done_on,
    (SELECT e.id FROM submission_events e WHERE e.id = done_by
        AND e.what IN ('ReplySent', 'RevisionSent', 'FinalSent'))";
const LONGEST: usize = 200; // characters of a name

fn read(r: &Row) -> rusqlite::Result<SubmissionDate> {
    let day: String = r.get(4)?;
    let due_at = r.get(5)?;
    Ok(SubmissionDate {
        id: r.get(0)?,
        submission_id: r.get(1)?,
        kind: r.get(2)?,
        name: r.get(3)?,
        finish_on: finish_on(due_at).unwrap_or_else(|| day.clone()),
        day,
        due_at,
        done_on: r.get(6)?,
        sent_by: r.get(7)?,
    })
}

/// By day. `only`: of this submission, else of all.
pub fn list(conn: &Connection, only: Option<i64>) -> AppResult<Vec<SubmissionDate>> {
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT {COLUMNS} FROM submission_dates
          WHERE taken_by IS NULL AND (?1 IS NULL OR submission_id = ?1) ORDER BY day, due_at, id"
    ))?;
    let rows = stmt.query_map([only], read)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn get(conn: &Connection, id: i64) -> AppResult<SubmissionDate> {
    let sql = format!("SELECT {COLUMNS} FROM submission_dates WHERE id = ?1");
    conn.query_row(&sql, [id], read).map_err(|e| match e {
        rusqlite::Error::QueryReturnedNoRows => AppError::not_found("date", id),
        other => other.into(),
    })
}

fn kind_of(need: Need) -> Option<Kind> {
    match need {
        Need::Reply => Some(Kind::Reply),
        Need::Revise => Some(Kind::Revise),
        Need::SendFinal => Some(Kind::SendFinal),
        Need::ChooseNext => None,
    }
}

/// Has the decision ended this date? Then nothing is said of it.
pub fn is_over(kind: Kind, outcome: Option<VenueOutcome>) -> bool {
    match (kind, outcome) {
        (Kind::Other, _) | (_, None) | (Kind::SendFinal, Some(VenueOutcome::Accepted)) => false,
        (_, Some(_)) => true,
    }
}

fn open(conn: &Connection, submission: i64, kind: Kind) -> AppResult<Option<SubmissionDate>> {
    let mut all = list(conn, Some(submission))?.into_iter();
    Ok(all.find(|date| date.kind == kind && date.done_on.is_none()))
}

/// The input with its texts trimmed and its days written as they are stored.
fn checked(
    conn: &Connection,
    submission: i64,
    id: Option<i64>,
    date: &SubmissionDateInput,
    today: NaiveDate,
) -> AppResult<SubmissionDateInput> {
    let name = date.name.trim();
    if name.is_empty() && date.kind == Kind::Other {
        return Err(AppError::invalid("the date needs a name"));
    }
    if name.chars().count() > LONGEST {
        return Err(AppError::invalid("the name is too long"));
    }
    check_time(date.due_at)?;
    let day = match date.due_at.and_then(local) {
        Some(at) => at.date(),
        None => day(&date.day)?,
    };
    let done_on = date.done_on.as_deref().map(|on| past_day(on, today));
    let done_on = done_on.transpose()?;
    if date.kind != Kind::Other && done_on.is_none() {
        let needs = query::place(conn, submission)?.needs;
        if needs.and_then(kind_of) == Some(date.kind) {
            return Err(AppError::invalid(
                "the venue asks for it now: set the day it is due there",
            ));
        }
        if open(conn, submission, date.kind)?.is_some_and(|other| Some(other.id) != id) {
            return Err(AppError::invalid(
                "there is such a date already: change that one",
            ));
        }
    }
    Ok(SubmissionDateInput {
        kind: date.kind,
        name: name.to_string(),
        day: day.to_string(),
        due_at: date.due_at,
        done_on,
    })
}

pub fn add(
    conn: &Connection,
    submission: i64,
    date: &SubmissionDateInput,
    today: NaiveDate,
) -> AppResult<i64> {
    query::place(conn, submission)?; // or an error: it is gone
    let date = checked(conn, submission, None, date, today)?;
    conn.execute(
        "INSERT INTO submission_dates (submission_id, kind, name, day, due_at, done_on)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            submission,
            date.kind,
            date.name,
            date.day,
            date.due_at,
            date.done_on
        ],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn change(
    conn: &Connection,
    id: i64,
    date: &SubmissionDateInput,
    today: NaiveDate,
) -> AppResult<()> {
    let old = get(conn, id)?;
    let is_ticked = old.done_on.is_none() && date.done_on.is_some();
    if is_ticked && (old.kind != Kind::Other || date.kind != Kind::Other) {
        return Err(AppError::invalid(
            "this one is done once you note that it is sent",
        ));
    }
    let date = checked(conn, old.submission_id, Some(id), date, today)?;
    // Ticked or opened by hand: no step has done it.
    conn.execute(
        "UPDATE submission_dates SET kind = ?2, name = ?3, day = ?4, due_at = ?5,
             done_by = iif(done_on IS ?6, done_by, NULL), done_on = ?6
          WHERE id = ?1",
        params![
            id,
            date.kind,
            date.name,
            date.day,
            date.due_at,
            date.done_on
        ],
    )?;
    Ok(())
}

pub fn delete(conn: &Connection, id: i64) -> AppResult<()> {
    if conn.execute("DELETE FROM submission_dates WHERE id = ?1", [id])? == 0 {
        return Err(AppError::not_found("date", id));
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// When a step is taken

/// The end of a day here, for a date without an hour.
fn end_of(day: &str) -> Option<i64> {
    let day: NaiveDate = day.parse().ok()?;
    let end = day.and_time(NaiveTime::from_hms_opt(23, 59, 0)?);
    let end = Local.from_local_datetime(&end).latest()?;
    Some(end.timestamp_millis())
}

/// The submission went to `to`: what is asked for now was perhaps known
/// before. That date becomes `due_at`, unless the step gave one. Gives the
/// date's id; it stays, for the step may be deleted: see `belongs_to`.
pub(super) fn take_over(
    conn: &Connection,
    submission: i64,
    step: &Step,
    to: &mut Place,
) -> AppResult<Option<i64>> {
    let Some(kind) = replay::asks(step) else {
        return Ok(None);
    };
    let known = open(conn, submission, kind)?;
    if let Some(known) = &known {
        to.due_at = to.due_at.or(known.due_at).or_else(|| end_of(&known.day));
    }
    Ok(known.map(|known| known.id))
}

/// The step `event`, on `day`, was noted: it took over the date `taken`, and
/// ends the open ones that it leaves nothing of.
pub(super) fn belongs_to(
    conn: &Connection,
    submission: i64,
    event: i64,
    step: &Step,
    day: &str,
    taken: Option<i64>,
) -> AppResult<()> {
    for date in list(conn, Some(submission))? {
        if Some(date.id) == taken {
            set_fate(conn, date.id, &Fate::Taken { by: event })?;
        } else if replay::sends(step, date.kind) && date.done_on.is_none() {
            let on = day.to_string();
            set_fate(conn, date.id, &Fate::Done { by: event, on })?;
        }
    }
    Ok(())
}

pub(super) fn set_fate(conn: &Connection, id: i64, fate: &Fate) -> AppResult<()> {
    let (taken_by, done_by, on) = match fate {
        Fate::Open => (None, None, None),
        Fate::Taken { by } => (Some(by), None, None),
        Fate::Done { by, on } => (None, Some(by), Some(on)),
    };
    conn.execute(
        "UPDATE submission_dates SET taken_by = ?2, done_by = ?3, done_on = ?4 WHERE id = ?1",
        params![id, taken_by, done_by, on],
    )?;
    Ok(())
}

/// Those that steps took over or ended.
pub(super) fn held(conn: &Connection, submission: i64) -> AppResult<Vec<Held>> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, kind, day, due_at, coalesce(taken_by, done_by) FROM submission_dates
          WHERE submission_id = ?1 AND coalesce(taken_by, done_by) IS NOT NULL",
    )?;
    let rows = stmt.query_map([submission], |r| {
        let day: String = r.get(2)?;
        let due_at: Option<i64> = r.get(3)?;
        Ok(Held {
            id: r.get(0)?,
            kind: r.get(1)?,
            due_at: due_at.or_else(|| end_of(&day)),
            day,
            by: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// The deadline of the step `event` is another one now: the date it took over
/// is that too, should it be open again.
pub(super) fn corrected(conn: &Connection, event: i64, due_at: Option<i64>) -> AppResult<()> {
    if let Some(at) = due_at.and_then(local) {
        conn.execute(
            "UPDATE submission_dates SET day = ?2, due_at = ?3 WHERE taken_by = ?1",
            params![event, at.date().to_string(), due_at],
        )?;
    }
    Ok(())
}

/// A step that held the date `id` is deleted, and no other has it. A day
/// still to come is open again, unless there is another such date by now; one
/// gone by is over.
pub(super) fn reopen(
    conn: &Connection,
    id: i64,
    needs: Option<Need>,
    today: &str,
) -> AppResult<()> {
    set_fate(conn, id, &Fate::Open)?;
    let date = get(conn, id)?;
    let all = list(conn, Some(date.submission_id))?;
    let is_other = |d: &SubmissionDate| {
        d.id != id && d.kind == date.kind && d.kind != Kind::Other && d.done_on.is_none()
    };
    if all.iter().any(is_other) || needs.and_then(kind_of) == Some(date.kind) {
        return delete(conn, id);
    }
    if date.day.as_str() < today {
        conn.execute(
            "UPDATE submission_dates SET done_on = day WHERE id = ?1",
            [id],
        )?;
    }
    Ok(())
}
