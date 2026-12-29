//! Has a job ended? Told from readings of its machine, which only show
//! what runs now.
//!
//! Notable rules:
//! - only a good reading counts: a lost connection says nothing
//! - it has to be missing twice, 10 s apart: nvidia-smi sometimes skips a
//!   program
//! - a process id seen again counts as the same job only if it did not
//!   start long after the job was last seen: ids are used again. If when it
//!   started is not known, the id decides
//! - times come from this PC's clock, which can be set forward: the same
//!   script that has run at least as long as the job had is that job

use crate::entity::monitor::{RunCode, Sample};

const SURE_MS: i64 = 10_000;
/// Two and a half slow readings. A launcher that starts its next worker
/// within this is still the same job.
const SAME_JOB_MS: i64 = 150_000;

/// One of the user's jobs in a reading.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunningJob {
    pub pid: u32, // the program its workers share
    pub name: String,
    pub gpus: Vec<u32>,
    pub members: Vec<u32>,       // its programs' own process ids
    pub started_at: Option<i64>, // None: the machine does not tell
    pub code: Option<RunCode>,   // the first that was read of its programs
}

/// A job followed so far.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FollowedJob {
    pub id: i64,
    pub pid: u32,
    pub name: String,
    pub gpus: Vec<u32>,
    pub started_at: i64,
    pub last_seen_at: i64,
    pub missed_at: Option<i64>,
    pub has_code: bool, // kept already
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fate {
    Running,
    Missing,
    Ended,
}

pub fn read_at(sample: &Sample) -> i64 {
    i64::try_from(sample.at_ms).unwrap_or(i64::MAX)
}

/// The user's jobs in a reading; None if it cannot tell (no connection, or
/// nvidia-smi did not give the cards or their programs).
pub fn running(sample: &Sample, my_names: &[String]) -> Option<Vec<RunningJob>> {
    if sample.error.is_some() || sample.gpus.is_empty() || sample.programs_unknown {
        return None;
    }
    let mut jobs: Vec<RunningJob> = Vec::new();
    for gpu in &sample.gpus {
        for p in &gpu.processes {
            if !p.mine && !my_names.contains(&p.user) {
                continue;
            }
            let pid = if p.job == 0 { p.pid } else { p.job };
            let started_at = p.running_secs.map(|secs| {
                let ran = i64::try_from(secs).unwrap_or(0).saturating_mul(1000);
                read_at(sample).saturating_sub(ran)
            });
            match jobs.iter_mut().find(|j| j.pid == pid) {
                Some(job) => {
                    job.started_at = job.started_at.into_iter().chain(started_at).min();
                    job.members.push(p.pid);
                    let codes = job.code.take().into_iter().chain(p.code.clone());
                    job.code = codes.min_by_key(|code| code.read_at);
                    if !job.gpus.contains(&gpu.index) {
                        job.gpus.push(gpu.index);
                    }
                }
                None => jobs.push(RunningJob {
                    pid,
                    name: if p.name.is_empty() {
                        format!("{}, PID {}", p.user, p.pid)
                    } else {
                        p.name.clone()
                    },
                    gpus: vec![gpu.index],
                    members: vec![p.pid],
                    started_at,
                    code: p.code.clone(),
                }),
            }
        }
    }
    Some(jobs)
}

/// Is what a reading at `at` shows the followed job?
pub fn is_same(followed: &FollowedJob, seen: &RunningJob, at: i64) -> bool {
    // `members`: a program can turn out to belong to a larger run.
    if followed.pid != seen.pid && !seen.members.contains(&followed.pid) {
        return false;
    }
    let Some(started_at) = seen.started_at else {
        return true;
    };
    let had_run = followed.last_seen_at - followed.started_at;
    started_at <= followed.last_seen_at + SAME_JOB_MS
        || (seen.name == followed.name && at - started_at >= had_run)
}

/// Is it the job that was left unfollowed at some time? Clocks aside: what
/// had started by then with this process id is that job, however long ago.
pub fn goes_on(left: &FollowedJob, seen: &RunningJob) -> bool {
    let same_program = left.pid == seen.pid || seen.members.contains(&left.pid);
    let by_then = left.last_seen_at + SAME_JOB_MS;
    same_program && seen.started_at.is_some_and(|started| started <= by_then)
}

