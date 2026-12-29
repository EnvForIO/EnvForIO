//! What is kept of the user's jobs: the ended ones to answer, the past
//! runs, the results connected to an idea, and the user's words on them.
//! `jobs` writes the rows while the jobs run.

use chrono::{Local, TimeZone};
use rusqlite::{params, Connection, Row, ToSql};

use super::{earlier, jobs, target};
use crate::domain::day;
use crate::entity::job::{JobChange, JobIdea, JobRecord, RunFilter};
use crate::entity::monitor::RunCode;
use crate::errors::{AppError, AppResult};
use crate::service::ideas;

const RECORD: &str = "SELECT j.id, j.machine_kind, j.machine_name, j.pid, j.name, j.gpus,
       j.started_at, j.last_seen_at, j.ended_at, j.aim, j.result, j.outcome, j.link, i.id, i.title,
       j.code_folder, j.code_commit, j.code_branch, j.code_changed, j.code_read_at
       FROM jobs j LEFT JOIN ideas i ON i.id = j.idea_id";
const NEWEST_FIRST: &str = "ORDER BY coalesce(j.ended_at, j.last_seen_at) DESC, j.id DESC";

/// Ended, or left with the user's words on it.
const PAST: &str = "(j.ended_at IS NOT NULL OR j.followed = 0)";

fn day_of(ms: i64) -> String {
    match Local.timestamp_millis_opt(ms).single() {
        Some(at) => day::day_of(at.naive_local(), day::day_start()).to_string(),
        None => day::today(),
    }
}

fn code(r: &Row) -> rusqlite::Result<Option<RunCode>> {
    let Some(commit) = r.get(16)? else {
        return Ok(None);
    };
    Ok(Some(RunCode {
        folder: r.get(15)?,
        commit,
        branch: r.get(17)?,
        changed: r.get(18)?,
        read_at: r.get(19)?,
    }))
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
        code: code(r)?,
        suggested_idea: None, // these three: see `earlier`
        short: None,
        commit_before: None,
    })
}

