//! The user's jobs, followed from reading to reading until they end: all of
//! them on the machines with alerts on, elsewhere those the user wrote on
//! (`note`). The rules are in `domain::job_end`; what is kept of them
//! afterwards is in `records`.

use rusqlite::{params, Connection, ToSql};

use super::{records, row};
use crate::domain::job_end::{self, Fate, FollowedJob, RunningJob};
use crate::entity::job::{JobChange, JobRecord, SeenJob};
use crate::entity::monitor::{MonitorTarget, RunCode, Sample};
use crate::errors::{AppError, AppResult};

/// Shorter runs are tries, not worth an alert.
const SHORTEST_MS: i64 = 60_000;
/// Readings come every second: write "still there" only this often.
const TOUCH_MS: i64 = 30_000;

/// The user wrote on it, so it is kept.
const HAS_WORDS: &str = "(aim <> '' OR result <> '' OR link <> ''
    OR outcome IS NOT NULL OR idea_id IS NOT NULL)";

fn to_text(gpus: &[u32]) -> String {
    gpus.iter()
        .map(u32::to_string)
        .collect::<Vec<_>>()
        .join(",")
}

pub(super) fn from_text(gpus: &str) -> Vec<u32> {
    gpus.split(',').filter_map(|g| g.parse().ok()).collect()
}

/// The machine's jobs not seen to end: those `followed`, or those left.
fn unended(
    conn: &Connection,
    machine: &MonitorTarget,
    followed: bool,
) -> AppResult<Vec<FollowedJob>> {
    let which = if followed {
        "ended_at IS NULL AND followed = 1"
    } else {
        "ended_at IS NULL AND followed = 0"
    };
    jobs_where(conn, machine, which)
}

