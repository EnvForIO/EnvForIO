//! What is kept of the user's jobs: the ended ones to answer, the past
//! runs, the results connected to an idea, and the user's words on them.
//! `jobs` writes the rows while the jobs run.

use chrono::{Local, TimeZone};
use rusqlite::{params, Connection, Row, ToSql};

use super::{jobs, target};
use crate::domain::day;
use crate::entity::job::{JobChange, JobIdea, JobRecord};
use crate::errors::{AppError, AppResult};
use crate::service::ideas;

const RECORD: &str = "SELECT j.id, j.machine_kind, j.machine_name, j.pid, j.name, j.gpus,
       j.started_at, j.last_seen_at, j.ended_at, j.aim, j.result, j.outcome, j.link, i.id, i.title
       FROM jobs j LEFT JOIN ideas i ON i.id = j.idea_id";
const NEWEST_FIRST: &str = "ORDER BY coalesce(j.ended_at, j.last_seen_at) DESC, j.id DESC";

fn day_of(ms: i64) -> String {
    match Local.timestamp_millis_opt(ms).single() {
        Some(at) => day::day_of(at.naive_local(), day::day_start()).to_string(),
        None => day::today(),
    }
}

fn record(r: &Row) -> rusqlite::Result<JobRecord> {
    let kind: String = r.get(1)?;
    let last_seen_at = r.get(7)?;
    let ended_at: Option<i64> = r.get(8)?;
    let idea: Option<i64> = r.get(13)?;
    Ok(JobRecord {
        id: r.get(0)?,
        target: target(&kind, r.get(2)?).unwrap_or_default(),
        pid: r.get(3)?,
        name: r.get(4)?,
        gpus: jobs::from_text(&r.get::<_, String>(5)?),
        started_at: r.get(6)?,
        last_seen_at,
        ended_at,
        date: day_of(ended_at.unwrap_or(last_seen_at)),
        aim: r.get(9)?,
        result: r.get(10)?,
        outcome: r.get(11)?,
        link: r.get(12)?,
        idea: match idea {
            Some(id) => Some(JobIdea {
                id,
                title: r.get(14)?,
            }),
            None => None,
        },
    })
}

