//! The points to answer: the user's words, a passage of a review (in
//! `texts`), a reply, and what goes with it: a run, a subtask, another point.

use rusqlite::{params, Connection, Row};

use super::texts::{new_key, Texts};
use super::{query, reviews, tasks};
use crate::db::together;
use crate::entity::submission::{NewPoint, PointChange, PointRun, PointState, ReviewPoint};
use crate::errors::{AppError, AppResult};
use crate::service::machines::records;
use crate::service::tasks::mutation as task_mutation;

struct Stored {
    point: ReviewPoint,
    key: String,
    submission: i64,
}

fn select(which: &str) -> String {
    format!(
        "SELECT p.id, p.review_id, p.title, {} AS state, p.reply, p.same_as, j.id,
                iif(j.aim = '', j.name, j.aim), j.result, p.task_id, p.key, p.submission_id,
                p.from_venue
           FROM review_points p LEFT JOIN tasks t ON t.id = p.task_id
           LEFT JOIN jobs j ON j.id = p.job_id
          WHERE {which} ORDER BY p.sort_order, p.id",
        tasks::STATE
    )
}

fn stored(r: &Row) -> rusqlite::Result<Stored> {
    let run = match r.get(6)? {
        Some(id) => Some(PointRun {
            id,
            title: r.get(7)?,
            result: r.get(8)?,
        }),
        None => None,
    };
    Ok(Stored {
        point: ReviewPoint {
            id: r.get(0)?,
            review_id: r.get(1)?,
            title: r.get(2)?,
            quote: None,
            state: r.get(3)?,
            reply: r.get(4)?,
            same_as: r.get(5)?,
            from: r.get(12)?,
            run,
            task_id: r.get(9)?,
        },
        key: r.get(10)?,
        submission: r.get(11)?,
    })
}

