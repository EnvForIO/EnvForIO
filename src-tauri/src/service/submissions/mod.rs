//! Submissions: papers at venues, their reviews and the points to answer.
//!
//! - `query.rs`     reading them; `mutation.rs` adding and editing
//! - `noting.rs`    taking a step; `history.rs` the lines of the steps;
//!   `again.rs` what is left when one is deleted
//! - `own_dates.rs` dates the user adds
//! - `reviews.rs`   reviews and scores; `points.rs` the points
//! - `texts.rs`     the words of reviews, in a file of their own;
//!   `aside.rs` a damaged one
//! - `tasks.rs`     "Reply to reviews, AAMAS 2027" and its subtasks
//! - `plan.rs`     which papers are planned for where, and what that does to
//!   their ideas; `planning.rs` making a plan
//! - `venues.rs`    kind and publisher from a venue's name
//! - `projects.rs`  the projects whose paper is sent
//! - `news.rs`      what My Day has to say; `reminders.rs` what Windows has
//!
//! The words of a review are confidential. They are never in the main
//! database, a backup, a log line, an error or the title of a task.
//!
//! Lock order: database, undo, texts.

pub mod again;
pub mod aside;
pub mod history;
pub mod mutation;
pub mod news;
pub mod noting;
pub mod own_dates;
pub mod plan;
pub mod planning;
pub mod points;
pub mod projects;
pub mod query;
pub mod reminders;
pub mod reviews;
pub mod tasks;
pub mod texts;
pub mod venues;

#[cfg(test)]
mod tests;

use chrono::{DateTime, Local, NaiveDate, NaiveDateTime};

use crate::domain::submission::dates;
use crate::errors::{AppError, AppResult};

/// A real day, written as the database sorts it.
fn day(text: &str) -> AppResult<NaiveDate> {
    NaiveDate::parse_from_str(text.trim(), "%Y-%m-%d")
        .map_err(|_| AppError::invalid(format!("not a date: {text}")))
}

fn days(text: Option<&str>) -> AppResult<Option<String>> {
    text.map(|text| day(text).map(|day| day.to_string()))
        .transpose()
}

fn local(ms: i64) -> Option<NaiveDateTime> {
    let utc = DateTime::from_timestamp_millis(ms)?;
    Some(utc.with_timezone(&Local).naive_local())
}

/// The day to finish on for a deadline in Unix ms.
fn finish_on(due_at: Option<i64>) -> Option<String> {
    Some(dates::finish_on(local(due_at?)?).to_string())
}
