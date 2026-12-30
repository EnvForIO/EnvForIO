//! "Reply to reviews, AAMAS 2027": one task for all a venue asks, with
//! points as its subtasks, so that eleven points do not fill My Day.
//!
//! A point with a subtask is done when that is. Nothing is kept in step:
//! while there is a subtask, the point's state is read from it, wherever it
//! was ticked. Only before a task is deleted the state is written down.

use rusqlite::types::Value;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use super::query::place;
use super::{finish_on, points};
use crate::domain::submission::steps::Place;
use crate::entity::submission::{Need, PointChange, PointState};
use crate::errors::AppResult;
use crate::service::tasks::mutation as tasks;
use crate::service::tasks::query::{self, TaskView};

/// A point's state, of `review_points p LEFT JOIN tasks t ON t.id = p.task_id`.
pub(super) const STATE: &str = "CASE WHEN t.id IS NULL THEN p.state
      WHEN t.done_at IS NULL THEN 'ToDo'
      WHEN p.state = 'WontDo' THEN 'WontDo' ELSE 'Done' END";

/// A subtask `t` that the user added: it belongs to no point.
const OWN: &str = "NOT EXISTS (SELECT 1 FROM review_points p WHERE p.task_id = t.id)";

/// A task `t` that the user wrote a note in or recorded time on.
const USED: &str = "(t.note <> '' OR EXISTS (SELECT 1 FROM time_entries e WHERE e.task_id = t.id))";

/// These tasks are about to be deleted: their points keep the state.
pub fn settle(conn: &Connection, which: &str, id: i64) -> AppResult<()> {
    let sql = format!(
        "UPDATE review_points AS p SET state =
            (SELECT {STATE} FROM tasks t WHERE t.id = p.task_id)
          WHERE task_id IN (SELECT id FROM tasks WHERE {which})"
    );
    conn.execute(&sql, params![id])?;
    Ok(())
}

/// The state that `settle` writes for a point: what it shows while its task is
/// there, not that the user had given it up before the task was opened again.
pub fn settled(conn: &Connection, point: i64) -> AppResult<Value> {
    let sql = format!(
        "SELECT {STATE} FROM review_points p LEFT JOIN tasks t ON t.id = p.task_id WHERE p.id = ?1"
    );
    Ok(conn.query_row(&sql, [point], |r| r.get(0))?)
}

/// The reply's task while it is open.
fn open_task(conn: &Connection, submission: i64) -> AppResult<Option<i64>> {
    Ok(conn
        .query_row(
            "SELECT t.id FROM submissions s JOIN tasks t ON t.id = s.task_id
              WHERE s.id = ?1 AND t.done_at IS NULL",
            [submission],
            |r| r.get(0),
        )
        .optional()?)
}

fn title(venue: &str) -> String {
    format!("Reply to reviews, {venue}")
}

