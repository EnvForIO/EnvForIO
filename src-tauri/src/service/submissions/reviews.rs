//! Reviews: who, the scores, and the words, which are in `texts`. An edited
//! text gets a new key, so that undo finds the old one.

use chrono::NaiveDate;
use rusqlite::{params, Connection, Row};

use super::history::{event, last_event};
use super::mutation::check_score;
use super::noting::check_words;
use super::texts::{new_key, Texts};
use super::{points, query};
use crate::db::together;
use crate::entity::submission::{FoundReview, Review, ReviewChange, ReviewDraft, Reviews};
use crate::errors::{AppError, AppResult};

const SCORE_CHANGED: &str = "ScoreChanged"; // beside the steps' names
const COLUMNS: &str =
    "id, round, reviewer, score, score_before, confidence, confidence_max, key, submission_id,
     is_meta, recommendation";

struct Stored {
    review: Review,
    key: String,
    submission: i64,
}

fn stored(r: &Row) -> rusqlite::Result<Stored> {
    Ok(Stored {
        review: Review {
            id: r.get(0)?,
            round: r.get(1)?,
            reviewer: r.get(2)?,
            is_meta: r.get(9)?,
            recommendation: r.get(10)?,
            score: r.get(3)?,
            score_before: r.get(4)?,
            confidence: r.get(5)?,
            confidence_max: r.get(6)?,
            text: None,
        },
        key: r.get(7)?,
        submission: r.get(8)?,
    })
}

fn get_stored(conn: &Connection, id: i64) -> AppResult<Stored> {
    let sql = format!("SELECT {COLUMNS} FROM submission_reviews WHERE id = ?1");
    conn.query_row(&sql, [id], stored).map_err(|e| match e {
        rusqlite::Error::QueryReturnedNoRows => AppError::not_found("review", id),
        other => other.into(),
    })
}

/// The submission a review is of.
pub fn submission_of(conn: &Connection, id: i64) -> AppResult<i64> {
    Ok(get_stored(conn, id)?.submission)
}

fn with_text(texts: &Texts, stored: Stored) -> AppResult<Review> {
    let mut found = texts.get(std::slice::from_ref(&stored.key))?;
    Ok(Review {
        text: found.remove(&stored.key),
        ..stored.review
    })
}

pub fn get(conn: &Connection, texts: &Texts, id: i64) -> AppResult<Review> {
    with_text(texts, get_stored(conn, id)?)
}

/// The rows, in their order, without the words.
pub fn rows(conn: &Connection, submission: i64) -> AppResult<Vec<Review>> {
    let rows = all_stored(conn, submission)?;
    Ok(rows.into_iter().map(|stored| stored.review).collect())
}

fn all_stored(conn: &Connection, submission: i64) -> AppResult<Vec<Stored>> {
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT {COLUMNS} FROM submission_reviews WHERE submission_id = ?1
          ORDER BY round, sort_order, id"
    ))?;
    let rows = stmt.query_map([submission], stored)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// The reviews and the points of a submission.
pub fn list(conn: &Connection, texts: &Texts, submission: i64) -> AppResult<Reviews> {
    query::place(conn, submission)?; // or an error: it is gone
    let stored = all_stored(conn, submission)?;
    let keys: Vec<String> = stored.iter().map(|s| s.key.clone()).collect();
    let mut found = texts.get(&keys)?;
    let reviews = stored.into_iter().map(|s| Review {
        text: found.remove(&s.key),
        ..s.review
    });
    Ok(Reviews {
        reviews: reviews.collect(),
        points: points::list(conn, texts, submission)?,
    })
}

