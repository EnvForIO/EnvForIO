//! Adding, editing and deleting submissions. Each returns nothing or
//! an id; the caller reads the row anew. `today` is EnvForIO's day, `now`
//! Unix ms.

use chrono::NaiveDate;
use rusqlite::{params, Connection, ToSql};
use url::Url;

use super::history::{event, last_decision, new_deadline, sent_on, set_event, SUBMITTED};
use super::noting::check_words;
use super::texts::Texts;
use super::{day, days, noting, own_dates, plan, points, query, reminders, reviews, tasks};
use crate::db::together;
use crate::domain::day::now_timestamp;
use crate::domain::submission::steps::Place;
use crate::domain::submission::venue;
use crate::entity::submission::{NewSubmission, Noted, Step, SubmissionChange};
use crate::errors::{AppError, AppResult};
use crate::service::ideas;
use crate::service::projects;

/// `empty`: the text for when it is.
fn clean(text: &str, empty: &str) -> AppResult<String> {
    match text.trim() {
        "" => Err(AppError::refused(empty)),
        text => Ok(text.to_string()),
    }
}

/// An address for the browser, or none.
fn clean_site(site: &str) -> AppResult<String> {
    let site = site.trim();
    if site.is_empty() {
        return Ok(String::new());
    }
    let site = match site.contains("://") {
        true => site.to_string(),
        false => format!("https://{site}"),
    };
    let is_web = Url::parse(&site).is_ok_and(|url| {
        matches!(url.scheme(), "http" | "https") && url.host_str().is_some_and(|h| h.contains('.'))
    });
    match is_web {
        true => Ok(site),
        false => Err(AppError::refused("error.submission.badSite")),
    }
}

/// A day that has come.
pub(super) fn past_day(text: &str, today: NaiveDate) -> AppResult<String> {
    let day = day(text)?;
    if day > today {
        return Err(AppError::refused("error.submission.dayToCome"));
    }
    Ok(day.to_string())
}

// ---------------------------------------------------------------------------
// Adding

pub fn add(
    conn: &Connection,
    texts: &Texts,
    sent: &NewSubmission,
    today: NaiveDate,
    now: i64,
) -> AppResult<i64> {
    let title = clean(&sent.title, "error.submission.noTitle")?;
    let venue = clean(&sent.venue, "error.submission.noVenue")?;
    let site = clean_site(&sent.site)?;
    let submitted_on = past_day(&sent.submitted_on, today)?;
    if let Some(project) = sent.project_id {
        projects::query::get(conn, project)?;
    }
    let mut idea = sent.idea_id;
    let mut project = sent.project_id;
    if let Some(previous) = sent.previous_id {
        let previous = query::get(conn, previous)?;
        if let Some(next) = previous.next {
            let venue = next.venue;
            return Err(AppError::refused("error.submission.sentOn").with("venue", venue));
        }
        // Sent where it was planned to go: that project is its own.
        let plan = plan::of_papers(conn, Some(previous.id))?.remove(&previous.id);
        let plan = plan.filter(|plan| {
            plan.venue.eq_ignore_ascii_case(&venue) || venue::is_same(&plan.venue, &venue)
        });
        project = project.or(plan.map(|plan| plan.project));
        idea = idea.or(previous.idea.map(|idea| idea.id));
    }
    if let Some(idea) = idea {
        ideas::query::get(conn, idea)?;
    }
    together(conn, || {
        conn.execute(
            "INSERT INTO submissions (title, venue, kind, publisher, number, site, idea_id,
                 project_id, previous_id, author, is_corresponding, submitted_on, stage_since,
                 noted_at, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12, ?13, ?14)",
            params![
                title,
                venue,
                sent.kind,
                sent.publisher.trim(),
                sent.number.trim(),
                site,
                idea,
                project,
                sent.previous_id,
                sent.author,
                sent.is_corresponding,
                submitted_on,
                now,
                now_timestamp()
            ],
        )?;
        let id = conn.last_insert_rowid();
        let look_on = query::place(conn, id)?.usual_look(today);
        set(conn, id, "look_on", &look_on)?;
        let line = event(conn, id, &submitted_on, SUBMITTED, "")?;
        conn.execute(
            "UPDATE submission_events SET noted_at = ?2, look_on = ?3 WHERE id = ?1",
            params![line, now, look_on],
        )?;
        if let Some(previous) = sent.previous_id {
            points::take_over(conn, texts, previous, id)?;
            tasks::close(conn, previous)?;
        }
        enter_halfway(conn, id, sent, today, now)?;
        Ok(id)
    })
}

