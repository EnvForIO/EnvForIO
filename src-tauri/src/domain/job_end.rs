//! Has a job ended? Told from readings of its machine, which only show
//! what runs now.
//!
//! Notable rules:
//! - only a good reading counts: a lost connection says nothing
//! - it has to be missing twice, 10 s apart: nvidia-smi sometimes skips a
//!   program
//! - a process id seen again counts as the same job only if it did not
//!   start long after the job was last seen: ids are used again

use crate::entity::monitor::Sample;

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
    pub started_at: i64,
}

/// A job followed so far.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FollowedJob {
    pub id: i64,
    pub pid: u32,
    pub gpus: Vec<u32>,
    pub started_at: i64,
    pub last_seen_at: i64,
    pub missed_at: Option<i64>,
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
/// nvidia-smi gave nothing).
pub fn running(sample: &Sample, my_names: &[String]) -> Option<Vec<RunningJob>> {
    if sample.error.is_some() || sample.gpus.is_empty() {
        return None;
    }
    let mut jobs: Vec<RunningJob> = Vec::new();
    for gpu in &sample.gpus {
        for p in &gpu.processes {
            if !p.mine && !my_names.contains(&p.user) {
                continue;
            }
            let pid = if p.job == 0 { p.pid } else { p.job };
            let ran = i64::try_from(p.running_secs.unwrap_or(0)).unwrap_or(0) * 1000;
            let started_at = read_at(sample) - ran;
            match jobs.iter_mut().find(|j| j.pid == pid) {
                Some(job) => {
                    job.started_at = job.started_at.min(started_at);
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
                    started_at,
                }),
            }
        }
    }
    Some(jobs)
}

pub fn is_same(followed: &FollowedJob, seen: &RunningJob) -> bool {
    followed.pid == seen.pid && seen.started_at <= followed.last_seen_at + SAME_JOB_MS
}

/// What a reading at `at` says of a followed job.
pub fn fate(followed: &FollowedJob, seen: &[RunningJob], at: i64) -> Fate {
    if seen.iter().any(|s| is_same(followed, s)) {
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
            gpus: vec![0],
            started_at: 0,
            last_seen_at: 600_000,
            missed_at,
        }
    }

    fn seen(pid: u32, started_at: i64) -> RunningJob {
        RunningJob {
            pid,
            name: "train.py".into(),
            gpus: vec![0],
            started_at,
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
        assert!(!is_same(&followed(None), &seen(7, days_later)));
        // A launcher's next worker, or a clock a little off.
        assert!(is_same(&followed(None), &seen(7, 630_000)));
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
            (10, &vec![0, 1], 50_000)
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
    }
}
