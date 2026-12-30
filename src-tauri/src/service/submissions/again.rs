//! A step is deleted: the submission is worked out again from those left
//! (`domain::submission::replay`), before and after, and gets what differs.
//! What the user corrected by hand, and no step says, stays.
//!
//! Nothing the user wrote goes: reviews, points and replies stay, a deadline
//! that was theirs is open again, and a task that the step had ended goes on.
//! Deleting is always possible, whatever order the days are in.

use chrono::NaiveDate;
use rusqlite::{params, Connection};

use super::history::{remove, set_deadline, submission_of_event, DUE, SUBMITTED};
use super::noting::{save, written};
use super::{own_dates, plan, query, tasks};
use crate::db::together;
use crate::domain::submission::replay::{asks, replay, Fate, Held, Line, Replayed};
use crate::domain::submission::steps::Place;
use crate::entity::submission::{Step, SubmissionStage};
use crate::errors::{AppError, AppResult};

/// A line of the history with all that is kept of it.
struct Row {
    line: Option<Line>, // None: no step, as "DueAt"
    id: i64,
    what: String,
    date: String,
    detail: String,
    noted_at: i64,
    look_on: Option<String>,
    due_at: Option<i64>,
    due_was: Option<i64>,
    counts: (Option<u32>, Option<u32>),
}

fn step(
    what: &str,
    detail: &str,
    reply: Option<bool>,
    decision: String,
    project: Option<i64>,
) -> Option<Step> {
    Some(match what {
        "NoChange" => Step::NoChange,
        "WithEditor" => Step::WithEditor,
        "InReview" => Step::InReview,
        "ReviewsOut" => Step::ReviewsOut {
            reply: reply.unwrap_or(false),
            due_at: None,
        },
        "ReplySent" => Step::ReplySent,
        "RevisionAsked" => Step::RevisionAsked {
            due_at: None,
            decision,
        },
        "RevisionSent" => Step::RevisionSent,
        "Accepted" => Step::Accepted {
            due_at: None,
            decision,
        },
        "FinalSent" => Step::FinalSent,
        "Rejected" => Step::Rejected { decision },
        "Withdrawn" => Step::Withdrawn,
        "LetRest" => Step::LetRest,
        "Planned" => Step::Planned {
            project_id: project.unwrap_or(0), // it is gone
        },
        "WroteToEditor" => Step::WroteToEditor,
        "Coauthor" => Step::Coauthor {
            has_it: detail == "yes",
        },
        _ => return None,
    })
}

