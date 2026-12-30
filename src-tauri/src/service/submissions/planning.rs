//! Where a paper that was turned down goes next. A plan is a project for the
//! paper's idea: of a conference by its round, of a journal by its name, or
//! one that is there already. Project, idea and history change together, and
//! one Undo takes all of it back.

use chrono::NaiveDate;
use rusqlite::{Connection, OptionalExtension};

use super::{mutation, noting, plan, projects, query};
use crate::db::together;
use crate::entity::submission::{NextVenue, Noted, Step, VenueOutcome};
use crate::errors::{AppError, AppResult};
use crate::service::projects::{mutation as project_mutation, query as project_query};
use crate::service::{conferences, ideas};

pub(super) const JOURNAL: &str = "journal"; // the template of such a project

/// The idea moves, and its to-dos with it.
fn add_idea(conn: &Connection, touched: &mut query::Touched, idea: i64) -> AppResult<()> {
    if touched.rows.contains(&("ideas", idea)) {
        return Ok(());
    }
    let mut stmt = conn.prepare_cached("SELECT id FROM tasks WHERE idea_id = ?1")?;
    for task in stmt.query_map([idea], |r| r.get(0))? {
        touched.tasks.push(task?);
    }
    touched.rows.push(("ideas", idea));
    Ok(())
}

pub fn touched_by_plan(conn: &Connection, id: i64, next: &NextVenue) -> AppResult<query::Touched> {
    let mut touched = query::touched(conn, id)?;
    add_idea(conn, &mut touched, next.idea_id)?;
    // A project that is there can get another deadline, or another round.
    if let Some(project) = next.project_id {
        touched.rows.push(("projects", project));
    }
    if let Some(round) = &next.round {
        let sql = "SELECT rowid, project_id FROM conference_projects WHERE edition_id = ?1";
        let there = conn
            .query_row(sql, [&round.edition_id], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()?;
        if let Some((round, project)) = there {
            touched.rows.push(("conference_projects", round));
            touched.rows.push(("projects", project));
            touched
                .tasks
                .extend(conferences::abstract_task(conn, project)?);
        }
    }
    Ok(touched)
}

/// What deleting the step `line` may change: also where the idea is that it
/// holds.
pub fn touched_by_step(conn: &Connection, id: i64, line: i64) -> AppResult<query::Touched> {
    let mut touched = query::touched(conn, id)?;
    if let Some((idea, _)) = plan::held_by(conn, line)? {
        add_idea(conn, &mut touched, idea)?;
    }
    Ok(touched)
}

/// What deleting the paper changes beside its own rows: where the ideas are
/// that its steps hold.
pub fn touched_by_deleting(conn: &Connection, id: i64) -> AppResult<query::Touched> {
    let mut touched = query::Touched::default();
    for (idea, _) in plan::held_by_paper(conn, id)? {
        add_idea(conn, &mut touched, idea)?;
    }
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
        (Some(id), _) => {
            // A date of the user's own for a journal: the last one may be over.
            if let (JOURNAL, Some(target)) = (next.template.as_str(), &next.input.deadline) {
                project_mutation::set_deadline(conn, id, target)?;
            }
            project_query::get(conn, id)?
        }
        (None, Some(round)) => {
            let today = today.to_string();
            let (input, phases) = (&next.input, &next.phases);
            let project = conferences::create_project(conn, input, phases, round, &today, None)?;
            conferences::take_later_round(conn, project, round, &today)?
        }
        (None, None) => {
            if next.template == JOURNAL {
                // Never a second one without a word.
                if let Some(name) = of_journal(conn, &next.input.name)? {
                    return Err(
                        AppError::refused("error.submission.journalPlanned").with("name", name)
                    );
                }
            }
            project_mutation::create(conn, &next.input, &next.template, Some(&next.phases))?
        }
    };
    match project.is_archived {
        true => Err(AppError::refused("error.submission.projectArchived")),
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
        return Err(AppError::refused("error.submission.stillThere"));
    }
    if let Some(sent) = s.next {
        let venue = sent.venue;
        return Err(AppError::refused("error.submission.sentOn").with("venue", venue));
    }
    let before = plan::of_papers(conn, Some(id))?.remove(&id);
    together(conn, || {
        let project = project_for(conn, next, today)?;
        if before.is_some_and(|before| before.project == project) {
            let venue = projects::venue_by_id(conn, project)?;
            return Err(AppError::refused("error.submission.plannedThere").with("venue", venue));
        }
        ideas::query::get(conn, next.idea_id)?;
        mutation::set_idea(conn, id, Some(next.idea_id))?;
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