/// What a reading at `at` says of a followed job.
pub fn fate(followed: &FollowedJob, seen: &[RunningJob], at: i64) -> Fate {
    if seen.iter().any(|s| is_same(followed, s, at)) {
        return Fate::Running;
    }
    match followed.missed_at {
        Some(missed) if at - missed >= SURE_MS => Fate::Ended,
        _ => Fate::Missing,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::entity::monitor::{GpuProcess, GpuSample};

    fn followed(missed_at: Option<i64>) -> FollowedJob {
        FollowedJob {
            id: 1,
            pid: 7,
            name: "train.py".into(),
            gpus: vec![0],
            started_at: 0,
            last_seen_at: 600_000,
            missed_at,
            has_code: false,
        }
    }

    fn seen(pid: u32, started_at: i64) -> RunningJob {
        RunningJob {
            pid,
            name: "train.py".into(),
            gpus: vec![0],
            members: vec![pid],
            started_at: Some(started_at),
            code: None,
        }
    }

    #[test]
    fn a_job_ends_when_missing_twice() {
        assert_eq!(fate(&followed(None), &[], 660_000), Fate::Missing);
        assert_eq!(fate(&followed(Some(660_000)), &[], 661_000), Fate::Missing);
        assert_eq!(fate(&followed(Some(660_000)), &[], 720_000), Fate::Ended);
        let back = [seen(7, 0)];
        assert_eq!(
            fate(&followed(Some(660_000)), &back, 720_000),
            Fate::Running
        );
    }

    #[test]
    fn a_process_id_used_again_is_another_job() {
        let days_later = 200_000_000;
        let at = days_later + 60_000;
        assert!(!is_same(&followed(None), &seen(7, days_later), at));
        // A launcher's next worker, or a clock a little off.
        assert!(is_same(&followed(None), &seen(7, 630_000), 660_000));
        // The machine does not tell when it started: not known to be another.
        let unknown = RunningJob {
            started_at: None,
            ..seen(7, 0)
        };
        assert!(is_same(&followed(None), &unknown, at));
    }

    #[test]
    fn a_clock_set_forward_makes_no_new_job() {
        // It had run 10 minutes when last seen, and 11 now, 8 hours "later".
        let at = 600_000 + 8 * 3_600_000;
        assert!(is_same(&followed(None), &seen(7, at - 660_000), at));
        let other = RunningJob {
            name: "eval.py".into(),
            ..seen(7, at - 660_000)
        };
        assert!(!is_same(&followed(None), &other, at));
    }

    #[test]
    fn a_job_found_to_be_part_of_a_larger_one_goes_on() {
        let run = RunningJob {
            members: vec![7, 8],
            ..seen(5, 0)
        };
        assert!(is_same(&followed(None), &run, 660_000));
    }

    fn program(pid: u32, job: u32, user: &str, mine: bool, secs: u64) -> GpuProcess {
        GpuProcess {
            pid,
            job,
            user: user.into(),
            mine,
            name: if mine {
                "train.py".into()
            } else {
                String::new()
            },
            running_secs: Some(secs),
            ..GpuProcess::default()
        }
    }

    #[test]
    fn a_reading_gives_the_users_jobs() {
        let gpu = |index, processes| GpuSample {
            index,
            processes,
            ..GpuSample::default()
        };
        let sample = Sample {
            at_ms: 100_000,
            gpus: vec![
                gpu(0, vec![program(11, 10, "me", true, 50)]),
                gpu(1, vec![program(12, 10, "me", true, 40)]),
                gpu(
                    2,
                    vec![
                        program(20, 0, "root", false, 5),
                        program(21, 0, "bob", false, 5),
                    ],
                ),
            ],
            ..Sample::default()
        };
        let jobs = running(&sample, &["root".to_string()]).unwrap();
        assert_eq!(jobs.len(), 2);
        assert_eq!(
            (jobs[0].pid, &jobs[0].gpus, jobs[0].started_at),
            (10, &vec![0, 1], Some(50_000))
        );
        assert_eq!(jobs[1].name, "root, PID 20");
    }

    #[test]
    fn a_failed_reading_tells_nothing() {
        let lost = Sample {
            error: Some("The connection closed.".into()),
            ..Sample::default()
        };
        assert_eq!(running(&lost, &[]), None);
        assert_eq!(running(&Sample::default(), &[]), None); // nvidia-smi gave nothing
        let no_programs = Sample {
            gpus: vec![GpuSample::default()],
            programs_unknown: true,
            ..Sample::default()
        };
        assert_eq!(running(&no_programs, &[]), None);
    }
}
