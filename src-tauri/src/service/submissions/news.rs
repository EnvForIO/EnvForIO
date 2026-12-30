//! What My Day has to say: the submissions whose site is to be looked at
//! today, and the projects whose paper deadline went by without a submission:
//! a conference's, or the target date that the user set for a journal.

use std::collections::HashMap;

use chrono::{Duration, NaiveDate};
use rusqlite::Connection;

use super::plan::{self, Plan};
use super::{local, projects, query};
use crate::domain::day::day_of_ms;
use crate::domain::submission::dates::{to_look, Look, Looks};
use crate::entity::submission::{
    AuthorPlace, OtherSubmission, SentProject, Submission, SubmissionNews, SubmissionStage,
    VenueKind, VenueOutcome,
};
use crate::errors::AppResult;
use crate::service::conferences::project_round;

/// Older ones are not asked about: the first start of this version would
/// else ask for every conference of the last years.
const ASK_FOR: i64 = 90; // days

/// Why a submission is to be looked at today. Also while a reply is open: the
/// decision can come without it.
pub(super) fn look<'a>(s: &'a Submission, today: &str) -> Option<Look<'a>> {
    if s.outcome.is_some() || s.next.is_some() {
        return None;
    }
    // Once they are out, their day says nothing more.
    let waits_for_reviews = matches!(
        s.stage,
        SubmissionStage::Submitted
            | SubmissionStage::WithEditor
            | SubmissionStage::InReview
            | SubmissionStage::RevisionSent
    );
    let looks = Looks {
        noted_on: day_of_ms(s.noted_at).to_string(),
        look_on: s.look_on.as_deref(),
        reviews_on: s.reviews_on.as_deref().filter(|_| waits_for_reviews),
        decision_from: s.decision_from.as_deref(),
        decision_to: s.decision_to.as_deref(),
    };
    to_look(&looks, today)
}

pub fn news(conn: &Connection, today: NaiveDate, now: i64) -> AppResult<SubmissionNews> {
    let all = query::list(conn)?;
    let day = today.to_string();
    let to_look = all.iter().filter(|s| look(s, &day).is_some());
    Ok(SubmissionNews {
        to_look: to_look.map(|s| s.id).collect(),
        to_ask: to_ask(conn, &all, today, now)?,
    })
}

fn to_ask(
    conn: &Connection,
    all: &[Submission],
    today: NaiveDate,
    now: i64,
) -> AppResult<Vec<SentProject>> {
    let declined = projects::declined(conn)?;
    let sent = projects::sent_papers(conn)?;
    let plans = plan::of_papers(conn, None)?;
    let mut asked = Vec::new();
    let conferences = projects::of_conferences(conn)?.into_iter();
    let journals = projects::of_journals(conn)?.into_iter();
    let all_projects = conferences
        .map(|project| (project, VenueKind::Conference))
        .chain(journals.map(|project| (project, VenueKind::Journal)));
    for (project, kind) in all_projects {
        let round = project_round(conn, project.id)?;
        let at = round.as_ref().and_then(|round| {
            let stage = round.edition.stages.get(round.stage as usize)?;
            stage.deadline_at
        });
        // ccfddl knows the hour; a day given by hand has to be over.
        let (deadline, has_passed) = match (at.and_then(local), &project.deadline) {
            (Some(at), _) => (at.date(), at <= local(now).unwrap_or(at)),
            (None, Some(day)) => match day.parse::<NaiveDate>() {
                Ok(day) => (day, day < today),
                Err(_) => continue,
            },
            (None, None) => continue,
        };
        if !has_passed || deadline < today - Duration::days(ASK_FOR) {
            continue;
        }
        let venue = projects::venue_of(conn, project.id, &project.name)?;
        for idea in projects::unasked(conn, &project, kind, &sent, &plans)? {
            let id = idea.as_ref().map(|idea| idea.id);
            if let Some(id) = id {
                if !is_waited_for(conn, all, &plans, project.id, id, deadline)? {
                    continue;
                }
            }
            if declined.contains(&projects::key(conn, project.id, id)?) {
                continue;
            }
            let previous = id.and_then(|id| last_turned_down(all, id));
            asked.push(SentProject {
                project_id: project.id,
                name: project.name.clone(),
                venue: venue.clone(),
                kind,
                deadline: deadline.to_string(),
                idea,
                author: previous.map_or(AuthorPlace::First, |s| s.author),
                is_corresponding: previous.is_some_and(|s| s.is_corresponding),
                previous: previous.map(|s| OtherSubmission {
                    id: s.id,
                    venue: s.venue.clone(),
                    outcome: s.outcome,
                }),
            });
        }
    }
    Ok(asked)
}

/// Is a paper of the idea still to come to `project`, whose deadline has gone
/// by? Where papers are planned for it, one of them has to be from before the
/// deadline: later, that date was for something else. Else a hand has put the
/// idea there: then not after the user deleted that plan, and not while the
/// paper that was turned down is at its next venue.
fn is_waited_for(
    conn: &Connection,
    all: &[Submission],
    plans: &HashMap<i64, Plan>,
    project: i64,
    idea: i64,
    deadline: NaiveDate,
) -> AppResult<bool> {
    let its = || {
        all.iter()
            .filter(|s| s.idea.as_ref().is_some_and(|i| i.id == idea))
    };
    let is_there = |plan: &&Plan| plan.project == project;
    let mut planned = its()
        .filter_map(|s| plans.get(&s.id))
        .filter(is_there)
        .peekable();
    if planned.peek().is_some() {
        return Ok(planned.any(|plan| plan.on.is_none_or(|on| on <= deadline)));
    }
    let is_elsewhere = its().any(|s| s.previous.is_some() && s.outcome.is_none());
    Ok(!is_elsewhere && !plan::is_held(conn, idea)? && !plan::is_deleted(conn, idea)?)
}

/// The idea's paper that waits to be sent on. `all`: the last sent first.
fn last_turned_down(all: &[Submission], idea: i64) -> Option<&Submission> {
    all.iter().find(|s| {
        let is_out = s.outcome.is_some_and(|o| o != VenueOutcome::Accepted);
        is_out && s.next.is_none() && s.idea.as_ref().is_some_and(|i| i.id == idea)
    })
}