/// What is known already of a paper that was sent some time ago: its round,
/// its dates, and that the user is at a revision.
fn enter_halfway(
    conn: &Connection,
    id: i64,
    sent: &NewSubmission,
    today: NaiveDate,
    now: i64,
) -> AppResult<()> {
    if sent.round > 0 {
        change(conn, id, &SubmissionChange::Round(sent.round), today)?;
    }
    let (from, to) = sent.decision_on.clone();
    if from.is_some() || to.is_some() {
        change(conn, id, &SubmissionChange::DecisionOn(from, to), today)?;
    }
    for date in &sent.dates {
        own_dates::add(conn, id, date, today)?;
    }
    if sent.to_revise {
        let asked = Noted {
            step: Step::RevisionAsked {
                due_at: None, // the open date is taken over
                decision: String::new(),
            },
            since: None,
            look_on: None,
        };
        noting::note(conn, id, &asked, today, now)?;
    }
    reminders::just_written(conn, id, today, now)
}

// ---------------------------------------------------------------------------
// Editing

pub(super) fn set(conn: &Connection, id: i64, column: &str, value: &dyn ToSql) -> AppResult<()> {
    let sql = format!("UPDATE submissions SET {column} = ?2 WHERE id = ?1");
    conn.execute(&sql, params![id, value])?;
    Ok(())
}

/// The paper is of another idea: what the user did to its plans was about the
/// one before.
pub(super) fn set_idea(conn: &Connection, id: i64, idea: Option<i64>) -> AppResult<()> {
    conn.execute(
        "UPDATE submissions SET idea_id = ?2, is_plan_deleted = 0
          WHERE id = ?1 AND idea_id IS NOT ?2",
        params![id, idea],
    )?;
    Ok(())
}

/// Unix ms within the years that a date picker offers.
pub(super) fn check_time(at: Option<i64>) -> AppResult<()> {
    let years = 946_684_800_000..4_102_444_800_000; // 2000 to 2100
    match at.is_none_or(|at| years.contains(&at)) {
        true => Ok(()),
        false => Err(AppError::fault("not a date")),
    }
}

fn check_max(max: Option<f64>) -> AppResult<()> {
    match max.is_none_or(|max| max.is_finite() && max > 0.0) {
        true => Ok(()),
        false => Err(AppError::refused("error.submission.maxTooLow")),
    }
}

/// A score and what it is out of.
pub(super) fn check_score(score: Option<f64>, max: Option<f64>) -> AppResult<()> {
    check_max(max)?;
    if score.is_some_and(|score| !score.is_finite()) {
        return Err(AppError::refused("error.submission.notAScore"));
    }
    match score.zip(max).is_none_or(|(score, max)| score <= max) {
        true => Ok(()),
        false => Err(AppError::refused("error.submission.scoreTooHigh")),
    }
}