fn all_stored(conn: &Connection, submission: i64) -> AppResult<Vec<Stored>> {
    let mut stmt = conn.prepare_cached(&select("p.submission_id = ?1"))?;
    let rows = stmt.query_map([submission], stored)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn get_stored(conn: &Connection, id: i64) -> AppResult<Stored> {
    let mut stmt = conn.prepare_cached(&select("p.id = ?1"))?;
    stmt.query_row([id], stored).map_err(|e| match e {
        rusqlite::Error::QueryReturnedNoRows => AppError::not_found("point", id),
        other => other.into(),
    })
}

/// The submission a point is of.
pub fn submission_of(conn: &Connection, id: i64) -> AppResult<i64> {
    Ok(get_stored(conn, id)?.submission)
}

fn with_quotes(texts: &Texts, stored: Vec<Stored>) -> AppResult<Vec<ReviewPoint>> {
    let keys: Vec<String> = stored.iter().map(|s| s.key.clone()).collect();
    let mut found = texts.get(&keys)?;
    let points = stored.into_iter().map(|s| ReviewPoint {
        quote: found.remove(&s.key),
        ..s.point
    });
    Ok(points.collect())
}

pub fn list(conn: &Connection, texts: &Texts, submission: i64) -> AppResult<Vec<ReviewPoint>> {
    with_quotes(texts, all_stored(conn, submission)?)
}

/// The rows, in their order, without the passages.
pub fn rows(conn: &Connection, submission: i64) -> AppResult<Vec<ReviewPoint>> {
    let rows = all_stored(conn, submission)?;
    Ok(rows.into_iter().map(|stored| stored.point).collect())
}

pub fn get(conn: &Connection, texts: &Texts, id: i64) -> AppResult<ReviewPoint> {
    let mut one = with_quotes(texts, vec![get_stored(conn, id)?])?;
    one.pop().ok_or_else(|| AppError::not_found("point", id))
}

fn insert(conn: &Connection, submission: i64, key: &str, point: &ReviewPoint) -> AppResult<i64> {
    conn.execute(
        "INSERT INTO review_points (submission_id, review_id, key, title, reply, state, from_venue,
                                    job_id, sort_order)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8,
             (SELECT coalesce(max(sort_order), 0) + 1 FROM review_points WHERE submission_id = ?1))",
        params![
            submission,
            point.review_id,
            key,
            point.title,
            point.reply,
            point.state,
            point.from,
            point.run.as_ref().map(|run| run.id)
        ],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn add(conn: &Connection, texts: &Texts, new: &NewPoint) -> AppResult<i64> {
    let (title, quote) = (new.title.trim(), new.quote.trim());
    if title.is_empty() && quote.is_empty() {
        return Err(AppError::invalid("the point is empty"));
    }
    query::place(conn, new.submission_id)?;
    if let Some(review) = new.review_id {
        if reviews::submission_of(conn, review)? != new.submission_id {
            return Err(AppError::invalid("that review is of another submission"));
        }
    }
    let key = new_key(conn)?;
    if !quote.is_empty() {
        texts.put(&[(key.clone(), quote)])?;
    }
    let point = ReviewPoint {
        id: 0,
        review_id: new.review_id,
        title: title.into(),
        quote: None,
        state: PointState::ToDo,
        reply: String::new(),
        same_as: None,
        from: None,
        run: None,
        task_id: None,
    };
    insert(conn, new.submission_id, &key, &point)
}

/// The points still open at the last venue go along to the next, as copies:
/// words, passage, reply, run and where they are from. The reviews stay where
/// they were given. One that had its answer in a finished point, which stays
/// behind, takes that answer along.
pub(super) fn take_over(conn: &Connection, texts: &Texts, from: i64, to: i64) -> AppResult<()> {
    let venue = query::get(conn, from)?.venue;
    let is_open = |s: &Stored| s.point.state == PointState::ToDo;
    let (open, finished): (Vec<Stored>, _) = all_stored(conn, from)?.into_iter().partition(is_open);
    let keys: Vec<String> = open.iter().map(|s| s.key.clone()).collect();
    let quotes = texts.get(&keys)?;
    let mut copies = Vec::new(); // (old id, new id)
    let mut keyed = Vec::new();
    for old in &open {
        let key = new_key(conn)?;
        let mut copy = ReviewPoint {
            review_id: None,
            from: old.point.from.clone().or_else(|| Some(venue.clone())),
            ..old.point.clone()
        };
        let answer = finished
            .iter()
            .find(|f| Some(f.point.id) == old.point.same_as);
        if let Some(answer) = answer {
            copy.state = answer.point.state;
            if copy.reply.trim().is_empty() {
                copy.reply.clone_from(&answer.point.reply);
            }
        }
        copies.push((old.point.id, insert(conn, to, &key, &copy)?));
        if let Some(quote) = quotes.get(&old.key) {
            keyed.push((key, quote.as_str()));
        }
    }
    for old in &open {
        let new_id = |id: i64| copies.iter().find(|(old, _)| *old == id).map(|c| c.1);
        if let (Some(id), Some(same)) = (new_id(old.point.id), old.point.same_as.and_then(new_id)) {
            conn.execute(
                "UPDATE review_points SET same_as = ?2 WHERE id = ?1",
                params![id, same],
            )?;
        }
    }
    texts.put(&keyed)
}

// ---------------------------------------------------------------------------
// Changing

fn set(conn: &Connection, id: i64, column: &str, value: &dyn rusqlite::ToSql) -> AppResult<()> {
    let sql = format!("UPDATE review_points SET {column} = ?2 WHERE id = ?1");
    conn.execute(&sql, params![id, value])?;
    Ok(())
}

/// What the point's subtask is called. Never the passage: tasks are in the
/// backups.
fn task_title(conn: &Connection, of: &Stored) -> AppResult<String> {
    if !of.point.title.is_empty() {
        return Ok(of.point.title.clone());
    }
    let all = all_stored(conn, of.submission)?;
    let same_review: Vec<i64> = all
        .iter()
        .filter(|s| s.point.review_id == of.point.review_id)
        .map(|s| s.point.id)
        .collect();
    let n = 1 + same_review
        .iter()
        .position(|id| *id == of.point.id)
        .unwrap_or(0);
    Ok(match of.point.review_id {
        Some(review) => {
            let sql = "SELECT reviewer FROM submission_reviews WHERE id = ?1";
            let who: String = conn.query_row(sql, [review], |r| r.get(0))?;
            format!("{who}, point {n}")
        }
        None => format!("Point {n}"),
    })
}

/// `AsTask(false)` deletes a task, which the caller does (`tasks::to_take`):
/// undo has to know of it.
/// `texts` is needed for a passage only.
pub fn change(
    conn: &Connection,
    texts: Option<&Texts>,
    id: i64,
    change: &PointChange,
) -> AppResult<()> {
    let old = get_stored(conn, id)?;
    together(conn, || match change {
        PointChange::Title(title) => {
            let called = task_title(conn, &old)?;
            set(conn, id, "title", &title.trim())?;
            if let Some(task) = old.point.task_id {
                let new = task_title(conn, &get_stored(conn, id)?)?;
                // Not when the user named the task otherwise.
                conn.execute(
                    "UPDATE tasks SET title = ?2 WHERE id = ?1 AND title = ?3",
                    params![task, new, called],
                )?;
            }
            Ok(())
        }
        PointChange::Quote(quote) => {
            let quote = quote.trim();
            if quote.is_empty() && old.point.title.is_empty() {
                return Err(AppError::invalid("the point is empty"));
            }
            // Under a new key, as an edited review: undo finds the old one.
            let key = new_key(conn)?;
            if let Some(texts) = texts.filter(|_| !quote.is_empty()) {
                texts.put(&[(key.clone(), quote)])?;
            }
            set(conn, id, "key", &key)
        }
        PointChange::State(state) => {
            set(conn, id, "state", state)?;
            let is_done = *state != PointState::ToDo;
            match old.point.task_id {
                Some(task) if is_done != (old.point.state != PointState::ToDo) => {
                    task_mutation::set_done(conn, task, is_done).map(|_| ())
                }
                _ => Ok(()),
            }
        }
        PointChange::Reply(reply) => set(conn, id, "reply", reply),
        PointChange::SameAs(other) => same_as(conn, &old, *other),
        PointChange::Run(run) => {
            if let Some(run) = run {
                records::get(conn, *run)?;
            }
            set(conn, id, "job_id", run)
        }
        PointChange::AsTask(true) if old.point.task_id.is_none() => {
            let title = task_title(conn, &old)?;
            tasks::add(conn, old.submission, id, &title, old.point.state)
        }
        PointChange::AsTask(_) => Ok(()),
    })
}

/// Answered with another point. That one has an answer of its own: those
/// that pointed here, and a chain behind `other`, go to the last one.
fn same_as(conn: &Connection, old: &Stored, other: Option<i64>) -> AppResult<()> {
    let Some(other) = other else {
        return set(conn, old.point.id, "same_as", &None::<i64>);
    };
    let other = get_stored(conn, other)?;
    if other.submission != old.submission {
        return Err(AppError::invalid("that point is of another submission"));
    }
    let answer = other.point.same_as.unwrap_or(other.point.id);
    if answer == old.point.id {
        return Err(AppError::invalid("the two points refer to each other"));
    }
    conn.execute(
        "UPDATE review_points SET same_as = ?2 WHERE id = ?1 OR same_as = ?1",
        params![old.point.id, answer],
    )?;
    Ok(())
}

/// Deletes a point and its subtask.
pub fn delete(conn: &Connection, id: i64, task: Option<i64>) -> AppResult<()> {
    if let Some(task) = task {
        task_mutation::delete(conn, task)?;
    }
    if conn.execute("DELETE FROM review_points WHERE id = ?1", [id])? == 0 {
        return Err(AppError::not_found("point", id));
    }
    Ok(())
}

/// Puts the points in this order; those not named come after them.
pub fn reorder(conn: &Connection, submission: i64, ids: &[i64]) -> AppResult<()> {
    let known: Vec<i64> = rows(conn, submission)?.iter().map(|p| p.id).collect();
    if let Some(id) = ids.iter().find(|id| !known.contains(id)) {
        return Err(AppError::not_found("point", *id));
    }
    let rest = known.iter().filter(|id| !ids.contains(id));
    together(conn, || {
        for (n, id) in (1..).zip(ids.iter().chain(rest)) {
            set(conn, *id, "sort_order", &f64::from(n))?;
        }
        Ok(())
    })
}
