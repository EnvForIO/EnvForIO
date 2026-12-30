//! Which submission is the paper that a project was for. That project's
//! deadline asks for nothing more, and My Day does not ask "Did you submit it?".
//!
//! Notable rules:
//! - one added to the project is, else one to the venue the project is for;
//!   an idea in common alone says nothing: it may be at a journal, or was
//!   rejected and is now planned for the next conference
//! - one turned down is not for a deadline that came after that
//! - a project with several ideas is for as many papers
//! - a deadline over a month after it was sent is one for new work

use std::collections::{HashMap, HashSet};

use chrono::{Duration, NaiveDate};
use rusqlite::Connection;

use super::plan::Plan;
use super::planning::JOURNAL;
use crate::domain::submission::venue;
use crate::entity::job::JobIdea;
use crate::entity::submission::{VenueKind, VenueOutcome};
use crate::errors::{AppError, AppResult};
use crate::service::conferences::project_round;
use crate::service::{projects, settings};

const DECLINED: &str = "submissions_declined";
const EARLY: i64 = 30; // days a paper may be sent before the deadline

pub struct Planned {
    pub id: i64,
    pub name: String,
    pub deadline: Option<String>,
}

fn planned(conn: &Connection, which: &str) -> AppResult<Vec<Planned>> {
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT id, name, deadline FROM projects
          WHERE is_archived = 0 AND {which} ORDER BY id"
    ))?;
    let rows = stmt.query_map([], |r| {
        Ok(Planned {
            id: r.get(0)?,
            name: r.get(1)?,
            deadline: r.get(2)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// The open projects made for a conference.
pub fn of_conferences(conn: &Connection) -> AppResult<Vec<Planned>> {
    planned(conn, "id IN (SELECT project_id FROM conference_projects)")
}

/// The open projects of journals, whose deadline is the user's target date.
pub fn of_journals(conn: &Connection) -> AppResult<Vec<Planned>> {
    planned(
        conn,
        &format!(
            "template = '{JOURNAL}' AND deadline IS NOT NULL
                AND id NOT IN (SELECT project_id FROM conference_projects)"
        ),
    )
}

pub fn ideas_of(conn: &Connection, project: i64) -> AppResult<Vec<JobIdea>> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, title FROM ideas WHERE project_id = ?1 AND status <> 'Dropped' ORDER BY id",
    )?;
    let ideas = stmt.query_map([project], |r| {
        Ok(JobIdea {
            id: r.get(0)?,
            title: r.get(1)?,
        })
    })?;
    Ok(ideas.collect::<Result<_, _>>()?)
}

/// What of a submission decides it.
pub struct Paper {
    id: i64,
    venue: String,
    project: Option<i64>,
    idea: Option<i64>,
    submitted_on: NaiveDate,
    turned_down_on: Option<NaiveDate>, // or withdrawn
}

impl Paper {
    /// Is it for this deadline? See above.
    fn is_for(&self, deadline: NaiveDate) -> bool {
        deadline - self.submitted_on <= Duration::days(EARLY)
            && self.turned_down_on.is_none_or(|day| deadline <= day)
    }
}

pub fn sent_papers(conn: &Connection) -> AppResult<Vec<Paper>> {
    let mut stmt = conn.prepare_cached(
        "SELECT venue, project_id, idea_id, submitted_on, outcome, stage_since, id
           FROM submissions",
    )?;
    let day = |text: String| text.parse::<NaiveDate>().unwrap_or(NaiveDate::MIN);
    let rows = stmt.query_map([], |r| {
        let outcome: Option<VenueOutcome> = r.get(4)?;
        let is_out = outcome.is_some_and(|o| o != VenueOutcome::Accepted);
        let since = day(r.get(5)?);
        Ok(Paper {
            venue: r.get(0)?,
            project: r.get(1)?,
            idea: r.get(2)?,
            submitted_on: day(r.get(3)?),
            turned_down_on: is_out.then_some(since),
            id: r.get(6)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// What the project is for: "MICCAI 2027", as its conference is called, else
/// its own name.
pub fn venue_of(conn: &Connection, project: i64, name: &str) -> AppResult<String> {
    Ok(match project_round(conn, project)? {
        Some(round) => format!("{} {}", round.title, round.edition.year),
        None => name.to_string(),
    })
}

pub fn venue_by_id(conn: &Connection, project: i64) -> AppResult<String> {
    let name = projects::query::get(conn, project)?.name;
    venue_of(conn, project, &name)
}

/// The ideas of the project without a paper among `papers` for its
/// `deadline`; [None] when it has no idea and no paper.
pub fn unsent(
    conn: &Connection,
    project: &Planned,
    deadline: NaiveDate,
    papers: &[Paper],
) -> AppResult<Vec<Option<JobIdea>>> {
    unsent_of(conn, project, papers, |paper| paper.is_for(deadline))
}

/// The same for My Day, which asks whether a paper was sent at all: however
/// long before the deadline, or the target date for a journal, that was. One
/// turned down there is to be sent again only when it is planned so. A journal
/// without an idea has no paper to ask about.
pub fn unasked(
    conn: &Connection,
    project: &Planned,
    kind: VenueKind,
    papers: &[Paper],
    plans: &HashMap<i64, Plan>,
) -> AppResult<Vec<Option<JobIdea>>> {
    let is_again = |paper: &Paper| {
        paper.turned_down_on.is_some()
            && plans
                .get(&paper.id)
                .is_some_and(|plan| plan.project == project.id)
    };
    let mut unsent = unsent_of(conn, project, papers, |paper| !is_again(paper))?;
    unsent.retain(|idea| idea.is_some() || kind == VenueKind::Conference);
    Ok(unsent)
}

fn unsent_of(
    conn: &Connection,
    project: &Planned,
    papers: &[Paper],
    is_sent: impl Fn(&Paper) -> bool,
) -> AppResult<Vec<Option<JobIdea>>> {
    let ideas = ideas_of(conn, project.id)?;
    // The conference's data are large: only read for a paper that has no
    // project of its own.
    let mut venue = None;
    let mut its_own: Vec<&Paper> = Vec::new();
    for paper in papers.iter().filter(|paper| is_sent(paper)) {
        let is_its = match paper.project {
            Some(id) => id == project.id,
            None => {
                let same_idea = ideas.iter().any(|idea| Some(idea.id) == paper.idea);
                let venue = match &venue {
                    Some(venue) => venue,
                    None => venue.insert(venue_of(conn, project.id, &project.name)?),
                };
                venue::is_same(&paper.venue, venue)
                    || venue::is_same(&paper.venue, &project.name)
                    || same_idea && venue::is_named(&project.name, &paper.venue)
            }
        };
        if is_its {
            its_own.push(paper);
        }
    }
    if ideas.is_empty() {
        return Ok(if its_own.is_empty() {
            vec![None]
        } else {
            Vec::new()
        });
    }
    // One that names no idea is that of the only one there is.
    let is_only = ideas.len() == 1;
    let is_sent = |idea: &JobIdea| {
        its_own.iter().any(|paper| match paper.idea {
            Some(id) => id == idea.id,
            None => is_only,
        })
    };
    Ok(ideas
        .into_iter()
        .filter(|i| !is_sent(i))
        .map(Some)
        .collect())
}

/// The open projects (ids) whose papers are sent: at least one, and each of
/// those that the user has not said no to.
pub fn sent(conn: &Connection) -> AppResult<HashSet<i64>> {
    let papers = sent_papers(conn)?;
    let mut sent = HashSet::new();
    if papers.is_empty() {
        return Ok(sent);
    }
    let declined = declined(conn)?;
    for project in planned(conn, "deadline IS NOT NULL")? {
        let deadline = project.deadline.as_deref().and_then(|day| day.parse().ok());
        let Some(deadline) = deadline else { continue };
        let open = unsent(conn, &project, deadline, &papers)?;
        let all = ideas_of(conn, project.id)?.len().max(1);
        let is_waited_for = |idea: &Option<JobIdea>| -> AppResult<bool> {
            let key = key(conn, project.id, idea.as_ref().map(|idea| idea.id))?;
            Ok(!declined.contains(&key))
        };
        let mut waited_for = false;
        for idea in &open {
            waited_for |= is_waited_for(idea)?;
        }
        if open.len() < all && !waited_for {
            sent.insert(project.id);
        }
    }
    Ok(sent)
}

// ---------------------------------------------------------------------------
// Not to be asked again

/// A project's paper, or that of one of its ideas, by when they were made:
/// ids are given out again.
pub fn key(conn: &Connection, project: i64, idea: Option<i64>) -> AppResult<String> {
    let made = |table: &str, id: i64| -> AppResult<String> {
        let sql = format!("SELECT created_at FROM {table} WHERE id = ?1");
        conn.query_row(&sql, [id], |r| r.get(0))
            .map_err(|e| match e {
                rusqlite::Error::QueryReturnedNoRows => {
                    AppError::not_found(table.trim_end_matches('s'), id)
                }
                other => other.into(),
            })
    };
    let project = made("projects", project)?;
    Ok(match idea {
        Some(idea) => format!("{project} {}", made("ideas", idea)?),
        None => project,
    })
}

pub fn declined(conn: &Connection) -> AppResult<HashSet<String>> {
    let saved = settings::get(conn, DECLINED)?.unwrap_or_default();
    Ok(saved.lines().map(str::to_string).collect())
}

pub fn decline(conn: &Connection, project: i64, idea: Option<i64>) -> AppResult<()> {
    let mut all = declined(conn)?;
    all.insert(key(conn, project, idea)?);
    let mut all: Vec<String> = all.into_iter().collect();
    all.sort();
    settings::put(conn, DECLINED, &all.join("\n"))
}
