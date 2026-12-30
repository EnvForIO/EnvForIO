//! Reading submissions: rows, and what follows from the one before, the one
//! after, the scores and the points.

use rusqlite::{params, Connection, Row};

use super::noting::written;
use super::{finish_on, own_dates, plan, tasks};
use crate::domain::submission::steps::Place;
use crate::entity::job::JobIdea;
use crate::entity::submission::{
    Need, OtherSubmission, Score, Submission, SubmissionEvent, VenueOutcome,
};
use crate::errors::{AppError, AppResult};

const SELECT: &str = "SELECT s.*, i.title AS idea_title,
        p.venue AS previous_venue, p.outcome AS previous_outcome,
        n.id AS next_id, n.venue AS next_venue, n.outcome AS next_outcome
   FROM submissions s
   LEFT JOIN ideas i ON i.id = s.idea_id
   LEFT JOIN submissions p ON p.id = s.previous_id
   LEFT JOIN submissions n ON n.id = (SELECT max(id) FROM submissions WHERE previous_id = s.id)";

fn other(
    r: &Row,
    id: &str,
    venue: &str,
    outcome: &str,
) -> rusqlite::Result<Option<OtherSubmission>> {
    Ok(match r.get(id)? {
        Some(id) => Some(OtherSubmission {
            id,
            venue: r.get(venue)?,
            outcome: r.get(outcome)?,
        }),
        None => None,
    })
}

fn submission(r: &Row) -> rusqlite::Result<Submission> {
    let next = other(r, "next_id", "next_venue", "next_outcome")?;
    let outcome: Option<VenueOutcome> = r.get("outcome")?;
    // Sent on: whatever was open here no longer is.
    let needs: Option<Need> = match next {
        Some(_) => None,
        None => r.get("needs")?,
    };
    let with_coauthor = needs.is_some() && r.get("with_coauthor")?;
    let due_at = r.get("due_at")?;
    let idea: Option<i64> = r.get("idea_id")?;
    let is_out = matches!(
        outcome,
        Some(VenueOutcome::Rejected | VenueOutcome::Withdrawn)
    );
    Ok(Submission {
        id: r.get("id")?,
        title: r.get("title")?,
        venue: r.get("venue")?,
        kind: r.get("kind")?,
        publisher: r.get("publisher")?,
        number: r.get("number")?,
        site: r.get("site")?,
        idea: match idea {
            Some(id) => Some(JobIdea {
                id,
                title: r.get("idea_title")?,
            }),
            None => None,
        },
        project_id: r.get("project_id")?,
        previous: other(r, "previous_id", "previous_venue", "previous_outcome")?,
        counts: !is_out && next.is_none(),
        next,
        author: r.get("author")?,
        is_corresponding: r.get("is_corresponding")?,
        submitted_on: r.get("submitted_on")?,
        stage: r.get("stage")?,
        stage_since: r.get("stage_since")?,
        round: r.get("round")?,
        outcome,
        decision: r.get("decision")?,
        dates: Vec::new(), // see `complete`, as scores and points
        needs,
        due_at,
        finish_on: finish_on(due_at),
        with_coauthor,
        is_my_turn: needs.is_some() && !with_coauthor,
        noted_at: r.get("noted_at")?,
        look_on: r.get("look_on")?,
        wrote_editor_on: r.get("wrote_editor_on")?,
        reviews_on: r.get("reviews_on")?,
        decision_from: r.get("decision_from")?,
        decision_to: r.get("decision_to")?,
        reviews_in: r.get("reviews_in")?,
        reviews_of: r.get("reviews_of")?,
        scores: Vec::new(), // these: see `complete`
        average: None,
        score_max: r.get("score_max")?,
        overall: r.get("overall")?,
        overall_max: r.get("overall_max")?,
        note: r.get("note")?,
        task_id: r.get("task_id")?,
        planned_for: None, // see `name_plans`
        points: 0,
        points_done: 0,
    })
}

/// Says where they are planned to go. With a plan there is no choice to make.
fn name_plans(conn: &Connection, all: &mut [Submission], only: Option<i64>) -> AppResult<()> {
    let mut plans = plan::of_papers(conn, only)?;
    for s in all {
        if let Some(plan) = plans.remove(&s.id) {
            s.planned_for = Some(plan.venue);
            (s.needs, s.with_coauthor, s.is_my_turn) = (None, false, false);
        }
    }
    Ok(())
}

