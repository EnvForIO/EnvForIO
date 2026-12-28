//! What the other runs of the same script say of a run: the idea it may be
//! for, and whether it was unusually short. The same script is the same name
//! on the same server account. NOTE: not the same folder, which EnvForIO does
//! not know: of a command it keeps the script's name only.

use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::usual_run;
use crate::entity::job::{JobIdea, JobRecord, ShortRun};
use crate::errors::AppResult;

/// An end counts as seen when a reading showed the job this shortly before
/// (`SURE_MS` in `ended.ts`): else its length is not known.
pub const SURE_MS: i64 = 5 * 60_000;

/// `me` is the run, `r` every other one of its script.
const OTHERS: &str = "FROM jobs me JOIN jobs r
       ON r.machine_kind = me.machine_kind AND r.machine_name = me.machine_name
      AND r.name = me.name AND r.id <> me.id";

/// Fills in what `record` cannot know from its own row.
pub fn compare(conn: &Connection, job: &mut JobRecord) -> AppResult<()> {
    if usual_run::names_a_script(&job.name) {
        job.suggested_idea = suggested_idea(conn, job.id)?;
        job.short = short(conn, job)?;
    }
    Ok(())
}

/// The idea of the run started last among those the user decided on: linked
/// to an idea, or to none. Of runs started together, answering one is enough
/// to have it suggested for all, in whatever order they are answered.
fn suggested_idea(conn: &Connection, id: i64) -> AppResult<Option<JobIdea>> {
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT i.id, i.title {OTHERS}
           LEFT JOIN ideas i ON i.id = r.idea_id
          WHERE me.id = ?1 AND me.idea_id IS NULL AND me.idea_declined = 0
            AND (r.idea_id IS NOT NULL OR r.idea_declined = 1)
            AND r.started_at <= coalesce(me.ended_at, me.last_seen_at)
          ORDER BY r.started_at DESC, r.id DESC LIMIT 1"
    ))?;
    let found = stmt.query_row(params![id], |r| {
        let idea: Option<i64> = r.get(0)?;
        idea.map(|id| {
            Ok(JobIdea {
                id,
                title: r.get(1)?,
            })
        })
        .transpose()
    });
    Ok(found.optional()?.flatten())
}

fn short(conn: &Connection, job: &JobRecord) -> AppResult<Option<ShortRun>> {
    let Some(ended_at) = job.ended_at else {
        return Ok(None);
    };
    if ended_at - job.last_seen_at > SURE_MS {
        return Ok(None);
    }
    // Ended before this one started: of ten started together that all break,
    // the first must not become the measure for the rest.
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT r.ended_at - r.started_at {OTHERS}
          WHERE me.id = ?1 AND r.ended_at <= me.started_at AND r.ended_at - r.last_seen_at <= ?2
          ORDER BY r.started_at DESC LIMIT ?3"
    ))?;
    let last = i64::try_from(usual_run::LAST).unwrap_or(i64::MAX);
    let lengths = stmt
        .query_map(params![job.id, SURE_MS, last], |r| r.get(0))?
        .collect::<Result<Vec<i64>, _>>()?;
    Ok(usual_run::short(ended_at - job.started_at, &lengths))
}

#[cfg(test)]
mod tests {
    use super::super::records::{change, get};
    use super::*;
    use crate::db::open_in_memory;
    use crate::entity::job::JobChange;
    use crate::service::ideas;

    const HOUR: i64 = 3_600_000;