pub fn change(
    conn: &Connection,
    id: i64,
    change: &SubmissionChange,
    today: NaiveDate,
) -> AppResult<()> {
    let at = query::place(conn, id)?; // or an error: it is gone
    use SubmissionChange as C;
    together(conn, || match change {
        C::Round(round) => {
            if *round > 99 {
                return Err(AppError::fault("a round above 99"));
            }
            set(conn, id, "round", round)
        }
        C::Decision(words) => {
            let words = words.trim();
            check_words(words)?;
            set(conn, id, "decision", &words)?;
            match last_decision(conn, id)? {
                Some(event) => set_event(conn, event.id, &event.date, words),
                None => Ok(()), // none was noted, only what it was
            }
        }
        C::Title(title) => set(
            conn,
            id,
            "title",
            &clean(title, "error.submission.noTitle")?,
        ),
        C::Venue(venue) => {
            let venue = clean(venue, "error.submission.noVenue")?;
            tasks::rename(conn, id, &venue)?;
            set(conn, id, "venue", &venue)
        }
        C::Kind(kind) => set(conn, id, "kind", kind),
        C::Publisher(publisher) => set(conn, id, "publisher", &publisher.trim()),
        C::Number(number) => set(conn, id, "number", &number.trim()),
        C::Site(site) => set(conn, id, "site", &clean_site(site)?),
        C::Idea(idea) => {
            if let Some(idea) = idea {
                ideas::query::get(conn, *idea)?;
            }
            set_idea(conn, id, *idea)
        }
        C::Author(author) => set(conn, id, "author", author),
        C::Corresponding(is) => set(conn, id, "is_corresponding", is),
        C::SubmittedOn(on) => sent_on(conn, id, &past_day(on, today)?),
        C::DueAt(due_at) => {
            check_time(*due_at)?;
            if *due_at == at.due_at {
                return Ok(());
            }
            set(conn, id, "due_at", due_at)?;
            let to = Place {
                due_at: *due_at,
                ..at.clone()
            };
            tasks::follow(conn, id, &at, &to)?;
            new_deadline(conn, id, &at, *due_at, &today.to_string())
        }
        C::ReviewsOn(on) => {
            set(conn, id, "reviews_on", &days(on.as_deref())?)?;
            look_by_venue(conn, id, &at, today)
        }
        C::DecisionOn(from, to) => {
            let (from, to) = (days(from.as_deref())?, days(to.as_deref())?);
            if to.is_some() && to < from || from.is_none() && to.is_some() {
                return Err(AppError::refused("error.submission.daysTurned"));
            }
            set(conn, id, "decision_from", &from)?;
            set(
                conn,
                id,
                "decision_to",
                &to.filter(|to| Some(to) != from.as_ref()),
            )?;
            look_by_venue(conn, id, &at, today)
        }
        C::ReviewCount(so_far, of) => {
            if so_far.zip(*of).is_some_and(|(so_far, of)| so_far > of) {
                return Err(AppError::refused("error.submission.tooManyReviews"));
            }
            set(conn, id, "reviews_in", so_far)?;
            set(conn, id, "reviews_of", of)
        }
        C::ScoreMax(max) => {
            check_max(*max)?;
            reviews::check_known(conn, id, *max)?;
            set(conn, id, "score_max", max)
        }
        C::Overall(score, max) => {
            check_score(*score, *max)?;
            set(conn, id, "overall", score)?;
            set(conn, id, "overall_max", max)
        }
        C::Note(note) => set(conn, id, "note", note),
    })
}

/// The venue's days have changed from those in `at`. The day to look again
/// gives way to one that comes before it, and is back when there is none.
fn look_by_venue(conn: &Connection, id: i64, at: &Place, today: NaiveDate) -> AppResult<()> {
    let to = query::place(conn, id)?;
    let now = today.to_string();
    let ahead = |place: &Place| {
        let days = place.venue_dates.iter().filter(|day| **day >= now);
        days.min().cloned()
    };
    let look_on = match (ahead(&to), &to.look_on) {
        (Some(day), Some(look)) if day <= *look => None,
        (None, None) if ahead(at).is_some() => to.usual_look(today),
        _ => return Ok(()),
    };
    // Also what the last look says: a later step may be deleted.
    conn.execute(
        "UPDATE submission_events SET look_on = ?2 WHERE id =
            (SELECT max(id) FROM submission_events WHERE submission_id = ?1
                AND what NOT IN ('Coauthor', 'DueAt', 'ScoreChanged'))",
        params![id, look_on],
    )?;
    set(conn, id, "look_on", &look_on)
}

/// Deletes it with its history, reviews and points, and the open task of
/// its reply.
pub fn delete(conn: &Connection, id: i64, task: Option<i64>) -> AppResult<()> {
    if let Some(task) = task {
        crate::service::tasks::mutation::delete(conn, task)?;
    }
    let held = plan::held_by_paper(conn, id)?;
    if conn.execute("DELETE FROM submissions WHERE id = ?1", [id])? == 0 {
        return Err(AppError::not_found("submission", id));
    }
    // Its steps went with it, and so do its plans.
    for (idea, project) in held {
        plan::let_go(conn, idea, project)?;
    }
    Ok(())
}