fn jobs_where(
    conn: &Connection,
    machine: &MonitorTarget,
    condition: &str,
) -> AppResult<Vec<FollowedJob>> {
    let (kind, name) = row(machine);
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT id, pid, name, gpus, started_at, last_seen_at, missed_at,
                code_commit IS NOT NULL FROM jobs
          WHERE machine_kind = ?1 AND machine_name = ?2 AND {condition}"
    ))?;
    let rows = stmt.query_map(params![kind, name], |r| {
        Ok(FollowedJob {
            id: r.get(0)?,
            pid: r.get(1)?,
            name: r.get(2)?,
            gpus: from_text(&r.get::<_, String>(3)?),
            started_at: r.get(4)?,
            last_seen_at: r.get(5)?,
            missed_at: r.get(6)?,
            has_code: r.get(7)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Takes in a reading of `machine`; gives the jobs it shows to have ended.
/// `every`: follow all of the user's jobs (alerts are on), else only go on
/// with those that have a record.
pub fn follow(
    conn: &Connection,
    machine: &MonitorTarget,
    sample: &Sample,
    my_names: &[String],
    every: bool,
) -> AppResult<Vec<JobRecord>> {
    let Some(seen) = job_end::running(sample, my_names) else {
        return Ok(Vec::new());
    };
    let at = job_end::read_at(sample);
    let known = unended(conn, machine, true)?;
    let mut ended = Vec::new();
    for job in &known {
        match job_end::fate(job, &seen, at) {
            Fate::Running => {
                touch(conn, job, &seen, at)?;
                take_code(conn, job, &seen, at)?;
            }
            Fate::Missing if job.missed_at.is_none() => {
                conn.execute(
                    "UPDATE jobs SET missed_at = ?2 WHERE id = ?1",
                    params![job.id, at],
                )?;
            }
            Fate::Missing => {}
            Fate::Ended => ended.extend(end(conn, job)?),
        }
    }
    for job in &seen {
        let is_known = known.iter().any(|k| job_end::is_same(k, job, at));
        if !is_known && !take_up(conn, machine, job, at)? && every {
            let id = start(conn, machine, job, at)?;
            keep_code(conn, id, job.code.as_ref())?;
        }
    }
    Ok(ended)
}

fn start(conn: &Connection, machine: &MonitorTarget, job: &RunningJob, at: i64) -> AppResult<i64> {
    let (kind, name) = row(machine);
    conn.execute(
        "INSERT INTO jobs (machine_kind, machine_name, pid, name, gpus, started_at, last_seen_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            kind,
            name,
            job.pid,
            job.name,
            to_text(&job.gpus),
            job.started_at.unwrap_or(at), // unknown: at least since now
            at
        ],
    )?;
    Ok(conn.last_insert_rowid())
}

/// What a job seen running is to test. Where nothing follows it yet, it is
/// followed from here on; also when it ended while the user was typing, which
/// the next readings then show.
pub fn note(conn: &Connection, seen: &SeenJob, aim: &str) -> AppResult<()> {
    let Some(&pid) = seen.pids.first() else {
        return Err(AppError::invalid("a job has a process"));
    };
    let job = RunningJob {
        pid,
        name: seen.name.clone(),
        gpus: seen.gpus.clone(),
        members: seen.pids.clone(),
        started_at: seen.started_at,
        code: None, // comes with the next reading
    };
    let running = unended(conn, &seen.target, true)?;
    let all = jobs_where(conn, &seen.target, "true ORDER BY started_at DESC")?;
    let known = running
        .iter()
        .find(|k| job_end::is_same(k, &job, seen.seen_at))
        .or_else(|| all.iter().find(|k| job_end::goes_on(k, &job)));
    let id = match known {
        Some(known) => known.id,
        None if aim.trim().is_empty() => return Ok(()),
        None => start(conn, &seen.target, &job, seen.seen_at)?,
    };
    records::change(conn, id, &JobChange::Aim(aim.to_string()))
}

/// Follows a job again that was left with the user's words on it.
fn take_up(
    conn: &Connection,
    machine: &MonitorTarget,
    job: &RunningJob,
    at: i64,
) -> AppResult<bool> {
    let left = unended(conn, machine, false)?;
    let Some(left) = left.iter().find(|l| job_end::goes_on(l, job)) else {
        return Ok(false);
    };
    conn.execute(
        "UPDATE jobs SET followed = 1, missed_at = NULL WHERE id = ?1",
        params![left.id],
    )?;
    touch(conn, left, std::slice::from_ref(job), at)?;
    keep_code(conn, left.id, job.code.as_ref())?;
    Ok(true)
}

/// Git answers some time after a program is first seen, or never.
fn take_code(conn: &Connection, job: &FollowedJob, seen: &[RunningJob], at: i64) -> AppResult<()> {
    if job.has_code {
        return Ok(());
    }
    let same = seen.iter().filter(|s| job_end::is_same(job, s, at));
    let first = same
        .filter_map(|s| s.code.as_ref())
        .min_by_key(|c| c.read_at);
    keep_code(conn, job.id, first)
}

/// The first one stays: a later one is of a folder that may have moved on.
fn keep_code(conn: &Connection, id: i64, code: Option<&RunCode>) -> AppResult<()> {
    let Some(code) = code else {
        return Ok(());
    };
    conn.execute(
        "UPDATE jobs SET code_folder = ?2, code_commit = ?3, code_branch = ?4,
                code_changed = ?5, code_read_at = ?6
          WHERE id = ?1 AND code_commit IS NULL",
        params![
            id,
            code.folder,
            code.commit,
            code.branch,
            code.changed,
            code.read_at
        ],
    )?;
    Ok(())
}

/// Still there. Its cards add up: workers start and stop one by one.
fn touch(conn: &Connection, job: &FollowedJob, seen: &[RunningJob], at: i64) -> AppResult<()> {
    if job.missed_at.is_none() && at - job.last_seen_at < TOUCH_MS {
        return Ok(());
    }
    let mut gpus = job.gpus.clone();
    for running in seen.iter().filter(|s| job_end::is_same(job, s, at)) {
        gpus.extend(&running.gpus);
    }
    gpus.sort_unstable();
    gpus.dedup();
    conn.execute(
        "UPDATE jobs SET last_seen_at = ?2, gpus = ?3, missed_at = NULL WHERE id = ?1",
        params![job.id, at, to_text(&gpus)],
    )?;
    Ok(())
}

/// It ended by the first reading that missed it, which has the earlier time
/// if the clock was set back in between.
fn end(conn: &Connection, job: &FollowedJob) -> AppResult<Option<JobRecord>> {
    let ended_at = job.missed_at.unwrap_or(0).max(job.last_seen_at);
    if ended_at - job.started_at < SHORTEST_MS {
        let sql = format!("DELETE FROM jobs WHERE id = ?1 AND NOT {HAS_WORDS}");
        if conn.execute(&sql, params![job.id])? > 0 {
            return Ok(None);
        }
    }
    conn.execute(
        "UPDATE jobs SET ended_at = ?2 WHERE id = ?1",
        params![job.id, ended_at],
    )?;
    records::get(conn, job.id).map(Some)
}

/// Alerts are off again: go on only with the jobs the user wrote on.
pub fn drop_wordless(conn: &Connection, machine: &MonitorTarget) -> AppResult<()> {
    let (kind, name) = row(machine);
    conn.execute(
        &format!(
            "DELETE FROM jobs WHERE ended_at IS NULL AND machine_kind = ?1
                AND machine_name = ?2 AND NOT {HAS_WORDS}"
        ),
        params![kind, name],
    )?;
    Ok(())
}

/// Stop following a machine's running jobs, without calling them ended.
pub fn forget(conn: &Connection, machine: &MonitorTarget) -> AppResult<()> {
    let (kind, name) = row(machine);
    let these = "ended_at IS NULL AND machine_kind = ?1 AND machine_name = ?2";
    leave(conn, these, params![kind, name])
}

/// The same for every machine. Jobs still running are found again by the
/// next reading.
pub fn forget_all(conn: &Connection) -> AppResult<()> {
    leave(conn, "ended_at IS NULL", params![])
}

fn leave(conn: &Connection, these: &str, with: &[&dyn ToSql]) -> AppResult<()> {
    conn.execute(
        &format!("DELETE FROM jobs WHERE {these} AND NOT {HAS_WORDS}"),
        with,
    )?;
    conn.execute(&format!("UPDATE jobs SET followed = 0 WHERE {these}"), with)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::records::{dismiss, ended};
    use super::super::{add, alerts, remove};
    use super::*;
    use crate::db::open_in_memory;
    use crate::entity::job::RunFilter;
    use crate::entity::monitor::{GpuProcess, GpuSample};

    const MIN: u64 = 60_000;

    fn lab() -> MonitorTarget {
        MonitorTarget::Ssh { host: "lab".into() }
    }

    /// A reading `at` ms with my job (pid, running seconds) on these cards.
    fn reading(at_ms: u64, job: Option<(u32, u64)>, cards: &[u32]) -> Sample {
        let gpus = (0..4)
            .map(|index| GpuSample {
                index,
                processes: job
                    .filter(|_| cards.contains(&index))
                    .map(|(pid, secs)| GpuProcess {
                        pid,
                        job: pid,
                        mine: true,
                        name: "train.py".into(),
                        running_secs: Some(secs),
                        ..GpuProcess::default()
                    })
                    .into_iter()
                    .collect(),
                ..GpuSample::default()
            })
            .collect();
        Sample {
            at_ms,
            gpus,
            ..Sample::default()
        }
    }

    fn past(conn: &Connection, search: &str) -> AppResult<Vec<JobRecord>> {
        let filter = RunFilter {
            search: search.into(),
            ..RunFilter::default()
        };
        records::past(conn, &filter, 10)
    }

    /// The same job as in `reading`, as the Monitor page gives it.
    fn seen(at_ms: i64, secs: i64) -> SeenJob {
        SeenJob {
            target: lab(),
            pids: vec![7, 7],
            name: "train.py".into(),
            gpus: vec![0],
            started_at: Some(at_ms - secs * 1000),
            seen_at: at_ms,
        }
    }

    fn watched() -> Connection {
        let conn = open_in_memory();
        add(&conn, &lab()).unwrap();
        alerts::set(&conn, &lab(), true).unwrap();
        conn
    }

    #[test]
    fn a_job_is_followed_until_it_ends_then_kept_until_cleared() {
        let conn = watched();
        let read = |sample: &Sample| follow(&conn, &lab(), sample, &[], true).unwrap();
        assert!(alerts::busy(&conn).unwrap().is_empty());

        assert!(read(&reading(10 * MIN, Some((7, 300)), &[0])).is_empty());
        assert!(read(&reading(11 * MIN, Some((7, 360)), &[0, 1])).is_empty());
        assert_eq!(alerts::busy(&conn).unwrap(), vec![lab()]);

        let lost = Sample {
            at_ms: 12 * MIN,
            error: Some("closed".into()),
            ..Sample::default()
        };
        assert!(read(&lost).is_empty());
        assert!(read(&reading(13 * MIN, None, &[])).is_empty());
        let done = read(&reading(14 * MIN, None, &[]));
        assert_eq!(done.len(), 1);
        assert_eq!(
            (done[0].name.as_str(), &done[0].gpus),
            ("train.py", &vec![0, 1])
        );
        assert_eq!(
            (done[0].started_at, done[0].last_seen_at, done[0].ended_at),
            (300_000, 660_000, Some(780_000))
        );

        assert!(read(&reading(15 * MIN, None, &[])).is_empty()); // told once
        assert!(alerts::busy(&conn).unwrap().is_empty());
        assert_eq!(ended(&conn).unwrap(), done);
        assert!(dismiss(&conn, &[done[0].id]).unwrap().is_empty());
    }

    /// `reading` of a job seen for the first time, with what Git told of it.
    fn with_code(at_ms: u64, secs: u64, code: Option<&RunCode>) -> Sample {
        let mut sample = reading(at_ms, Some((7, secs)), &[0, 1]);
        for gpu in &mut sample.gpus {
            for process in &mut gpu.processes {
                process.code = code.cloned();
            }
        }
        sample
    }

    fn code(commit: &str, read_at: i64) -> RunCode {
        RunCode {
            folder: "/home/me/seg".into(),
            commit: commit.into(),
            branch: Some("main".into()),
            changed: Some(3),
            read_at,
        }
    }

    #[test]
    fn a_run_keeps_the_first_code_that_was_read_of_it() {
        let conn = watched();
        let read = |sample: &Sample| follow(&conn, &lab(), sample, &[], true).unwrap();
        let kept = || records::running(&conn).unwrap()[0].code.clone();
        let (first, later) = (code("aaaaaaa1", 601_000), code("bbbbbbb2", 700_000));

        read(&with_code(600_000, 300, None));
        assert_eq!(kept(), None);
        // Git answers a second later, well before the row is touched again.
        read(&with_code(601_000, 301, Some(&first)));
        assert_eq!(kept(), Some(first.clone()));
        read(&with_code(700_000, 400, Some(&later)));
        read(&with_code(760_000, 460, None));
        assert_eq!(kept(), Some(first.clone()));

        read(&reading(14 * MIN, None, &[]));
        let done = read(&reading(15 * MIN, None, &[]));
        assert_eq!(done[0].code, Some(first));
        let found = |word| past(&conn, word).unwrap().len();
        assert_eq!((found("main"), found("AAAAAAA1"), found("aaa")), (1, 1, 0));
    }

    #[test]
    fn a_run_written_on_gets_its_code_with_the_next_reading() {
        let conn = open_in_memory();
        add(&conn, &lab()).unwrap();
        let read = |sample: &Sample| follow(&conn, &lab(), sample, &[], false).unwrap();
        let first = code("aaaaaaa1", 590_000); // before it was written on
        read(&with_code(600_000, 300, Some(&first)));
        note(&conn, &seen(600_000, 300), "seed 3").unwrap();
        read(&with_code(601_000, 301, Some(&first)));
        assert_eq!(records::running(&conn).unwrap()[0].code, Some(first));

        // Left without code and taken up again: what is found then.
        conn.execute("UPDATE jobs SET code_commit = NULL", [])
            .unwrap();
        forget_all(&conn).unwrap();
        let later = code("bbbbbbb2", 900_000);
        read(&with_code(900_000, 600, Some(&later)));
        assert_eq!(records::running(&conn).unwrap()[0].code, Some(later));
    }

    #[test]
    fn a_try_under_a_minute_is_not_reported() {
        let conn = watched();
        for sample in [
            reading(MIN, Some((7, 5)), &[0]),
            reading(MIN + 20_000, None, &[]),
            reading(MIN + 40_000, None, &[]),
        ] {
            assert!(follow(&conn, &lab(), &sample, &[], true)
                .unwrap()
                .is_empty());
        }
        assert!(ended(&conn).unwrap().is_empty());
        assert!(alerts::busy(&conn).unwrap().is_empty());
    }

    #[test]
    fn a_job_no_longer_followed_is_not_called_ended() {
        for stop in [
            |c: &Connection| alerts::set(c, &lab(), false).map(drop),
            |c: &Connection| remove(c, &lab()).map(drop),
            |c: &Connection| super::super::me::set(c, "root", true).map(drop),
        ] {
            let conn = watched();
            follow(
                &conn,
                &lab(),
                &reading(10 * MIN, Some((7, 300)), &[0]),
                &[],
                true,
            )
            .unwrap();
            stop(&conn).unwrap();
            assert!(alerts::busy(&conn).unwrap().is_empty());
            for at in [11, 12] {
                let gone = follow(&conn, &lab(), &reading(at * MIN, None, &[]), &[], true).unwrap();
                assert!(gone.is_empty());
            }
        }
    }

    #[test]
    fn a_job_left_with_words_on_it_is_kept_and_taken_up_again() {
        let conn = watched();
        let read = |at: u64, job| follow(&conn, &lab(), &reading(at * MIN, job, &[0]), &[], true);
        read(10, Some((7, 300))).unwrap();
        let id = records::running(&conn).unwrap()[0].id;
        records::change(&conn, id, &JobChange::Aim("lr 3e-4".into())).unwrap();

        remove(&conn, &lab()).unwrap();
        assert!(records::running(&conn).unwrap().is_empty());
        let left = &past(&conn, "lr").unwrap()[0];
        assert_eq!((left.id, left.ended_at), (id, None));

        // Still the same one hours later; then a new one with its process id.
        read(200, Some((7, 190 * 60 + 300))).unwrap();
        assert_eq!(records::running(&conn).unwrap()[0].id, id);
        forget_all(&conn).unwrap();
        read(400, Some((7, 60))).unwrap();
        let new = &records::running(&conn).unwrap()[0];
        assert!(new.id != id && new.aim.is_empty());
        assert_eq!(past(&conn, "").unwrap().len(), 1);
    }

    #[test]
    fn a_job_of_unknown_age_is_the_same_after_a_gap() {
        let conn = watched();
        let unknown = |at_ms| {
            let mut s = reading(at_ms, Some((7, 0)), &[0]);
            s.gpus[0].processes[0].running_secs = None;
            s
        };
        for at in [10, 20, 21, 22] {
            assert!(follow(&conn, &lab(), &unknown(at * MIN), &[], true)
                .unwrap()
                .is_empty());
        }
        let n: i64 = conn
            .query_row("SELECT count(*) FROM jobs", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn a_clock_set_forward_ends_no_job() {
        let conn = watched();
        for (at, secs) in [(10, 300), (11, 360), (491, 420), (492, 480)] {
            let sample = reading(at * MIN, Some((7, secs)), &[0]);
            assert!(follow(&conn, &lab(), &sample, &[], true)
                .unwrap()
                .is_empty());
        }
        let n: i64 = conn
            .query_row("SELECT count(*) FROM jobs", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn a_job_that_ends_after_the_clock_was_set_back_is_reported() {
        let conn = watched();
        for (at, job) in [(100, Some((7, 300))), (130, Some((7, 2100))), (71, None)] {
            follow(&conn, &lab(), &reading(at * MIN, job, &[0]), &[], true).unwrap();
        }
        let done = follow(&conn, &lab(), &reading(72 * MIN, None, &[]), &[], true).unwrap();
        assert_eq!(done.len(), 1);
        assert_eq!(done[0].ended_at, Some(done[0].last_seen_at));
    }

    #[test]
    fn without_alerts_only_a_job_written_on_is_followed() {
        let conn = open_in_memory();
        add(&conn, &lab()).unwrap();
        let read = |at: u64, job| follow(&conn, &lab(), &reading(at * MIN, job, &[0]), &[], false);
        read(10, Some((7, 300))).unwrap();
        assert!(records::running(&conn).unwrap().is_empty());

        note(&conn, &seen(600_000, 300), "seed 3").unwrap();
        note(&conn, &seen(601_000, 301), "seed 4").unwrap(); // the same job
        let running = records::running(&conn).unwrap();
        assert_eq!((running.len(), running[0].aim.as_str()), (1, "seed 4"));
        assert!(alerts::busy(&conn).unwrap().is_empty()); // not read in the background

        read(20, Some((7, 900))).unwrap();
        read(21, None).unwrap();
        let done = read(22, None).unwrap();
        assert_eq!((done.len(), done[0].aim.as_str()), (1, "seed 4"));
        // Saved late, after its end: still that job.
        note(&conn, &seen(1_200_000, 900), "seed 5").unwrap();
        assert_eq!(ended(&conn).unwrap()[0].aim, "seed 5");
        assert!(records::running(&conn).unwrap().is_empty());
    }

    #[test]
    fn a_job_written_on_goes_on_when_alerts_are_switched_off() {
        let conn = watched();
        follow(
            &conn,
            &lab(),
            &reading(10 * MIN, Some((7, 300)), &[0]),
            &[],
            true,
        )
        .unwrap();
        note(&conn, &seen(600_000, 300), "seed 3").unwrap();
        alerts::set(&conn, &lab(), false).unwrap();
        assert_eq!(records::running(&conn).unwrap().len(), 1);
        note(&conn, &seen(600_000, 300), "").unwrap(); // taken back
        alerts::set(&conn, &lab(), false).unwrap();
        assert!(records::running(&conn).unwrap().is_empty());
        note(&conn, &seen(600_000, 300), " ").unwrap(); // nothing to keep
        assert!(records::running(&conn).unwrap().is_empty());
    }

    #[test]
    fn a_try_with_a_title_is_kept() {
        let conn = watched();
        note(&conn, &seen(60_000, 5), "does it start").unwrap();
        for at in [80_000, 100_000] {
            follow(&conn, &lab(), &reading(at, None, &[]), &[], true).unwrap();
        }
        assert_eq!(ended(&conn).unwrap().len(), 1);
    }
}
