//! Where the papers that were turned down are planned to go, and where that
//! puts their ideas. Every other place asks here.
//!
//! Notable rules:
//! - a plan is a project that the paper's idea is in: because the paper's last
//!   step `Planned` says that project, or because a hand put the idea there,
//!   into the project of a venue with a deadline still to come then
//! - a step holds its idea in its project. An idea is where the newest of the
//!   steps that hold it says; without one it is where a hand put it (`home_id`)
//! - a move by hand ends what steps before it held (`home_step`)

use std::collections::HashMap;

use chrono::NaiveDate;
use rusqlite::{Connection, OptionalExtension};

use super::{history, projects};
use crate::domain::submission::venue;
use crate::errors::AppResult;
use crate::service::ideas;

/// The steps `e` that hold the idea `i`.
const HOLDS: &str = "e.idea_id = i.id AND e.id > i.home_step";

pub struct Plan {
    pub project: i64,
    pub venue: String,
    pub on: Option<NaiveDate>, // the day of its step; None: planned by hand
}

/// The plans of all papers, or `only` of this one, by the papers' ids. An
/// archived project is no plan, nor is one for a paper that was sent on.
pub fn of_papers(conn: &Connection, only: Option<i64>) -> AppResult<HashMap<i64, Plan>> {
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT s.id, s.venue, p.id, p.name, iif(last.project_id = p.id, last.date, NULL)
           FROM submissions s JOIN ideas i ON i.id = s.idea_id
           JOIN projects p ON p.id = i.project_id AND p.is_archived = 0
           LEFT JOIN submission_events last ON last.id =
                (SELECT max(id) FROM submission_events
                  WHERE submission_id = s.id AND what = 'Planned')
          WHERE (?1 IS NULL OR s.id = ?1) AND s.outcome IN ('Rejected', 'Withdrawn')
            AND NOT EXISTS (SELECT 1 FROM submissions l WHERE l.previous_id = s.id
                    OR (l.idea_id = i.id AND l.project_id = p.id AND l.id > s.id))
            AND (last.project_id = p.id
                 OR (NOT s.is_plan_deleted AND p.deadline > s.stage_since
                     AND NOT EXISTS (SELECT 1 FROM submission_events e
                                      WHERE {HOLDS} AND e.project_id = p.id)
                     AND (p.template IN ('conference', 'journal') OR EXISTS
                         (SELECT 1 FROM conference_projects c WHERE c.project_id = p.id))))"
    ))?;
    let rows = stmt.query_map([only], |r| {
        let on: Option<String> = r.get(4)?;
        Ok((
            (r.get(0)?, r.get::<_, String>(1)?),
            (r.get(2)?, r.get::<_, String>(3)?),
            on.map(|day| day.parse().unwrap_or(NaiveDate::MIN)),
        ))
    })?;
    let mut plans = HashMap::new();
    for row in rows.collect::<Result<Vec<_>, _>>()? {
        let ((id, at), (project, name), on) = row;
        let venue = projects::venue_of(conn, project, &name)?;
        // By hand, one for the same venue is not another plan.
        if on.is_some() || !venue::is_same(&venue, &at) {
            plans.insert(id, Plan { project, venue, on });
        }
    }
    Ok(plans)
}

// ---------------------------------------------------------------------------
// Where an idea is

pub fn project_of(conn: &Connection, idea: i64) -> AppResult<Option<i64>> {
    let sql = "SELECT project_id FROM ideas WHERE id = ?1";
    let found = conn.query_row(sql, [idea], |r| r.get(0)).optional()?;
    Ok(found.flatten())
}

/// Does a plan hold the idea, also one whose project is deleted?
pub fn is_held(conn: &Connection, idea: i64) -> AppResult<bool> {
    let sql = format!(
        "SELECT EXISTS (SELECT 1 FROM ideas i JOIN submission_events e ON {HOLDS} WHERE i.id = ?1)"
    );
    Ok(conn.query_row(&sql, [idea], |r| r.get(0))?)
}

/// Has the user deleted a plan of a paper of this idea, and no hand moved it
/// since?
pub fn is_deleted(conn: &Connection, idea: i64) -> AppResult<bool> {
    let sql = "SELECT EXISTS (SELECT 1 FROM submissions WHERE idea_id = ?1 AND is_plan_deleted)";
    Ok(conn.query_row(sql, [idea], |r| r.get(0))?)
}

/// Where the plans that are left put the idea, or a hand without them. Only
/// for one that was held until now: before that nobody noted its home.
fn place(conn: &Connection, idea: i64) -> AppResult<Option<i64>> {
    let sql = format!(
        "SELECT coalesce((SELECT e.project_id FROM submission_events e
                           WHERE {HOLDS} AND e.project_id IS NOT NULL
                           ORDER BY e.id DESC LIMIT 1), i.home_id)
           FROM ideas i WHERE i.id = ?1"
    );
    Ok(conn.query_row(&sql, [idea], |r| r.get(0))?)
}