/// In the order they were noted.
fn rows(conn: &Connection, submission: i64) -> AppResult<Vec<Row>> {
    let mut stmt = conn
        .prepare_cached("SELECT * FROM submission_events WHERE submission_id = ?1 ORDER BY id")?;
    let rows = stmt.query_map([submission], |r| {
        let what: String = r.get("what")?;
        let detail: String = r.get("detail")?;
        let date: String = r.get("date")?;
        let noted_at = r.get::<_, Option<i64>>("noted_at")?.unwrap_or_default();
        let look_on: Option<String> = r.get("look_on")?;
        let due_at = r.get("due_at")?;
        let project = r.get("project_id")?;
        let step = step(&what, &detail, r.get("reply")?, r.get("decision")?, project);
        let line = match step {
            Some(step) => Some(Line {
                id: r.get("id")?,
                step,
                date: date.clone(),
                is_dated: r.get("dated")?,
                noted_at,
                look_on: look_on.clone(),
                due_at,
                is_due_given: r.get("due_given")?,
            }),
            None => None,
        };
        Ok(Row {
            line,
            id: r.get("id")?,
            what,
            date,
            detail,
            noted_at,
            look_on,
            due_at,
            due_was: r.get("due_was")?,
            counts: (r.get("reviews_in")?, r.get("reviews_of")?),
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Did the venue ask for something in this step, a reply or a revision?
pub(super) fn asks_for_something(conn: &Connection, id: i64) -> AppResult<bool> {
    let all = rows(conn, submission_of_event(conn, id)?)?;
    let line = all
        .into_iter()
        .find(|row| row.id == id)
        .and_then(|row| row.line);
    Ok(line.is_some_and(|line| asks(&line.step).is_some()))
}

/// The submission by its history, and the rounds that began.
pub(super) struct Again {
    now: Replayed,
    rounds: Vec<Round>,
}

/// A revision that was sent.
#[derive(Clone, Copy, PartialEq)]
struct Round {
    id: i64, // of its line
    at: i64, // Unix ms
    /// "2 of 3 reviews in", cleared for this round.
    cleared: (Option<u32>, Option<u32>),
}

fn again(rows: &[Row], held: &[Held]) -> Again {
    let first = rows.iter().find(|row| row.what == SUBMITTED);
    let start = Place {
        stage: SubmissionStage::Submitted,
        stage_since: first.map_or(String::new(), |row| row.date.clone()),
        round: 0,
        outcome: None,
        decision: String::new(),
        needs: None,
        due_at: None,
        with_coauthor: false,
        noted_at: first.map_or(0, |row| row.noted_at),
        look_on: first.and_then(|row| row.look_on.clone()),
        wrote_editor_on: None,
        reviews_in: None,
        reviews_of: None,
        venue_dates: Vec::new(),
    };
    let lines: Vec<Line> = rows.iter().filter_map(|row| row.line.clone()).collect();
    let now = replay(start, first.map_or(0, |row| row.id), &lines, held);
    let began = rows
        .iter()
        .filter(|row| row.what == "RevisionSent" && now.taken.contains(&row.id));
    let rounds = began.map(|row| Round {
        id: row.id,
        at: row.noted_at,
        cleared: row.counts,
    });
    let rounds = rounds.collect();
    Again { now, rounds }
}

pub(super) fn replayed(conn: &Connection, submission: i64) -> AppResult<Again> {
    Ok(again(
        &rows(conn, submission)?,
        &own_dates::held(conn, submission)?,
    ))
}

/// Gives the submission what differs between `before` and `after`.
pub(super) fn apply(
    conn: &Connection,
    submission: i64,
    before: &Again,
    after: &Again,
    today: NaiveDate,
) -> AppResult<()> {
    let at = query::place(conn, submission)?;
    let mut to = at.clone();
    let (old, new) = (&before.now.place, &after.now.place);
    macro_rules! follow {
        ($($field:ident),+) => {
            $(if old.$field != new.$field {
                to.$field.clone_from(&new.$field);
            })+
        };
    }
    follow!(
        stage,
        stage_since,
        outcome,
        decision,
        needs,
        due_at,
        with_coauthor,
        wrote_editor_on
    );
    // A round corrected by hand is off by as much as before.
    to.round = (at.round + new.round).saturating_sub(old.round);
    if before.now.looked != after.now.looked {
        to.noted_at = new.noted_at;
        to.look_on.clone_from(&new.look_on);
        // The venue's own day comes first, as when it was written.
        let day = today.to_string();
        let ahead = at.venue_dates.iter().filter(|venue| **venue >= day).min();
        if ahead
            .zip(to.look_on.as_ref())
            .is_some_and(|(venue, look)| venue <= look)
        {
            to.look_on = None;
        }
    }
    count_again(conn, &mut to, before, after)?;
    save(conn, submission, &to)?;
    renumber(conn, submission, before, after)?;
    for (step, due_at) in &after.now.due {
        if before.now.due.get(step) != Some(due_at) {
            conn.execute(
                "UPDATE submission_events SET due_at = ?2, detail = ?3 WHERE id = ?1",
                params![step, due_at, written(*due_at)],
            )?;
        }
    }
    for (date, fate) in &after.now.fates {
        if before.now.fates.get(date) == Some(fate) {
            continue;
        }
        match fate {
            Fate::Open => own_dates::reopen(conn, *date, to.needs, &today.to_string())?,
            fate => own_dates::set_fate(conn, *date, fate)?,
        }
    }
    tasks::follow(conn, submission, &at, &to)
}

/// The next round clears "2 of 3 reviews in". Where it did not begin after
/// all, the counts are back, or were cleared by the round after it.
fn count_again(conn: &Connection, to: &mut Place, before: &Again, after: &Again) -> AppResult<()> {
    const NONE: (Option<u32>, Option<u32>) = (None, None);
    let mut later = after.rounds.clone();
    let is_in = |rounds: &[Round], id: i64| rounds.iter().any(|round| round.id == id);
    for round in before.rounds.iter().rev().filter(|r| r.cleared != NONE) {
        if is_in(&after.rounds, round.id) {
            continue;
        }
        match later.iter_mut().find(|later| later.id > round.id) {
            Some(next) if next.cleared == NONE => {
                next.cleared = round.cleared;
                conn.execute(
                    "UPDATE submission_events SET reviews_in = ?2, reviews_of = ?3 WHERE id = ?1",
                    params![next.id, round.cleared.0, round.cleared.1],
                )?;
            }
            None if (to.reviews_in, to.reviews_of) == NONE => {
                (to.reviews_in, to.reviews_of) = round.cleared;
            }
            _ => {} // counted anew since
        }
    }
    let last = after.rounds.last().filter(|r| !is_in(&before.rounds, r.id));
    if last.is_some_and(|round| round.cleared == (to.reviews_in, to.reviews_of)) {
        (to.reviews_in, to.reviews_of) = NONE;
    }
    Ok(())
}

/// Rounds that no longer began, or began after all: the reviews given in them
/// and the numbers of the later ones move.
fn renumber(conn: &Connection, submission: i64, before: &Again, after: &Again) -> AppResult<()> {
    if before.rounds == after.rounds {
        return Ok(());
    }
    let moved = |round: i64, count: &dyn Fn(&Again) -> usize| {
        let by = |again| i64::try_from(count(again)).unwrap_or(0);
        (round + by(after) - by(before)).max(0)
    };
    let mut stmt = conn
        .prepare("SELECT id, round, sort_order FROM submission_reviews WHERE submission_id = ?1")?;
    let reviews = stmt.query_map([submission], |r| {
        Ok((r.get(0)?, r.get(1)?, r.get::<_, f64>(2)? as i64))
    })?;
    let reviews = reviews.collect::<Result<Vec<(i64, i64, i64)>, _>>()?;
    for (id, round, added_at) in reviews {
        let count = |again: &Again| {
            again
                .rounds
                .iter()
                .filter(|round| round.at <= added_at)
                .count()
        };
        let new = moved(round, &count);
        if new != round {
            conn.execute(
                "UPDATE submission_reviews SET round = ?2 WHERE id = ?1",
                params![id, new],
            )?;
        }
    }
    for row in rows(conn, submission)? {
        let number = row
            .detail
            .strip_prefix('R')
            .and_then(|n| n.parse::<i64>().ok());
        let Some(number) = number.filter(|_| row.what == "RevisionSent") else {
            continue;
        };
        let count = |again: &Again| {
            again
                .rounds
                .iter()
                .filter(|round| round.id <= row.id)
                .count()
        };
        let new = moved(number, &count);
        if new != number {
            conn.execute(
                "UPDATE submission_events SET detail = ?2 WHERE id = ?1",
                params![row.id, format!("R{new}")],
            )?;
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Deleting

/// Deletes a line of the history, whatever its day, and what it did.
pub fn delete(conn: &Connection, id: i64, today: NaiveDate) -> AppResult<()> {
    let of = submission_of_event(conn, id)?;
    together(conn, || {
        own_dates::keep_unsaid(conn, of)?;
        delete_one(conn, of, id, today)
    })
}

fn delete_one(conn: &Connection, of: i64, id: i64, today: NaiveDate) -> AppResult<()> {
    let all = rows(conn, of)?;
    let Some(i) = all.iter().position(|row| row.id == id) else {
        return Err(AppError::not_found("step", id));
    };
    let gone = &all[i];
    if gone.what == SUBMITTED {
        return Err(AppError::invalid(
            "a paper here was always sent. Correct that day, or delete the paper",
        ));
    }
    let held = own_dates::held(conn, of)?;
    let before = again(&all, &held);
    // Up to the next step: "due date set to" belongs to the one that asked.
    let is_step = |row: &&Row| row.line.as_ref().is_some_and(|line| !is_beside(&line.step));
    let changes = |rows: &[Row]| -> Vec<i64> {
        let own = rows.iter().take_while(|row| !is_step(row));
        own.filter(|row| row.what == DUE)
            .map(|row| row.id)
            .collect()
    };
    let ended = tasks::ended_by(conn, id)?;
    let let_go = plan::held_by(conn, id)?;
    let mut ids = vec![id];
    if gone
        .line
        .as_ref()
        .is_some_and(|line| asks(&line.step).is_some())
    {
        ids.extend(changes(&all[i + 1..]));
    } else if gone.what == DUE {
        match changes(&all[i + 1..]).first() {
            Some(next) => {
                conn.execute(
                    "UPDATE submission_events SET due_was = ?2 WHERE id = ?1",
                    params![next, gone.due_was],
                )?;
            }
            None => take_back(conn, &all[..i], gone)?,
        }
    }
    for id in ids {
        remove(conn, id)?;
    }
    let after = again(&rows(conn, of)?, &held);
    apply(conn, of, &before, &after, today)?;
    if let Some((idea, project)) = let_go {
        plan::let_go(conn, idea, project)?;
    }
    if let Some(Step::Planned { project_id }) = gone.line.as_ref().map(|line| &line.step) {
        plan::note_deleted(conn, of, *project_id)?;
    }
    // Asked for again, and no later round has sent it: the task goes on.
    let is_sent_later = all[i + 1..].iter().any(|row| {
        let is_sent = matches!(row.what.as_str(), "ReplySent" | "RevisionSent");
        is_sent && after.now.taken.contains(&row.id)
    });
    match tasks::is_asked(&after.now.place) && !is_sent_later {
        true => tasks::reopen(conn, of, &ended),
        false => tasks::hand_on(conn, of, id, ended),
    }
}

/// What has no place in the order of the steps.
fn is_beside(step: &Step) -> bool {
    matches!(
        step,
        Step::NoChange | Step::Coauthor { .. } | Step::WroteToEditor
    )
}

/// The last change of a deadline is deleted: the one before it holds again.
fn take_back(conn: &Connection, earlier: &[Row], gone: &Row) -> AppResult<()> {
    let mut steps = earlier.iter().rev().filter_map(|row| row.line.as_ref());
    let asking = steps.find(|line| !is_beside(&line.step));
    match asking.filter(|line| asks(&line.step).is_some() && line.due_at == gone.due_at) {
        Some(asking) => set_deadline(conn, asking.id, gone.due_was),
        None => Ok(()), // corrected again since, or nothing was asked for
    }
}