/// The reply's open task, made now if there is none.
fn reply_task(conn: &Connection, submission: i64) -> AppResult<i64> {
    if let Some(id) = open_task(conn, submission)? {
        return Ok(id);
    }
    let (venue, project): (String, Option<i64>) = conn.query_row(
        "SELECT venue, project_id FROM submissions WHERE id = ?1",
        [submission],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let task = tasks::create(conn, &title(&venue), TaskView::Tasks, "")?;
    let due = due(&place(conn, submission)?);
    conn.execute(
        "UPDATE tasks SET due_date = ?2, project_id = ?3 WHERE id = ?1",
        params![task.id, due, project],
    )?;
    conn.execute(
        "UPDATE submissions SET task_id = ?2 WHERE id = ?1",
        params![submission, task.id],
    )?;
    Ok(task.id)
}

/// Makes a subtask of a point. One that is done already is ticked.
pub(super) fn add(
    conn: &Connection,
    submission: i64,
    point: i64,
    title: &str,
    state: PointState,
) -> AppResult<()> {
    let parent = reply_task(conn, submission)?;
    let task = tasks::add_subtask(conn, parent, title, &None)?;
    conn.execute(
        "UPDATE review_points SET task_id = ?2 WHERE id = ?1",
        params![point, task.id],
    )?;
    if state != PointState::ToDo {
        tasks::set_done(conn, task.id, true)?;
    }
    Ok(())
}

/// The task to delete when a point is to be none any more: its subtask, or
/// the reply's whole task when nothing else is in it.
pub fn to_take(conn: &Connection, point: i64) -> AppResult<Option<i64>> {
    let task: Option<(i64, Option<i64>)> = conn
        .query_row(
            "SELECT t.id, t.parent_id FROM review_points p JOIN tasks t ON t.id = p.task_id
              WHERE p.id = ?1",
            [point],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let Some((id, parent)) = task else {
        return Ok(None);
    };
    let is_alone: bool = conn.query_row(
        "SELECT count(*) > 0 FROM tasks t JOIN submissions s ON s.task_id = t.id
          WHERE t.id = ?1 AND t.note = '' AND t.done_at IS NULL
            AND (SELECT count(*) FROM tasks c WHERE c.parent_id = t.id) = 1
            AND NOT EXISTS (SELECT 1 FROM time_entries e WHERE e.task_id = t.id)",
        [parent],
        |r| r.get(0),
    )?;
    Ok(parent.filter(|_| is_alone).or(Some(id)))
}

/// The open task of a submission's reply, which goes when that is deleted.
/// One with something of the user's own in it stays, as an ordinary task.
pub fn of_deleted(conn: &Connection, submission: i64) -> AppResult<Option<i64>> {
    let Some(id) = open_task(conn, submission)? else {
        return Ok(None);
    };
    let is_used: bool = conn.query_row(
        &format!(
            "SELECT count(*) > 0 FROM tasks t WHERE (t.id = ?1 AND {USED})
                OR (t.parent_id = ?1 AND ({USED} OR {OWN}))"
        ),
        [id],
        |r| r.get(0),
    )?;
    Ok((!is_used).then_some(id))
}

/// Does the venue wait for the reply?
pub(super) fn is_asked(at: &Place) -> bool {
    matches!(at.needs, Some(Need::Reply | Need::Revise))
}

/// The day the user's task is due; none while a coauthor has the paper.
fn due(at: &Place) -> Option<String> {
    finish_on(at.due_at).filter(|_| is_asked(at) && !at.with_coauthor)
}

/// The submission went from `at` to `to`: the task's day follows, unless the
/// user gave it another one. With a coauthor it leaves the user's days.
pub(super) fn follow(conn: &Connection, submission: i64, at: &Place, to: &Place) -> AppResult<()> {
    let Some(task) = open_task(conn, submission)? else {
        return Ok(());
    };
    if to.with_coauthor && !at.with_coauthor {
        conn.execute(
            "UPDATE tasks SET due_date = NULL, scheduled_date = NULL
              WHERE (id = ?1 OR parent_id = ?1) AND done_at IS NULL",
            [task],
        )?;
    } else if due(at) != due(to) {
        conn.execute(
            "UPDATE tasks SET due_date = ?2 WHERE id = ?1 AND due_date IS ?3",
            params![task, due(to), due(at)],
        )?;
    }
    Ok(())
}

/// The venue is called otherwise now, and so is the task, unless the user
/// named it.
pub(super) fn rename(conn: &Connection, submission: i64, venue: &str) -> AppResult<()> {
    let before: String = conn.query_row(
        "SELECT venue FROM submissions WHERE id = ?1",
        [submission],
        |r| r.get(0),
    )?;
    conn.execute(
        "UPDATE tasks SET title = ?2 WHERE title = ?3
            AND id = (SELECT task_id FROM submissions WHERE id = ?1)",
        params![submission, title(venue), title(&before)],
    )?;
    Ok(())
}

/// There is nothing left to send to this venue, so the subtasks of open
/// points go, and the task is done, or goes too if it was never used. What
/// the user wrote or timed is never deleted: with an open subtask of the
/// user's own the task stays open, but is due no longer. The points keep
/// their state.
pub(super) fn close(conn: &Connection, submission: i64) -> AppResult<Ended> {
    let Some(id) = open_task(conn, submission)? else {
        return Ok(Ended::default());
    };
    settle(conn, "parent_id = ?1", id)?;
    let mut stmt = conn.prepare(&format!(
        "SELECT p.id, iif({USED}, t.id, NULL) FROM review_points p JOIN tasks t ON t.id = p.task_id
          WHERE t.parent_id = ?1 AND t.done_at IS NULL ORDER BY t.sort_order, t.id"
    ))?;
    let open = stmt.query_map([id], |r| Ok((r.get(0)?, r.get(1)?)))?;
    let mut ended = Ended {
        finished: false,
        points: open.collect::<Result<_, _>>()?,
    };
    conn.execute(
        &format!(
            "DELETE FROM tasks AS t WHERE t.parent_id = ?1 AND t.done_at IS NULL
                AND NOT {USED} AND NOT {OWN}"
        ),
        [id],
    )?;
    let (has_own, is_used): (bool, bool) = conn.query_row(
        &format!(
            "SELECT EXISTS (SELECT 1 FROM tasks t
                             WHERE t.parent_id = ?1 AND t.done_at IS NULL AND {OWN}),
                    {USED} OR EXISTS (SELECT 1 FROM tasks c WHERE c.parent_id = t.id)
               FROM tasks t WHERE t.id = ?1"
        ),
        [id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if has_own {
        conn.execute("UPDATE tasks SET due_date = NULL WHERE id = ?1", [id])?;
        return Ok(ended);
    }
    if !is_used {
        tasks::delete(conn, id)?;
        return Ok(ended);
    }
    // An open one that was used ends with the task, but does not make its
    // point done.
    conn.execute(
        "UPDATE review_points SET task_id = NULL WHERE task_id IN
            (SELECT id FROM tasks WHERE parent_id = ?1 AND done_at IS NULL)",
        [id],
    )?;
    tasks::set_done(conn, id, true)?;
    ended.finished = true;
    Ok(ended)
}

/// The reply is sent: the task is done, unless something in it is still open.
/// That stays open, but is due no longer.
pub(super) fn finish(conn: &Connection, submission: i64) -> AppResult<Ended> {
    let mut ended = Ended::default();
    if let Some(id) = open_task(conn, submission)? {
        let task = query::get(conn, id)?;
        if task.subtasks_done == task.subtask_count {
            tasks::set_done(conn, id, true)?;
            ended.finished = true;
        } else {
            conn.execute("UPDATE tasks SET due_date = NULL WHERE id = ?1", [id])?;
        }
    }
    Ok(ended)
}

// ---------------------------------------------------------------------------
// When the step that ended it is deleted

/// What a step ended of the reply's task, kept with its line.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub(super) struct Ended {
    finished: bool, // the task is done since then
    /// The open points whose subtasks it took out. With the subtask, where
    /// that was used and therefore stayed, as done.
    points: Vec<(i64, Option<i64>)>,
}

pub(super) fn remember_ended(conn: &Connection, line: i64, ended: &Ended) -> AppResult<()> {
    let text = match *ended == Ended::default() {
        true => String::new(),
        false => serde_json::to_string(ended).unwrap_or_default(),
    };
    conn.execute(
        "UPDATE submission_events SET ended = ?2 WHERE id = ?1",
        params![line, text],
    )?;
    Ok(())
}

pub(super) fn ended_by(conn: &Connection, line: i64) -> AppResult<Ended> {
    let sql = "SELECT ended FROM submission_events WHERE id = ?1";
    let text: String = conn.query_row(sql, [line], |r| r.get(0))?;
    Ok(serde_json::from_str(&text).unwrap_or_default())
}

/// The step that `ended` it is deleted, but nothing is asked for again: a
/// later one can still be deleted too, and has to know.
pub(super) fn hand_on(
    conn: &Connection,
    submission: i64,
    after: i64,
    ended: Ended,
) -> AppResult<()> {
    let next: Option<i64> = conn.query_row(
        "SELECT min(id) FROM submission_events WHERE submission_id = ?1 AND id > ?2
                AND what NOT IN ('NoChange', 'Coauthor', 'WroteToEditor', 'DueAt', 'ScoreChanged')",
        [submission, after],
        |r| r.get(0),
    )?;
    let Some(next) = next else {
        return Ok(());
    };
    let mut all = ended_by(conn, next)?;
    all.finished |= ended.finished;
    all.points.extend(ended.points);
    remember_ended(conn, next, &all)
}

/// The reply has to be sent again after all: opens what a step had ended.
pub(super) fn reopen(conn: &Connection, submission: i64, ended: &Ended) -> AppResult<()> {
    let task = "SELECT task_id FROM submissions WHERE id = ?1";
    let task: Option<i64> = conn.query_row(task, [submission], |r| r.get(0))?;
    if let Some(task) = task.filter(|_| ended.finished) {
        tasks::set_done(conn, task, false)?;
    }
    for (point, subtask) in &ended.points {
        let is_free: bool = conn.query_row(
            "SELECT count(*) > 0 FROM review_points WHERE id = ?1 AND submission_id = ?2
                AND task_id IS NULL AND state = 'ToDo'",
            [point, &submission],
            |r| r.get(0),
        )?;
        if !is_free {
            continue; // deleted since, answered, or a task again
        }
        let is_there: bool = conn.query_row(
            "SELECT count(*) > 0 FROM tasks WHERE id = ?1 AND parent_id = ?2",
            params![subtask, task],
            |r| r.get(0),
        )?;
        match subtask.filter(|_| is_there) {
            Some(subtask) => {
                conn.execute(
                    "UPDATE review_points SET task_id = ?2 WHERE id = ?1",
                    [point, &subtask],
                )?;
                tasks::set_done(conn, subtask, false)?;
            }
            None => points::change(conn, None, *point, &PointChange::AsTask(true))?,
        }
    }
    if let Some(open) = open_task(conn, submission)? {
        conn.execute(
            "UPDATE tasks SET due_date = ?2 WHERE id = ?1 AND due_date IS NULL",
            params![open, due(&place(conn, submission)?)],
        )?;
    }
    Ok(())
}