/// Keeps checked drafts as reviews of the current round.
pub fn add(
    conn: &Connection,
    texts: &Texts,
    submission: i64,
    drafts: &[ReviewDraft],
    now: i64,
) -> AppResult<()> {
    let round = query::place(conn, submission)?.round;
    let known = query::get(conn, submission)?;
    let max = |is_meta: bool, known: Option<f64>| {
        let same = drafts.iter().filter(|d| d.is_meta == is_meta);
        same.filter_map(|d| d.score_max).reduce(f64::max).or(known)
    };
    // All reviewers of a venue score on one scale; a chair's can be another.
    let score_max = max(false, known.score_max);
    let overall_max = max(true, known.overall_max);
    for draft in drafts {
        let max = if draft.is_meta {
            overall_max
        } else {
            score_max
        };
        check_score(draft.score, max)?;
        check_score(draft.confidence, draft.confidence_max)?;
        check_words(draft.recommendation.trim())?;
    }
    check_known(conn, submission, score_max)?;
    let mut keyed = Vec::new();
    for draft in drafts {
        keyed.push((new_key(conn)?, draft.text.as_str()));
    }
    // First the words: a row without them would look like a deleted text.
    texts.put(&keyed)?;
    together(conn, || {
        let already: usize = conn.query_row(
            "SELECT count(*) FROM submission_reviews WHERE submission_id = ?1 AND round = ?2
                AND NOT is_meta",
            params![submission, round],
            |r| r.get::<_, i64>(0).map(|n| usize::try_from(n).unwrap_or(0)),
        )?;
        // When it was added and never changed: undo knows a review by it.
        let last: i64 = conn.query_row(
            "SELECT coalesce(max(sort_order), 0) FROM submission_reviews",
            [],
            |r| r.get::<_, f64>(0).map(|n| n as i64),
        )?;
        let first = now.max(last + 1);
        for (i, (draft, (key, _))) in (0i64..).zip(drafts.iter().zip(&keyed)) {
            let before = &drafts[..usize::try_from(i).unwrap_or(0)];
            let reviewers = before.iter().filter(|d| !d.is_meta).count();
            let reviewer = match draft.reviewer.trim() {
                "" if draft.is_meta => "Meta review".to_string(),
                "" => format!("Reviewer {}", already + reviewers + 1),
                name => name.to_string(),
            };
            conn.execute(
                "INSERT INTO submission_reviews (submission_id, key, round, reviewer, score,
                     confidence, confidence_max, sort_order, is_meta, recommendation)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    submission,
                    key,
                    round,
                    reviewer,
                    draft.score,
                    draft.confidence,
                    draft.confidence_max,
                    (first + i) as f64,
                    draft.is_meta,
                    draft.recommendation.trim()
                ],
            )?;
        }
        conn.execute(
            "UPDATE submissions SET score_max = ?2 WHERE id = ?1",
            params![submission, score_max],
        )?;
        let overall = drafts.iter().filter(|d| d.is_meta).find_map(|d| d.score);
        if let Some(overall) = overall {
            set_overall(conn, submission, Some(overall), overall_max)?;
        }
        Ok(())
    })
}

fn set_overall(
    conn: &Connection,
    submission: i64,
    score: Option<f64>,
    max: Option<f64>,
) -> AppResult<()> {
    conn.execute(
        "UPDATE submissions SET overall = ?2, overall_max = ?3 WHERE id = ?1",
        params![submission, score, max],
    )?;
    Ok(())
}

/// No reviewer has given more than `max`.
pub(super) fn check_known(conn: &Connection, submission: i64, max: Option<f64>) -> AppResult<()> {
    let highest: Option<f64> = conn.query_row(
        "SELECT max(max(score, coalesce(score_before, score))) FROM submission_reviews
          WHERE submission_id = ?1 AND NOT is_meta",
        [submission],
        |r| r.get(0),
    )?;
    match highest.zip(max) {
        Some((highest, max)) if highest > max => Err(AppError::invalid(format!(
            "a reviewer has given {highest}, so the highest score cannot be {max}"
        ))),
        _ => Ok(()),
    }
}

/// Keeps a pasted text: new reviews, and what it says of those there already.
/// All of it or nothing.
pub fn keep(
    conn: &Connection,
    texts: &Texts,
    submission: i64,
    added: &[ReviewDraft],
    found: &[FoundReview],
    today: NaiveDate,
    now: i64,
) -> AppResult<()> {
    for found in found {
        if submission_of(conn, found.review)? != submission {
            return Err(AppError::invalid("that review is of another submission"));
        }
    }
    together(conn, || {
        // The new ones first: they may say what the scores are out of.
        if !added.is_empty() {
            add(conn, texts, submission, added, now)?;
        }
        for found in found {
            for one in &found.changes {
                change(conn, texts, found.review, one, today)?;
            }
        }
        Ok(())
    })
}

/// The score a reviewer gave first, once there is another. Back at that one,
/// there was no change.
fn before(old: Option<f64>, first: Option<f64>, new: Option<f64>) -> Option<f64> {
    first
        .or(old)
        .filter(|before| new.is_some_and(|new| new != *before))
}

