//! The week's note for the group meeting: what the runs of the week showed,
//! what was done and read, what is open and due. Collected here from the
//! database, written by `domain::notes::week_draft`, put in the notes folder
//! by `api::week_note`.
//!
//! What was written into a week's note is remembered in `settings`, so that
//! only what is new since can be offered for it.

mod collect;

pub use collect::ran;

use std::collections::HashSet;

use chrono::NaiveDate;
use rusqlite::Connection;

use super::settings::{get, put};
use crate::domain::notes::week::Week;
use crate::domain::notes::week_draft::{count, keys, Section};
use crate::errors::AppResult;

/// Everything there is to say of `week`; `today` is what "due next" is after.
pub fn sections(conn: &Connection, week: Week, today: NaiveDate) -> AppResult<Vec<Section>> {
    let mut all = vec![
        collect::runs(conn, week)?,
        collect::unanswered(conn, week)?,
        collect::done(conn, week)?,
        collect::papers(conn, week)?,
    ];
    // Of a week that is over and had nothing in it there is nothing to tell.
    if today <= week.last || count(&all) > 0 {
        all.push(collect::questions(conn, week)?);
        all.push(collect::due(conn, week, today)?);
    }
    Ok(all)
}

fn setting(week: Week) -> String {
    format!("week_note {}", week.name())
}

/// The keys of the lines written into the week's note so far.
pub fn known(conn: &Connection, week: Week) -> AppResult<HashSet<String>> {
    let saved = get(conn, &setting(week))?;
    Ok(saved
        .and_then(|json| serde_json::from_str(&json).ok())
        .unwrap_or_default())
}

/// `sections` are in the note now. `anew`: it had nothing before.
pub fn remember(conn: &Connection, week: Week, sections: &[Section], anew: bool) -> AppResult<()> {
    let mut all = match anew {
        true => HashSet::new(),
        false => known(conn, week)?,
    };
    all.extend(keys(sections).map(String::from));
    let mut all: Vec<_> = all.into_iter().collect();
    all.sort_unstable();
    put(conn, &setting(week), &serde_json::json!(all).to_string())
}

#[cfg(test)]
mod tests;
