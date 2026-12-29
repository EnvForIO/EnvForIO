//! Where a paper that was turned down goes next. A plan is a project for the
//! paper's idea: of a conference by its round, of a journal by its name, or
//! one that is there already. Project, idea and history change together, and
//! one Undo takes all of it back.

use chrono::NaiveDate;
use rusqlite::{Connection, OptionalExtension};

use super::{mutation, noting, projects, query};
use crate::db::together;
use crate::entity::submission::{NextVenue, Noted, Step, VenueOutcome};
use crate::errors::{AppError, AppResult};
use crate::service::projects::{mutation as project_mutation, query as project_query};
use crate::service::{conferences, ideas};

const JOURNAL: &str = "journal"; // the template of such a project

/// All that a plan may change: see `query::touched`.
pub fn touched(conn: &Connection, id: i64, idea: i64) -> AppResult<query::Touched> {
    let mut touched = query::touched(conn, id)?;
    let mut stmt = conn.prepare_cached("SELECT id FROM tasks WHERE idea_id = ?1")?;
    for task in stmt.query_map([idea], |r| r.get(0))? {
        touched.tasks.push(task?); // they move with their idea
    }
    touched.rows.push(("ideas", idea));
    Ok(touched)
}

/// The open project of a journal, however its name is written.
fn of_journal(conn: &Connection, name: &str) -> AppResult<Option<String>> {
    let sql = "SELECT name FROM projects WHERE is_archived = 0 AND template = ?1
                  AND name = ?2 COLLATE NOCASE LIMIT 1";
    Ok(conn
        .query_row(sql, [JOURNAL, name.trim()], |r| r.get(0))
        .optional()?)
}

/// The project of the plan: the one named, that of the round, or a new one.
fn project_for(conn: &Connection, next: &NextVenue, today: NaiveDate) -> AppResult<i64> {
    let project = match (next.project_id, &next.round) {
        (Some(id), _) => project_query::get(conn, id)?,
        (None, Some(round)) => {
            let today = today.to_string();
            conferences::create_project(conn, &next.input, &next.phases, round, &today, None)?
        }
        (None, None) => {
            if next.template == JOURNAL {
                // Never a second one without a word.
                if let Some(name) = of_journal(conn, &next.input.name)? {
                    return Err(AppError::invalid(format!("{name} has a project already")));
                }
            }
            project_mutation::create(conn, &next.input, &next.template, Some(&next.phases))?
        }
    };
    match project.is_archived {
        true => Err(AppError::invalid("that project is archived")),
        false => Ok(project.id),
    }
}

/// Plans the paper `id` for `next`. Returns the project; refused, nothing is
/// kept.
pub fn plan(
    conn: &Connection,
    id: i64,
    next: &NextVenue,
    today: NaiveDate,
    now: i64,
) -> AppResult<i64> {
    let s = query::get(conn, id)?;
    let is_out = matches!(
        s.outcome,
        Some(VenueOutcome::Rejected | VenueOutcome::Withdrawn)
    );
    if !is_out {
        return Err(AppError::invalid("the paper is still at this venue"));
    }
    if let Some(sent) = s.next {
        let venue = sent.venue;
        return Err(AppError::invalid(format!(
            "it was sent on to {venue} already"
        )));
    }
    let before = query::plan_of(conn, id)?;
    together(conn, || {
        let project = project_for(conn, next, today)?;
        if before.is_some_and(|(id, _)| id == project) {
            let venue = projects::venue_by_id(conn, project)?;
            return Err(AppError::invalid(format!(
                "it is planned for {venue} already"
            )));
        }
        if s.idea.is_none_or(|idea| idea.id != next.idea_id) {
            mutation::set(conn, id, "idea_id", &next.idea_id)?;
        }
        ideas::mutation::set_project(conn, next.idea_id, Some(project))?;
        let noted = Noted {
            step: Step::Planned {
                project_id: project,
            },
            since: None,
            look_on: None,
        };
        noting::note(conn, id, &noted, today, now)?;
        Ok(project)
    })
}
