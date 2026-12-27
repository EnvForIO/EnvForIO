//! The signed-in user's own GPU programs: what each is called and which of
//! them are one job.
//!
//! A run on several cards is one process per card. They are told to belong
//! together by who started them: rank 0 (a GPU program itself), or a
//! launcher such as torchrun. The process group does not tell: torchrun may
//! give each worker a group of its own.

use std::collections::HashMap;

use crate::entity::monitor::GpuProcess;

/// Programs that start the workers of one run, by the start of their name.
/// Anything else (a shell, tmux, Jupyter) starts unrelated programs.
const LAUNCHERS: [&str; 9] = [
    "python",
    "pt_", // PyTorch names its own processes pt_main_thread, pt_elastic
    "torchrun",
    "accelerate",
    "deepspeed",
    "mpirun",
    "orterun",
    "prterun",
    "srun",
];

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct OwnProgram {
    pub pid: u32,
    pub parent: u32,
    pub name: String,
}

fn base(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// "python -u /home/me/train.py --key x" -> "train.py". Only the script's
/// (or module's, or program's) name: arguments can hold secrets.
fn program_name(args: &str) -> String {
    let words: Vec<&str> = args.split_whitespace().collect();
    let program = words.first().copied().map(base).unwrap_or_default();
    if !program.starts_with("python") {
        return program.to_string();
    }
    let mut rest = words[1..].iter().copied();
    while let Some(word) = rest.next() {
        match word {
            "-m" => return rest.next().unwrap_or(program).to_string(),
            "-c" => break, // code, not a name
            "-W" | "-X" => {
                rest.next(); // these take a value
            }
            _ if word.starts_with('-') => {}
            _ => return base(word).to_string(),
        }
    }
    program.to_string()
}

/// "pid ppid uid args..." of one of the user's own programs.
pub fn parse_own(line: &str) -> Option<OwnProgram> {
    let mut f = line.split_whitespace();
    let pid = f.next()?.parse().ok()?;
    let parent = f.next()?.parse().ok()?;
    f.next()?; // uid: the script already picked the user's own
    let args = f.collect::<Vec<_>>().join(" ");
    Some(OwnProgram {
        pid,
        parent,
        name: program_name(&args),
    })
}

/// "pid name" of a program that started one of them.
pub fn parse_parent(line: &str) -> Option<(u32, String)> {
    let (pid, name) = line.trim().split_once(char::is_whitespace)?;
    Some((pid.parse().ok()?, name.trim().to_string()))
}

/// Marks `process` as the user's own, with its name and job, if it is.
pub fn claim(process: &mut GpuProcess, own: &[OwnProgram], parents: &HashMap<u32, String>) {
    let Some(program) = own.iter().find(|o| o.pid == process.pid) else {
        return;
    };
    let launched = own.iter().any(|o| o.pid == program.parent)
        || parents
            .get(&program.parent)
            .is_some_and(|name| LAUNCHERS.iter().any(|l| name.starts_with(l)));
    process.mine = true;
    process.name = program.name.clone();
    process.job = if launched {
        program.parent
    } else {
        program.pid
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_program_is_named_without_its_arguments() {
        for (args, name) in [
            ("python train.py --api-key hunter2", "train.py"),
            (
                "/opt/conda/bin/python3.11 -u /home/me/run/eval.py",
                "eval.py",
            ),
            (
                "python -m ipykernel_launcher -f /run/k.json",
                "ipykernel_launcher",
            ),
            ("python -W ignore train.py", "train.py"),
            ("python -c import torch; secret()", "python"),
            ("python", "python"),
            ("/usr/bin/gmx mdrun -v", "gmx"),
            ("", ""),
        ] {
            assert_eq!(program_name(args), name, "{args}");
        }
    }

    fn job(pid: u32, own: &[OwnProgram], parents: &HashMap<u32, String>) -> u32 {
        let mut p = GpuProcess {
            pid,
            ..GpuProcess::default()
        };
        claim(&mut p, own, parents);
        p.job
    }

    fn own(pid: u32, parent: u32) -> OwnProgram {
        OwnProgram {
            pid,
            parent,
            name: "train.py".into(),
        }
    }

    #[test]
    fn workers_of_one_launcher_are_one_job() {
        let programs = [own(11, 10), own(12, 10)];
        let parents = HashMap::from([(10, "torchrun".to_string())]);
        assert_eq!(job(11, &programs, &parents), 10);
        assert_eq!(job(12, &programs, &parents), 10);
    }

    #[test]
    fn rank_zero_and_the_ranks_it_starts_are_one_job() {
        let programs = [own(20, 5), own(21, 20)];
        let parents = HashMap::from([(5, "bash".to_string()), (20, "python".to_string())]);
        assert_eq!(job(20, &programs, &parents), 20);
        assert_eq!(job(21, &programs, &parents), 20);
    }

    #[test]
    fn programs_from_one_shell_stay_apart() {
        let programs = [own(31, 5), own(32, 5)];
        let parents = HashMap::from([(5, "bash".to_string())]);
        assert_eq!(job(31, &programs, &parents), 31);
        assert_eq!(job(32, &programs, &parents), 32);
    }

    #[test]
    fn someone_elses_program_is_not_claimed() {
        let mut p = GpuProcess {
            pid: 99,
            user: "bob".into(),
            ..GpuProcess::default()
        };
        claim(&mut p, &[own(31, 5)], &HashMap::new());
        assert!(!p.mine && p.name.is_empty());
    }
}
