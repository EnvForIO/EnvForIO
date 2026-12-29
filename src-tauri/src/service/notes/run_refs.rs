//! Links from notes to runs: `[[run:20261227-091500-000-4711|72.9]]`, by when
//! the run started (UTC) and its process number. Both are written once and
//! never change; the time alone could be that of two runs started together.
//!
//! The link shows the number of the result that was typed, else the run's
//! title.

use std::collections::HashMap;

use chrono::{DateTime, Local, TimeZone};
use rusqlite::Connection;

use super::refs;
use crate::domain::day::{month_day, written_to_stay};
use crate::domain::notes::number::{has, meant};
use crate::entity::job::JobRecord;
use crate::entity::note::{LinkKind, LinkSuggestion, LinkTarget};
use crate::errors::AppResult;
use crate::service::machines::records;

fn key(started_at: i64, pid: u32) -> String {
    let at = DateTime::from_timestamp_millis(started_at).unwrap_or_default();
    format!("{}-{pid}", at.format("%Y%m%d-%H%M%S-%3f"))
}

/// As `runTitle` in the window, but never with "today": a note is read on
/// other days too.
pub fn title(job: &JobRecord) -> String {
    if !job.aim.is_empty() {
        return job.aim.clone();
    }
    match Local.timestamp_millis_opt(job.started_at).single() {
        Some(at) => {
            let at = written_to_stay(at, Local::now());
            format!("{}, started {at}", job.name)
        }
        None => job.name.clone(),
    }
}

/// What goes between the brackets.
pub fn insert(job: &JobRecord) -> String {
    refs::insert("run", &key(job.started_at, job.pid), &title(job))
}

/// The day it ended, "Dec 27".
fn day(job: &JobRecord) -> String {
    let day = job.date.parse();
    day.map_or(String::new(), |day| {
        month_day(day, Local::now().date_naive())
    })
}

/// The newest past runs with every one of `words` in the title, the result,
/// the script or the idea.
pub fn suggest(conn: &Connection, words: &[String], most: usize) -> AppResult<Vec<LinkSuggestion>> {
    let fits = |job: &JobRecord| {
        let idea = job.idea.as_ref().map_or("", |i| i.title.as_str());
        let text = [title(job).as_str(), &job.result, &job.name, idea]
            .join("\n")
            .to_lowercase();
        words.iter().all(|word| has(&text, word))
    };
    let suggestion = |job: JobRecord| {
        let reference = key(job.started_at, job.pid);
        let title = title(&job);
        // Its title has the time already when that is all it is called by.
        let when = match job.aim.is_empty() {
            true => String::new(),
            false => day(&job),
        };
        let (label, about) = match meant(&job.result, words) {
            Some(number) => (number, [title, when]),
            None => (title, [when, job.result]),
        };
        let about = about.into_iter().filter(|part| !part.is_empty());
        LinkSuggestion {
            insert: refs::insert("run", &reference, &label),
            about: about.collect::<Vec<_>>().join(", "),
            label,
            kind: LinkKind::Run,
        }
    };
    let found = records::past_rows(conn)?.into_iter().filter(fits);
    Ok(found.take(most).map(suggestion).collect())
}

fn keys(conn: &Connection) -> AppResult<Vec<(i64, String)>> {
    let mut stmt = conn.prepare_cached("SELECT id, started_at, pid FROM jobs")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, key(r.get(1)?, r.get(2)?))))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// The run of a link; None when it was deleted.
pub(super) fn find(conn: &Connection, reference: &str) -> AppResult<Option<i64>> {
    let all = keys(conn)?;
    Ok(all.into_iter().find(|(_, k)| k == reference).map(|r| r.0))
}

/// The runs of these links, each `(target, key)`, by target, with their titles.
pub(super) fn named(
    conn: &Connection,
    wanted: Vec<(String, String)>,
) -> AppResult<HashMap<String, (LinkTarget, String)>> {
    let all = keys(conn)?.into_iter().rev(); // the first one counts
    let all: HashMap<_, _> = all.map(|(id, key)| (key, id)).collect();
    let mut found = HashMap::new();
    for (written, key) in wanted {
        if let Some(&id) = all.get(&key) {
            let title = title(&records::get(conn, id)?);
            found.insert(written, (LinkTarget::Run { id }, title));
        }
    }
    Ok(found)
}

pub(super) fn key_of(conn: &Connection, id: i64) -> AppResult<Option<String>> {
    let all = keys(conn)?;
    Ok(all.into_iter().find(|(run, _)| *run == id).map(|r| r.1))
}

#[cfg(test)]
mod tests {
    use super::super::refs::{follow, leads_to, suggest};
    use super::*;
    use crate::db::open_in_memory;

    /// Two runs of one sweep, started in the same moment.
    fn runs() -> Connection {
        let conn = open_in_memory();
        conn.execute_batch(
            "INSERT INTO ideas (id, title, created_at, updated_at)
                 VALUES (1, 'Small organs', '2026-12-01T00:00:00Z', 'u');
             INSERT INTO jobs (id, machine_kind, machine_name, pid, name, gpus, started_at,
                               last_seen_at, ended_at, aim, result, idea_id) VALUES
                 (1, 'ssh', 'lab', 41, 'train.py', '0', 1798362900000, 1798370000000,
                  1798370000000, 'EMA [on]', 'DSC 72.9, better', 1),
                 (2, 'ssh', 'lab', 42, 'train.py', '1', 1798362900000, 1798360000000,
                  1798360000000, '', '', NULL);",
        )
        .unwrap();
        conn
    }

    #[test]
    fn a_link_shows_the_number_typed_or_the_title() {
        let conn = runs();
        let first = |search: &str| {
            let all = suggest(&conn, search).unwrap();
            let run = all.into_iter().find(|s| s.kind == LinkKind::Run).unwrap();
            (run.insert, run.about)
        };
        let run = "run:20261227-091500-000-41";
        let by_number = first("72");
        assert_eq!(by_number.0, format!("{run}|72.9"));
        assert!(by_number.1.starts_with("EMA [on], Dec 27"));
        let by_title = (first("ema").0, first("small organs").0, first("better").0);
        let title = format!("{run}|EMA (on)");
        assert_eq!(by_title, (title.clone(), title.clone(), title));
        assert_eq!(suggest(&conn, "train.py").unwrap().len(), 2);
        assert!(suggest(&conn, "train.py eval").unwrap().is_empty());
    }

    #[test]
    fn a_link_leads_to_its_own_run_until_that_is_deleted() {
        let conn = runs();
        for id in [1, 2] {
            let link = insert(&records::get(&conn, id).unwrap());
            let target = LinkTarget::Run { id };
            assert_eq!(follow(&conn, &link).unwrap(), Some(target.clone()));
            let written = link.split('|').next().unwrap();
            assert!(leads_to(&conn, &target).unwrap()(written));
            assert!(!leads_to(&conn, &LinkTarget::Run { id: 3 - id }).unwrap()(
                written
            ));
        }
        let link = insert(&records::get(&conn, 2).unwrap());
        // SQLite gives the number 2 again.
        conn.execute_batch(
            "DELETE FROM jobs WHERE id = 2;
             INSERT INTO jobs (machine_kind, machine_name, pid, name, gpus, started_at, last_seen_at)
                 VALUES ('ssh', 'lab', 42, 'train.py', '1', 1798400000000, 1798400000000);",
        )
        .unwrap();
        assert_eq!(follow(&conn, &link).unwrap(), Some(LinkTarget::Gone));
        assert_eq!(
            follow(&conn, "run:nonsense").unwrap(),
            Some(LinkTarget::Gone)
        );
    }
}