pub fn change(
    conn: &Connection,
    texts: &Texts,
    id: i64,
    change: &ReviewChange,
    today: NaiveDate,
) -> AppResult<()> {
    let old = get_stored(conn, id)?;
    match change {
        ReviewChange::Reviewer(name) => {
            let name = name.trim();
            if name.is_empty() {
                return Err(AppError::invalid("the reviewer needs a name"));
            }
            conn.execute(
                "UPDATE submission_reviews SET reviewer = ?2 WHERE id = ?1",
                params![id, name],
            )?;
        }
        ReviewChange::Recommendation(words) => {
            check_words(words.trim())?;
            conn.execute(
                "UPDATE submission_reviews SET recommendation = ?2 WHERE id = ?1",
                params![id, words.trim()],
            )?;
        }
        ReviewChange::Score(score) => {
            let of = query::get(conn, old.submission)?;
            let is_meta = old.review.is_meta;
            let max = if is_meta {
                of.overall_max
            } else {
                of.score_max
            };
            check_score(*score, max)?;
            let before = before(old.review.score, old.review.score_before, *score);
            conn.execute(
                "UPDATE submission_reviews SET score = ?2, score_before = ?3 WHERE id = ?1",
                params![id, score, before],
            )?;
            if is_meta {
                set_overall(conn, old.submission, *score, max)?;
            }
            if let (Some(from), Some(to)) = (old.review.score, *score) {
                if from != to {
                    let who = &old.review.reviewer;
                    score_event(conn, old.submission, &today.to_string(), who, from, to)?;
                }
            }
        }
        ReviewChange::Confidence(confidence, max) => {
            check_score(*confidence, *max)?;
            conn.execute(
                "UPDATE submission_reviews SET confidence = ?2, confidence_max = ?3 WHERE id = ?1",
                params![id, confidence, max],
            )?;
        }
        ReviewChange::Text(text) => {
            let known = texts.get(std::slice::from_ref(&old.key))?;
            if known.get(&old.key) == Some(text) {
                return Ok(());
            }
            let key = new_key(conn)?;
            texts.put(&[(key.clone(), text)])?;
            conn.execute(
                "UPDATE submission_reviews SET key = ?2 WHERE id = ?1",
                params![id, key],
            )?;
        }
    }
    Ok(())
}

/// Several tries on one day are one line of the history: "Reviewer 2: 4 to 5".
fn score_event(
    conn: &Connection,
    submission: i64,
    today: &str,
    who: &str,
    from: f64,
    to: f64,
) -> AppResult<()> {
    let last = last_event(conn, submission)?;
    if let Some(last) = last.filter(|e| e.what == SCORE_CHANGED && e.date == today) {
        let first = last
            .detail
            .strip_prefix(&format!("{who}: "))
            .and_then(|scores| scores.strip_suffix(&format!(" to {from}")));
        if let Some(first) = first.filter(|first| *first != to.to_string()) {
            conn.execute(
                "UPDATE submission_events SET detail = ?2 WHERE id = ?1",
                params![last.id, format!("{who}: {first} to {to}")],
            )?;
            return Ok(());
        }
    }
    let detail = format!("{who}: {from} to {to}");
    event(conn, submission, today, SCORE_CHANGED, &detail).map(|_| ())
}

/// Its points stay.
pub fn delete(conn: &Connection, id: i64) -> AppResult<()> {
    if conn.execute("DELETE FROM submission_reviews WHERE id = ?1", [id])? == 0 {
        return Err(AppError::not_found("review", id));
    }
    Ok(())
}

/// Forgets the words of a submission's reviews and the passages of its
/// points: the rows get keys that no text has.
pub fn delete_texts(conn: &Connection, submission: i64) -> AppResult<()> {
    query::place(conn, submission)?;
    together(conn, || {
        for table in ["submission_reviews", "review_points"] {
            conn.execute(
                &format!(
                    "UPDATE {table} SET key = lower(hex(randomblob(16))) WHERE submission_id = ?1"
                ),
                [submission],
            )?;
        }
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::before;

    #[test]
    fn the_first_score_is_kept_beside_the_new_one() {
        assert_eq!(before(Some(4.0), None, Some(5.0)), Some(4.0));
        assert_eq!(before(Some(5.0), Some(4.0), Some(6.0)), Some(4.0));
        assert_eq!(before(Some(5.0), Some(4.0), Some(4.0)), None);
        assert_eq!(before(None, None, Some(5.0)), None);
        assert_eq!(before(Some(4.0), None, None), None);
    }
}