    /// A run on `host` from `start` hours on, for `ms`; its end was seen.
    fn run(conn: &Connection, host: &str, name: &str, start: i64, ms: i64) -> i64 {
        conn.execute(
            "INSERT INTO jobs (machine_kind, machine_name, pid, name, gpus, started_at,
                               last_seen_at, ended_at)
             VALUES ('ssh', ?1, 7, ?2, '0', ?3, ?4, ?4)",
            params![host, name, start * HOUR, start * HOUR + ms],
        )
        .unwrap();
        conn.last_insert_rowid()
    }

    fn suggested(conn: &Connection, id: i64) -> Option<String> {
        get(conn, id).unwrap().suggested_idea.map(|i| i.title)
    }

    #[test]
    fn a_run_is_offered_the_idea_of_its_scripts_last_run() {
        let mut conn = open_in_memory();
        let a = ideas::mutation::create(&mut conn, "A").unwrap().id;
        let b = ideas::mutation::create(&mut conn, "B").unwrap().id;
        let first = run(&conn, "lab", "train.py", 0, HOUR);
        let second = run(&conn, "lab", "train.py", 10, HOUR);
        let new = run(&conn, "lab", "train.py", 20, HOUR);
        let elsewhere = run(&conn, "dgx", "train.py", 20, HOUR);
        let other = run(&conn, "lab", "eval.py", 20, HOUR);

        change(&conn, first, &JobChange::Idea(Some(a))).unwrap();
        // The one before it was not answered: the last idea told still holds.
        assert_eq!(suggested(&conn, new).as_deref(), Some("A"));
        change(&conn, second, &JobChange::Idea(Some(b))).unwrap();
        assert_eq!(suggested(&conn, new).as_deref(), Some("B"));
        assert_eq!(suggested(&conn, elsewhere), None);
        assert_eq!(suggested(&conn, other), None);
        assert_eq!(suggested(&conn, first), None); // has one
        assert!(get(&conn, new).unwrap().idea.is_none()); // offered, not linked
    }

    #[test]
    fn a_suggestion_taken_off_stays_off_and_is_not_passed_on() {
        let mut conn = open_in_memory();
        let a = ideas::mutation::create(&mut conn, "A").unwrap().id;
        let first = run(&conn, "lab", "train.py", 0, HOUR);
        let second = run(&conn, "lab", "train.py", 10, HOUR);
        let third = run(&conn, "lab", "train.py", 20, HOUR);
        change(&conn, first, &JobChange::Idea(Some(a))).unwrap();
        change(&conn, second, &JobChange::Idea(None)).unwrap();
        assert_eq!(suggested(&conn, second), None);
        assert_eq!(suggested(&conn, third), None);
        change(&conn, second, &JobChange::Idea(Some(a))).unwrap();
        assert_eq!(suggested(&conn, third).as_deref(), Some("A"));
    }

    #[test]
    fn of_runs_started_together_any_can_be_answered_first() {
        let mut conn = open_in_memory();
        let a = ideas::mutation::create(&mut conn, "A").unwrap().id;
        let early = run(&conn, "lab", "train.py", 0, 5 * HOUR);
        let late = run(&conn, "lab", "train.py", 1, 5 * HOUR);
        let long_before = run(&conn, "lab", "train.py", -50, HOUR);
        change(&conn, late, &JobChange::Idea(Some(a))).unwrap();
        assert_eq!(suggested(&conn, early).as_deref(), Some("A"));
        assert_eq!(suggested(&conn, long_before), None);
    }

    #[test]
    fn a_short_run_is_told_by_the_runs_that_ended_before_it() {
        let conn = open_in_memory();
        for start in [0, 10, 20] {
            run(&conn, "lab", "train.py", start, 7 * HOUR);
        }
        // Six started together, all over after 3 minutes.
        let batch: Vec<i64> = (0..6)
            .map(|_| run(&conn, "lab", "train.py", 40, HOUR / 20))
            .collect();
        for id in batch {
            let said = get(&conn, id).unwrap().short.unwrap();
            assert_eq!((said.runs, said.usual_ms), (3, 7 * HOUR));
        }
        let usual = run(&conn, "lab", "train.py", 41, 6 * HOUR);
        assert_eq!(get(&conn, usual).unwrap().short, None);
        let elsewhere = run(&conn, "dgx", "train.py", 40, HOUR / 20);
        assert_eq!(get(&conn, elsewhere).unwrap().short, None);
    }

    #[test]
    fn a_length_nobody_saw_counts_for_nothing() {
        let conn = open_in_memory();
        for start in [0, 10, 20] {
            run(&conn, "lab", "train.py", start, 7 * HOUR);
        }
        // Last seen after 3 minutes, found gone 5 hours later.
        let id = run(&conn, "lab", "train.py", 40, HOUR / 20);
        conn.execute(
            "UPDATE jobs SET ended_at = ended_at + ?2 WHERE id = ?1",
            params![id, 5 * HOUR],
        )
        .unwrap();
        assert_eq!(get(&conn, id).unwrap().short, None);
    }
}
