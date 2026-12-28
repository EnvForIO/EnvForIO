//! The user's jobs on the machines with alerts on, followed from reading
//! to reading until they end. The rules are in `domain::job_end`; what is
//! kept of them afterwards is in `records`.

use rusqlite::{params, Connection, ToSql};

use super::{records, row};
use crate::domain::job_end::{self, Fate, FollowedJob, RunningJob};
use crate::entity::job::JobRecord;
use crate::entity::monitor::{MonitorTarget, Sample};
use crate::errors::AppResult;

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
    let (kind, name) = row(machine);
    let mut stmt = conn.prepare_cached(
        "SELECT id, pid, name, gpus, started_at, last_seen_at, missed_at FROM jobs
          WHERE machine_kind = ?1 AND machine_name = ?2 AND ended_at IS NULL AND followed = ?3",
    )?;
    let rows = stmt.query_map(params![kind, name, followed], |r| {
        Ok(FollowedJob {
            id: r.get(0)?,
            pid: r.get(1)?,
            name: r.get(2)?,
            gpus: from_text(&r.get::<_, String>(3)?),
            started_at: r.get(4)?,
            last_seen_at: r.get(5)?,
            missed_at: r.get(6)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Takes in a reading of `machine`; gives the jobs it shows to have ended.
pub fn follow(
    conn: &Connection,
    machine: &MonitorTarget,
    sample: &Sample,
    my_names: &[String],
) -> AppResult<Vec<JobRecord>> {
    let Some(seen) = job_end::running(sample, my_names) else {
        return Ok(Vec::new());
    };
    let at = job_end::read_at(sample);
    let known = unended(conn, machine, true)?;
    let mut ended = Vec::new();
    for job in &known {
        match job_end::fate(job, &seen, at) {
            Fate::Running => touch(conn, job, &seen, at)?,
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
        if !known.iter().any(|k| job_end::is_same(k, job, at)) && !take_up(conn, machine, job, at)?
        {
            start(conn, machine, job, at)?;
        }
    }
    Ok(ended)
}

fn start(conn: &Connection, machine: &MonitorTarget, job: &RunningJob, at: i64) -> AppResult<()> {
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
    Ok(())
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
    Ok(true)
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
        conn.execute("DELETE FROM jobs WHERE id = ?1", params![job.id])?;
        return Ok(None);
    }
    conn.execute(
        "UPDATE jobs SET ended_at = ?2 WHERE id = ?1",
        params![job.id, ended_at],
    )?;
    records::get(conn, job.id).map(Some)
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
    use crate::entity::job::JobChange;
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

    fn watched() -> Connection {
        let conn = open_in_memory();
        add(&conn, &lab()).unwrap();
        alerts::set(&conn, &lab(), true).unwrap();
        conn
    }

    #[test]
    fn a_job_is_followed_until_it_ends_then_kept_until_cleared() {
        let conn = watched();
        let read = |sample: &Sample| follow(&conn, &lab(), sample, &[]).unwrap();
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

    #[test]
    fn a_try_under_a_minute_is_not_reported() {
        let conn = watched();
        for sample in [
            reading(MIN, Some((7, 5)), &[0]),
            reading(MIN + 20_000, None, &[]),
            reading(MIN + 40_000, None, &[]),
        ] {
            assert!(follow(&conn, &lab(), &sample, &[]).unwrap().is_empty());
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
            follow(&conn, &lab(), &reading(10 * MIN, Some((7, 300)), &[0]), &[]).unwrap();
            stop(&conn).unwrap();
            assert!(alerts::busy(&conn).unwrap().is_empty());
            for at in [11, 12] {
                let gone = follow(&conn, &lab(), &reading(at * MIN, None, &[]), &[]).unwrap();
                assert!(gone.is_empty());
            }
        }
    }

    #[test]
    fn a_job_left_with_words_on_it_is_kept_and_taken_up_again() {
        let conn = watched();
        let read = |at: u64, job| follow(&conn, &lab(), &reading(at * MIN, job, &[0]), &[]);
        read(10, Some((7, 300))).unwrap();
        let id = records::running(&conn).unwrap()[0].id;
        records::change(&conn, id, &JobChange::Aim("lr 3e-4".into())).unwrap();

        alerts::set(&conn, &lab(), false).unwrap();
        assert!(records::running(&conn).unwrap().is_empty());
        let left = &records::past(&conn, "lr", 10).unwrap()[0];
        assert_eq!((left.id, left.ended_at), (id, None));

        // Still the same one hours later; then a new one with its process id.
        read(200, Some((7, 190 * 60 + 300))).unwrap();
        assert_eq!(records::running(&conn).unwrap()[0].id, id);
        forget_all(&conn).unwrap();
        read(400, Some((7, 60))).unwrap();
        let new = &records::running(&conn).unwrap()[0];
        assert!(new.id != id && new.aim.is_empty());
        assert_eq!(records::past(&conn, "", 10).unwrap().len(), 1);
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
            assert!(follow(&conn, &lab(), &unknown(at * MIN), &[])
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
            assert!(follow(&conn, &lab(), &sample, &[]).unwrap().is_empty());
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
            follow(&conn, &lab(), &reading(at * MIN, job, &[0]), &[]).unwrap();
        }
        let done = follow(&conn, &lab(), &reading(72 * MIN, None, &[]), &[]).unwrap();
        assert_eq!(done.len(), 1);
        assert_eq!(done[0].ended_at, Some(done[0].last_seen_at));
    }
}