fn records(conn: &Connection, condition: &str, with: &[&dyn ToSql]) -> AppResult<Vec<JobRecord>> {
    let mut stmt = conn.prepare(&format!("{RECORD} WHERE {condition} {NEWEST_FIRST}"))?;
    let rows = stmt.query_map(with, record)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn get(conn: &Connection, id: i64) -> AppResult<JobRecord> {
    records(conn, "j.id = ?1", &[&id])?
        .pop()
        .ok_or_else(|| AppError::not_found("run", id))
}

/// Jobs followed now, as far as known still running.
pub fn running(conn: &Connection) -> AppResult<Vec<JobRecord>> {
    records(conn, "j.ended_at IS NULL AND j.followed = 1", &[])
}

/// Ended jobs the user has not cleared.
pub fn ended(conn: &Connection) -> AppResult<Vec<JobRecord>> {
    records(conn, "j.ended_at IS NOT NULL AND j.dismissed = 0", &[])
}

pub fn dismiss(conn: &Connection, ids: &[i64]) -> AppResult<Vec<JobRecord>> {
    for id in ids {
        conn.execute("UPDATE jobs SET dismissed = 1 WHERE id = ?1", params![id])?;
    }
    ended(conn)
}

/// The newest `limit` past runs in which every word of `search` is found:
/// in the script, the machine, the idea or the user's own text.
pub fn past(conn: &Connection, search: &str, limit: usize) -> AppResult<Vec<JobRecord>> {
    let search = search.to_lowercase();
    let words: Vec<&str> = search.split_whitespace().collect();
    // In Rust, not SQL: SQLite's lower() knows only ASCII.
    let found = |job: &JobRecord| {
        let idea = job.idea.as_ref().map_or("", |i| i.title.as_str());
        let machine = super::row(&job.target).1;
        let text = [&job.name, machine, idea, &job.aim, &job.result, &job.link]
            .join("\n")
            .to_lowercase();
        words.iter().all(|word| text.contains(word))
    };
    let mut all = records(conn, "j.ended_at IS NOT NULL OR j.followed = 0", &[])?;
    all.retain(found);
    all.truncate(limit);
    Ok(all)
}

/// The runs that say something about an idea. `Idea::log_count` counts them too.
pub fn of_idea(conn: &Connection, idea_id: i64) -> AppResult<Vec<JobRecord>> {
    records(
        conn,
        "j.idea_id = ?1 AND (j.result <> '' OR j.outcome IS NOT NULL)",
        &[&idea_id],
    )
}

/// Every idea to connect a run to: those with the latest runs first, then
/// those worked on last.
pub fn ideas(conn: &Connection) -> AppResult<Vec<JobIdea>> {
    let mut stmt = conn.prepare(
        "SELECT i.id, i.title FROM ideas i LEFT JOIN jobs j ON j.idea_id = i.id
          GROUP BY i.id
          ORDER BY max(j.started_at) DESC NULLS LAST, i.updated_at DESC, i.id DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(JobIdea {
            id: r.get(0)?,
            title: r.get(1)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn change(conn: &Connection, id: i64, change: &JobChange) -> AppResult<()> {
    let set = |column: &str, value: &dyn ToSql| {
        let sql = format!("UPDATE jobs SET {column} = ?2 WHERE id = ?1");
        conn.execute(&sql, params![id, value])
    };
    let changed = match change {
        JobChange::Aim(text) => set("aim", &text.trim()),
        JobChange::Result(text) => set("result", &text.trim()),
        JobChange::Link(url) => {
            let url = url.trim();
            let is_web = url.starts_with("http://") || url.starts_with("https://");
            if !url.is_empty() && !is_web {
                return Err(AppError::invalid("a link starts with http:// or https://"));
            }
            set("link", &url)
        }
        JobChange::Outcome(outcome) => set("outcome", outcome),
        JobChange::Idea(idea) => {
            if let Some(idea) = idea {
                ideas::query::get(conn, *idea)?;
            }
            set("idea_id", idea)
        }
    }?;
    if changed == 0 {
        return Err(AppError::not_found("run", id));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::entity::job::Outcome;

    const HOUR: i64 = 3_600_000;

    /// An ended run on `host`, `hour` hours into 1970-01-05.
    fn run(conn: &Connection, host: &str, name: &str, hour: i64) -> i64 {
        let ended = (4 * 24 + hour) * HOUR;
        conn.execute(
            "INSERT INTO jobs (machine_kind, machine_name, pid, name, gpus, started_at,
                               last_seen_at, ended_at)
             VALUES ('ssh', ?1, 7, ?2, '0,1', ?3, ?4, ?4)",
            params![host, name, ended - HOUR, ended],
        )
        .unwrap();
        conn.last_insert_rowid()
    }

    fn idea(conn: &mut Connection, title: &str) -> i64 {
        ideas::mutation::create(conn, title).unwrap().id
    }

    fn say(conn: &Connection, id: i64, words: JobChange) {
        change(conn, id, &words).unwrap();
    }

    #[test]
    fn a_run_is_found_by_script_machine_idea_and_text() {
        let mut conn = open_in_memory();
        let ema = run(&conn, "lab", "train.py", 1);
        let eval = run(&conn, "dgx", "eval.py", 2);
        let idea = idea(&mut conn, "Élan vital");
        say(&conn, ema, JobChange::Idea(Some(idea)));
        say(&conn, ema, JobChange::Aim("Trying lr 3e-4".into()));
        say(&conn, eval, JobChange::Result(" 72.9 with EMA ".into()));

        let found = |search: &str| -> Vec<i64> {
            let runs = past(&conn, search, 10).unwrap();
            runs.iter().map(|r| r.id).collect()
        };
        assert_eq!(found(""), [eval, ema]);
        assert_eq!(found("TRAIN"), [ema]);
        assert_eq!(found("lab lr"), [ema]);
        assert_eq!(found("élan"), [ema]);
        assert_eq!(found("ema"), [eval]);
        assert!(found("dgx lr").is_empty());
        assert!(found("%").is_empty());
        assert_eq!(past(&conn, "", 1).unwrap().len(), 1);
        assert_eq!(get(&conn, eval).unwrap().result, "72.9 with EMA");
    }

    #[test]
    fn clearing_a_job_keeps_what_was_said_of_it() {
        let conn = open_in_memory();
        let id = run(&conn, "lab", "train.py", 1);
        say(&conn, id, JobChange::Outcome(Some(Outcome::Failed)));
        assert_eq!(ended(&conn).unwrap().len(), 1);
        assert!(dismiss(&conn, &[id]).unwrap().is_empty());
        assert_eq!(
            past(&conn, "", 10).unwrap()[0].outcome,
            Some(Outcome::Failed)
        );
        say(&conn, id, JobChange::Outcome(None));
        assert_eq!(get(&conn, id).unwrap().outcome, None);
    }

    #[test]
    fn an_idea_shows_the_runs_with_a_result() {
        let mut conn = open_in_memory();
        let (a, b) = (idea(&mut conn, "a"), idea(&mut conn, "b"));
        let id = run(&conn, "lab", "train.py", 1);
        say(&conn, id, JobChange::Idea(Some(a)));
        assert!(of_idea(&conn, a).unwrap().is_empty());
        say(&conn, id, JobChange::Result("it helps".into()));
        assert_eq!(of_idea(&conn, a).unwrap()[0].id, id);
        assert_eq!(ideas::query::get(&conn, a).unwrap().log_count, 1);
        // `b` was made last, but `a` has the latest run.
        let first: Vec<i64> = ideas(&conn).unwrap().iter().map(|i| i.id).collect();
        assert_eq!(first, [a, b]);
        assert!(change(&conn, id, &JobChange::Idea(Some(99))).is_err());
    }

    #[test]
    fn a_link_is_a_web_address_or_none() {
        let conn = open_in_memory();
        let id = run(&conn, "lab", "train.py", 1);
        assert!(change(&conn, id, &JobChange::Link("file:///x".into())).is_err());
        say(&conn, id, JobChange::Link("https://wandb.ai/me/run".into()));
        say(&conn, id, JobChange::Link(String::new()));
        assert_eq!(get(&conn, id).unwrap().link, "");
        assert!(change(&conn, 99, &JobChange::Aim("x".into())).is_err());
    }
}