/// The step `line` plans the idea for `project`: it goes there, held by the
/// step, unless a hand had put it there already.
pub(super) fn hold(conn: &Connection, line: i64, idea: i64, project: i64) -> AppResult<()> {
    let is_held = is_held(conn, idea)?;
    let was_in = project_of(conn, idea)?;
    if !is_held && was_in == Some(project) {
        return Ok(());
    }
    if !is_held {
        let sql = "UPDATE ideas SET home_id = project_id WHERE id = ?1";
        conn.execute(sql, [idea])?;
    }
    let sql = "UPDATE submission_events SET idea_id = ?2 WHERE id = ?1";
    conn.execute(sql, [line, idea])?;
    ideas::mutation::move_to(conn, idea, Some(project)).map(|_| ())
}

/// A hand moves the idea: no step so far holds it any more, and what the user
/// had deleted of its papers' plans is over.
pub fn release(conn: &Connection, idea: i64) -> AppResult<()> {
    let last = history::last_number(conn)?;
    let sql = "UPDATE ideas SET home_step = ?2 WHERE id = ?1";
    conn.execute(sql, [idea, last])?;
    let sql = "UPDATE submissions SET is_plan_deleted = 0 WHERE idea_id = ?1";
    conn.execute(sql, [idea])?;
    Ok(())
}

/// The step that planned the paper for `project` was deleted. Where its idea
/// stays there, that is no plan of the paper any more.
pub(super) fn note_deleted(conn: &Connection, id: i64, project: i64) -> AppResult<()> {
    let sql = "UPDATE submissions SET is_plan_deleted = 1
                WHERE id = ?1 AND ?2 = (SELECT project_id FROM ideas i WHERE i.id = idea_id)";
    conn.execute(sql, [id, project])?;
    Ok(())
}

/// The step that held the idea in `project`, if it did. Read before it goes.
pub(super) fn held_by(conn: &Connection, line: i64) -> AppResult<Option<(i64, Option<i64>)>> {
    let sql = format!(
        "SELECT i.id, e.project_id FROM submission_events e JOIN ideas i ON {HOLDS} WHERE e.id = ?1"
    );
    Ok(conn
        .query_row(&sql, [line], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?)
}

/// The ideas that the steps of a paper hold, with their projects.
pub(super) fn held_by_paper(conn: &Connection, id: i64) -> AppResult<Vec<(i64, Option<i64>)>> {
    let sql = format!(
        "SELECT i.id, e.project_id FROM submission_events e JOIN ideas i ON {HOLDS}
          WHERE e.submission_id = ?1 ORDER BY e.id DESC"
    );
    let mut stmt = conn.prepare_cached(&sql)?;
    let held = stmt.query_map([id], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(held.collect::<Result<_, _>>()?)
}

/// The step that held the idea in `project` is gone. Its project stays with
/// all of its own.
pub(super) fn let_go(conn: &Connection, idea: i64, project: Option<i64>) -> AppResult<()> {
    if project_of(conn, idea)? != project || was_sent_there(conn, idea)? {
        return Ok(());
    }
    let place = place(conn, idea)?;
    ideas::mutation::move_to(conn, idea, place).map(|_| ())
}

/// A paper that was sent there belongs there, and so does its idea.
fn was_sent_there(conn: &Connection, idea: i64) -> AppResult<bool> {
    let sql = "SELECT EXISTS (SELECT 1 FROM ideas i JOIN submissions s
                        ON s.idea_id = i.id AND s.project_id = i.project_id WHERE i.id = ?1)";
    Ok(conn.query_row(sql, [idea], |r| r.get(0))?)
}

/// Is it where the newest of the plans that hold it says? In no project, if
/// that plan's was deleted.
pub fn is_where_held(conn: &Connection, idea: i64) -> AppResult<bool> {
    let sql = format!(
        "SELECT EXISTS (SELECT 1 FROM ideas i JOIN submission_events newest ON newest.id =
                (SELECT max(e.id) FROM submission_events e WHERE {HOLDS})
             WHERE i.id = ?1 AND newest.project_id IS i.project_id)"
    );
    Ok(conn.query_row(&sql, [idea], |r| r.get(0))?)
}

/// After an undo that took steps away or brought some back. It has put back
/// where the idea was before its change; when plans were undone out of their
/// order, no plan may say so any more.
pub fn settle(conn: &Connection, idea: i64, was_held: bool) -> AppResult<()> {
    let is_held = is_held(conn, idea)?;
    let is_right = if is_held {
        is_where_held(conn, idea)?
    } else {
        !was_held || project_of(conn, idea)? == place(conn, idea)?
    };
    if !is_right && !was_sent_there(conn, idea)? {
        let place = place(conn, idea)?;
        ideas::mutation::move_to(conn, idea, place)?;
    }
    Ok(())
}