/// The rows alone, without what the script's other runs say of them.
fn rows(conn: &Connection, condition: &str, with: &[&dyn ToSql]) -> AppResult<Vec<JobRecord>> {
    let mut stmt = conn.prepare(&format!("{RECORD} WHERE {condition} {NEWEST_FIRST}"))?;
    let rows = stmt.query_map(with, record)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn compared(conn: &Connection, mut jobs: Vec<JobRecord>) -> AppResult<Vec<JobRecord>> {
    for job in &mut jobs {
        earlier::compare(conn, job)?;
    }
    Ok(jobs)
}

fn records(conn: &Connection, condition: &str, with: &[&dyn ToSql]) -> AppResult<Vec<JobRecord>> {
    compared(conn, rows(conn, condition, with)?)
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

const SHORTEST_COMMIT: usize = 6;
const BELOW_KEPT: usize = 20; // it is not to be the end of the list

/// The newest `limit` past runs that `filter` picks. Every word of its search
/// has to be found: in the script, the machine, the idea, the user's own text
/// or the branch, or be the beginning of the commit.
pub fn past(conn: &Connection, filter: &RunFilter, limit: usize) -> AppResult<Vec<JobRecord>> {
    let search = filter.search.to_lowercase();
    let words: Vec<&str> = search.split_whitespace().collect();
    // In Rust, not SQL: SQLite's lower() knows only ASCII.
    let found = |job: &JobRecord| {
        let idea = job.idea.as_ref().map_or("", |i| i.title.as_str());
        let machine = super::row(&job.target).1;
        let text = [&job.name, machine, idea, &job.aim, &job.result, &job.link]
            .join("\n")
            .to_lowercase();
        let code = job.code.as_ref();
        let branch = code.and_then(|c| c.branch.as_ref());
        let branch = branch.map_or(String::new(), |b| b.to_lowercase());
        let in_code = |word: &str| {
            // Shorter ones are meant for results: "72" is in many commits.
            let is_commit = word.len() >= SHORTEST_COMMIT;
            branch.contains(word) || is_commit && code.is_some_and(|c| c.commit.starts_with(word))
        };
        words
            .iter()
            .all(|word| text.contains(word) || in_code(word))
    };
    let mut all = rows(
        conn,
        "j.id = ?4 OR ((j.ended_at IS NOT NULL OR j.followed = 0)
           AND ((?1 IS NULL OR j.idea_id = ?1)
           AND (?2 IS NULL OR j.outcome = ?2)
           AND (NOT ?3 OR (j.result = '' AND j.outcome IS NULL))))",
        &[
            &filter.idea,
            &filter.outcome,
            &filter.unanswered,
            &filter.keep,
        ],
    )?;
    all.retain(|job| filter.keep == Some(job.id) || found(job));
    // On past the one to keep, which can be older.
    let kept = all.iter().position(|job| filter.keep == Some(job.id));
    all.truncate(limit.max(kept.map_or(0, |at| at + BELOW_KEPT)));
    compared(conn, all)
}

/// Every past run, newest first, to look through: without what its script's
/// other runs say of it.
pub fn past_rows(conn: &Connection) -> AppResult<Vec<JobRecord>> {
    rows(conn, PAST, &[])
}

/// The past runs that ended from `from` on and before `to`, but none the user
/// cleared without a word.
pub fn past_between(conn: &Connection, from: i64, to: i64) -> AppResult<Vec<JobRecord>> {
    let these = format!(
        "{PAST} AND coalesce(j.ended_at, j.last_seen_at) >= ?1
           AND coalesce(j.ended_at, j.last_seen_at) < ?2
           AND (j.dismissed = 0 OR j.result <> '' OR j.outcome IS NOT NULL)"
    );
    rows(conn, &these, &[&from, &to])
}

/// Every run connected to an idea, also running ones and those still to answer.
pub fn of_idea(conn: &Connection, idea_id: i64) -> AppResult<Vec<JobRecord>> {
    records(conn, "j.idea_id = ?1", &[&idea_id])
}

/// Every idea to connect a run to: those with the latest runs first, then
/// those worked on last. `with_runs`: only those that have any.
pub fn ideas(conn: &Connection, with_runs: bool) -> AppResult<Vec<JobIdea>> {
    let mut stmt = conn.prepare(
        "SELECT i.id, i.title FROM ideas i LEFT JOIN jobs j ON j.idea_id = i.id
          WHERE NOT ?1 OR j.id IS NOT NULL
          GROUP BY i.id
          ORDER BY max(j.started_at) DESC NULLS LAST, i.updated_at DESC, i.id DESC",
    )?;
    let rows = stmt.query_map([with_runs], |r| {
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
            // Said to be for none: no idea is suggested for it again.
            set("idea_declined", &idea.is_none())?;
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

    fn all(search: &str) -> RunFilter {
        RunFilter {
            search: search.into(),
            ..RunFilter::default()
        }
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
            let runs = past(&conn, &all(search), 10).unwrap();
            runs.iter().map(|r| r.id).collect()
        };
        assert_eq!(found(""), [eval, ema]);
        assert_eq!(found("TRAIN"), [ema]);
        assert_eq!(found("lab lr"), [ema]);
        assert_eq!(found("élan"), [ema]);
        assert_eq!(found("ema"), [eval]);
        assert!(found("dgx lr").is_empty());
        assert!(found("%").is_empty());
        assert_eq!(past(&conn, &all(""), 1).unwrap().len(), 1);
        assert_eq!(get(&conn, eval).unwrap().result, "72.9 with EMA");
    }

    #[test]
    fn the_list_goes_on_to_the_run_that_is_kept() {
        let conn = open_in_memory();
        let ids: Vec<i64> = (0..60).map(|h| run(&conn, "lab", "t.py", h)).collect();
        let count = |keep| {
            past(&conn, &RunFilter { keep, ..all("") }, 5)
                .unwrap()
                .len()
        };
        assert_eq!(count(None), 5);
        assert_eq!(count(Some(ids[59])), 20);
        assert_eq!(count(Some(ids[30])), 49);
        assert_eq!(count(Some(ids[0])), 60);
    }

    #[test]
    fn past_runs_are_picked_by_idea_outcome_and_missing_answer() {
        let mut conn = open_in_memory();
        let idea = idea(&mut conn, "a");
        let (bad, told, open) = (
            run(&conn, "lab", "train.py", 1),
            run(&conn, "lab", "train.py", 2),
            run(&conn, "lab", "train.py", 3),
        );
        say(&conn, bad, JobChange::Outcome(Some(Outcome::Failed)));
        say(&conn, told, JobChange::Result("it helps".into()));
        say(&conn, open, JobChange::Idea(Some(idea)));

        let found = |filter: RunFilter| -> Vec<i64> {
            let runs = past(&conn, &filter, 10).unwrap();
            runs.iter().map(|r| r.id).collect()
        };
        let any = RunFilter::default;
        assert_eq!(found(any()), [open, told, bad]);
        let failed = Some(Outcome::Failed);
        assert_eq!(
            found(RunFilter {
                outcome: failed,
                ..any()
            }),
            [bad]
        );
        assert_eq!(
            found(RunFilter {
                unanswered: true,
                ..any()
            }),
            [open]
        );
        let keep = Some(bad);
        assert_eq!(
            found(RunFilter {
                unanswered: true,
                keep,
                ..any()
            }),
            [open, bad]
        );
        assert_eq!(
            found(RunFilter {
                keep,
                ..all("nowhere")
            }),
            [bad]
        );
        let of_idea = Some(idea);
        assert_eq!(
            found(RunFilter {
                idea: of_idea,
                ..any()
            }),
            [open]
        );
        assert!(found(RunFilter {
            idea: of_idea,
            outcome: failed,
            ..any()
        })
        .is_empty());
    }

    #[test]
    fn clearing_a_job_keeps_what_was_said_of_it() {
        let conn = open_in_memory();
        let id = run(&conn, "lab", "train.py", 1);
        say(&conn, id, JobChange::Outcome(Some(Outcome::Failed)));
        assert_eq!(ended(&conn).unwrap().len(), 1);
        assert!(dismiss(&conn, &[id]).unwrap().is_empty());
        assert_eq!(
            past(&conn, &all(""), 10).unwrap()[0].outcome,
            Some(Outcome::Failed)
        );
        say(&conn, id, JobChange::Outcome(None));
        assert_eq!(get(&conn, id).unwrap().outcome, None);
    }

    #[test]
    fn an_idea_shows_its_runs_and_knows_the_last() {
        let mut conn = open_in_memory();
        let (a, b) = (idea(&mut conn, "a"), idea(&mut conn, "b"));
        let id = run(&conn, "lab", "train.py", 1);
        assert!(of_idea(&conn, a).unwrap().is_empty());
        say(&conn, id, JobChange::Idea(Some(a)));
        assert_eq!(of_idea(&conn, a).unwrap()[0].id, id);
        let read = ideas::query::get(&conn, a).unwrap();
        assert_eq!(
            (read.is_running, read.last_run_at),
            (false, Some(97 * HOUR))
        );
        conn.execute("UPDATE jobs SET ended_at = NULL", []).unwrap();
        let read = ideas::query::get(&conn, a).unwrap();
        assert_eq!((read.is_running, read.last_run_at), (true, None));
        // `b` was made last, but `a` has the latest run.
        let first: Vec<i64> = ideas(&conn, false).unwrap().iter().map(|i| i.id).collect();
        assert_eq!(first, [a, b]);
        assert_eq!(ideas(&conn, true).unwrap().len(), 1);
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