/// Adds the user's dates and the scores of the last round that has any, and
/// counts the points.
/// `only`: of this submission, else of all.
fn complete(conn: &Connection, all: &mut [Submission], only: Option<i64>) -> AppResult<()> {
    let place: std::collections::HashMap<i64, usize> =
        all.iter().enumerate().map(|(i, s)| (s.id, i)).collect();
    let mut stmt = conn.prepare_cached(
        "SELECT submission_id, reviewer, score, score_before FROM submission_reviews r
          WHERE score IS NOT NULL AND NOT is_meta AND (?1 IS NULL OR submission_id = ?1)
            AND round = (SELECT max(round) FROM submission_reviews
                          WHERE submission_id = r.submission_id AND score IS NOT NULL
                            AND NOT is_meta)
          ORDER BY sort_order, id",
    )?;
    let mut rows = stmt.query(params![only])?;
    while let Some(r) = rows.next()? {
        if let Some(i) = place.get(&r.get(0)?) {
            all[*i].scores.push(Score {
                reviewer: r.get(1)?,
                score: r.get(2)?,
                before: r.get(3)?,
            });
        }
    }
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT p.submission_id, count(*), sum({} <> 'ToDo')
           FROM review_points p LEFT JOIN tasks t ON t.id = p.task_id
          WHERE ?1 IS NULL OR p.submission_id = ?1 GROUP BY p.submission_id",
        tasks::STATE
    ))?;
    let mut rows = stmt.query(params![only])?;
    while let Some(r) = rows.next()? {
        if let Some(i) = place.get(&r.get(0)?) {
            all[*i].points = r.get(1)?;
            all[*i].points_done = r.get(2)?;
        }
    }
    for date in own_dates::list(conn, only)? {
        if let Some(i) = place.get(&date.submission_id) {
            all[*i].dates.push(date);
        }
    }
    for s in all.iter_mut().filter(|s| !s.scores.is_empty()) {
        let sum: f64 = s.scores.iter().map(|s| s.score).sum();
        s.average = Some(sum / s.scores.len() as f64);
    }
    Ok(())
}

/// All of them, the last sent first.
pub fn list(conn: &Connection) -> AppResult<Vec<Submission>> {
    let mut stmt =
        conn.prepare_cached(&format!("{SELECT} ORDER BY s.submitted_on DESC, s.id DESC"))?;
    let rows = stmt.query_map([], submission)?;
    let mut all = rows.collect::<Result<Vec<_>, _>>()?;
    name_plans(conn, &mut all, None)?;
    complete(conn, &mut all, None)?;
    Ok(all)
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Submission> {
    let mut stmt = conn.prepare_cached(&format!("{SELECT} WHERE s.id = ?1"))?;
    let rows = stmt.query_map([id], submission)?;
    let mut one = rows.collect::<Result<Vec<_>, _>>()?;
    name_plans(conn, &mut one, Some(id))?;
    complete(conn, &mut one, Some(id))?;
    one.pop()
        .ok_or_else(|| AppError::not_found("submission", id))
}

/// The part that steps change, as it is stored.
pub(super) fn place(conn: &Connection, id: i64) -> AppResult<Place> {
    conn.query_row("SELECT * FROM submissions WHERE id = ?1", [id], |r| {
        let dates = [
            r.get::<_, Option<String>>("reviews_on")?,
            r.get("decision_from")?,
            r.get("decision_to")?,
        ];
        Ok(Place {
            stage: r.get("stage")?,
            stage_since: r.get("stage_since")?,
            round: r.get("round")?,
            outcome: r.get("outcome")?,
            decision: r.get("decision")?,
            needs: r.get("needs")?,
            due_at: r.get("due_at")?,
            with_coauthor: r.get("with_coauthor")?,
            noted_at: r.get("noted_at")?,
            look_on: r.get("look_on")?,
            wrote_editor_on: r.get("wrote_editor_on")?,
            reviews_in: r.get("reviews_in")?,
            reviews_of: r.get("reviews_of")?,
            venue_dates: dates.into_iter().flatten().collect(),
        })
    })
    .map_err(|e| match e {
        rusqlite::Error::QueryReturnedNoRows => AppError::not_found("submission", id),
        other => other.into(),
    })
}

/// What became of it, the last first. A deadline is told by the hours of here:
/// its words were written wherever the user was then.
pub fn events(conn: &Connection, id: i64) -> AppResult<Vec<SubmissionEvent>> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, date, what, detail, decision, due_at FROM submission_events
          WHERE submission_id = ?1 ORDER BY date DESC, id DESC",
    )?;
    let rows = stmt.query_map([id], |r| {
        let due_at: Option<i64> = r.get(5)?;
        let detail: String = r.get(3)?;
        Ok(SubmissionEvent {
            id: r.get(0)?,
            date: r.get(1)?,
            what: r.get(2)?,
            detail: due_at.map_or(detail, |at| written(Some(at))),
            decision: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

// ---------------------------------------------------------------------------
// For undo

/// All rows that a change to a submission may touch.
#[derive(Debug, Default)]
pub struct Touched {
    pub tasks: Vec<i64>,
    pub rows: Vec<(&'static str, i64)>,
}

pub fn touched(conn: &Connection, id: i64) -> AppResult<Touched> {
    let ids = |sql: &str| -> AppResult<Vec<i64>> {
        let mut stmt = conn.prepare_cached(sql)?;
        let ids = stmt.query_map([id], |r| r.get(0))?;
        Ok(ids.collect::<Result<_, _>>()?)
    };
    let tasks = "SELECT task_id FROM submissions WHERE id = ?1 AND task_id IS NOT NULL
           UNION SELECT task_id FROM review_points
                  WHERE submission_id = ?1 AND task_id IS NOT NULL";
    let mut rows = vec![("submissions", id)];
    for (table, sql) in [
        (
            "submission_events",
            "SELECT id FROM submission_events WHERE submission_id = ?1",
        ),
        (
            "submission_reviews",
            "SELECT id FROM submission_reviews WHERE submission_id = ?1",
        ),
        (
            "submission_dates",
            "SELECT id FROM submission_dates WHERE submission_id = ?1",
        ),
        (
            "review_points",
            "SELECT id FROM review_points WHERE submission_id = ?1",
        ),
    ] {
        rows.extend(ids(sql)?.into_iter().map(|id| (table, id)));
    }
    Ok(Touched {
        tasks: ids(tasks)?,
        rows,
    })
}
