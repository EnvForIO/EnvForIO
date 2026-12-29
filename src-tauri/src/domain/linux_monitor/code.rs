//! The code a run was started from: its Git folder, commit and branch, and
//! how many tracked files had changes that were not committed.
//!
//! The script asks Git beside its loop, not in it: a slow disk must not hold
//! up the readings. So an answer can come at any moment, also in the middle
//! of a line that is just being written. It is one piece, written at once,
//! between two bytes that no reading holds; cut out, it leaves the lines as
//! they were:
//!
//! ```text
//! \x01 code TAB pid TAB commit TAB changed TAB branch TAB folder \x02
//! ```
//!
//! `changed` is "-" when Git did not tell in time, `branch` is empty when
//! none is checked out. No answer: no Git, no commit, or not to be read.

use std::collections::HashMap;

use super::parse::Round;
use crate::entity::monitor::{GpuSample, RunCode};

const START: u8 = 1;
const END: u8 = 2;

/// What was found, by the process id of the program it was found for.
pub type Codes = HashMap<u32, RunCode>;

fn is_commit(text: &str) -> bool {
    // SHA-1, or SHA-256 in the repositories that use it.
    matches!(text.len(), 40 | 64) && text.bytes().all(|b| b.is_ascii_hexdigit())
}

fn parse(piece: &str, read_at: i64) -> Option<(u32, RunCode)> {
    // The folder is last: it alone can hold a tab.
    let f: Vec<&str> = piece.splitn(6, '\t').collect();
    let [kind, pid, commit, changed, branch, folder] = f[..] else {
        return None;
    };
    if kind != "code" || !is_commit(commit) || folder.is_empty() {
        return None;
    }
    let code = RunCode {
        folder: folder.to_string(),
        commit: commit.to_ascii_lowercase(),
        branch: Some(branch.to_string()).filter(|b| !b.is_empty()),
        changed: changed.trim().parse().ok(),
        read_at,
    };
    Some((pid.parse().ok()?, code))
}

/// A line as the readings wrote it, without the answers that came into it.
/// Those go to `codes`; the first one for a program stays.
pub fn take(line: &[u8], read_at: i64, codes: &mut Codes) -> String {
    let mut rest = line;
    let mut kept = Vec::with_capacity(line.len());
    while let Some(start) = rest.iter().position(|b| *b == START) {
        kept.extend(&rest[..start]);
        let piece = &rest[start + 1..];
        // Without its end it was cut off: nothing after it can be trusted.
        let Some(end) = piece.iter().position(|b| *b == END) else {
            rest = &[];
            break;
        };
        if let Some((pid, code)) = parse(&String::from_utf8_lossy(&piece[..end]), read_at) {
            codes.entry(pid).or_insert(code);
        }
        rest = &piece[end + 1..];
    }
    kept.extend(rest);
    String::from_utf8_lossy(&kept).into_owned()
}

/// Puts the answers on the user's own programs, and forgets those of
/// programs that are gone: their process ids are used again.
pub fn attach(round: &mut Round, codes: &mut Codes) {
    let programs = |gpus: &[GpuSample]| -> Vec<u32> {
        let all = gpus.iter().flat_map(|g| &g.processes);
        all.filter(|p| p.mine).map(|p| p.pid).collect()
    };
    if !round.programs_unknown {
        let running = programs(&round.gpus);
        codes.retain(|pid, _| running.contains(pid));
    }
    for process in round.gpus.iter_mut().flat_map(|g| &mut g.processes) {
        if process.mine {
            process.code = codes.get(&process.pid).cloned();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::parse::{parse_round, tests::ROUND};
    use super::*;

    const COMMIT: &str = "9f3c2ab41d0e7c5582aa0b1c2d3e4f5061728394";

    fn piece(pid: u32, changed: &str, branch: &str, folder: &str) -> String {
        format!("\x01code\t{pid}\t{COMMIT}\t{changed}\t{branch}\t{folder}\x02")
    }

    fn read(line: &str) -> (String, Codes) {
        let mut codes = Codes::new();
        let kept = take(line.as_bytes(), 5, &mut codes);
        (kept, codes)
    }

    #[test]
    fn an_answer_is_read_and_leaves_the_line_it_came_into() {
        let answer = piece(4242, "3", "main", "/home/alice/seg net");
        let (line, codes) = read(&format!("cpu12 50 0 2{answer}5 400"));
        assert_eq!(line, "cpu12 50 0 25 400");
        assert_eq!(
            codes[&4242],
            RunCode {
                folder: "/home/alice/seg net".into(),
                commit: COMMIT.into(),
                branch: Some("main".into()),
                changed: Some(3),
                read_at: 5,
            }
        );
        // Two at once, before a marker.
        let two = piece(1, "0", "", "/a") + &piece(2, "-", "x", "/b\tc") + "@sample";
        let (line, codes) = read(&two);
        assert_eq!(line, "@sample");
        assert_eq!((&codes[&1].branch, codes[&1].changed), (&None, Some(0)));
        assert_eq!(codes[&2].changed, None);
        assert_eq!(codes[&2].folder, "/b\tc");
    }

    #[test]
    fn an_answer_can_part_a_character_and_hold_bytes_that_are_no_text() {
        let line = "/dev/sdb1 ext4 1 1 1 0% /données".as_bytes();
        let at = line.iter().position(|b| *b > 127).unwrap() + 1;
        let mut bytes = line[..at].to_vec();
        bytes.extend(b"\x01code\t7\t");
        bytes.extend(COMMIT.as_bytes());
        bytes.extend(b"\t0\tmain\t/data/\xff\x02");
        bytes.extend(&line[at..]);
        let mut codes = Codes::new();
        assert_eq!(take(&bytes, 0, &mut codes).as_bytes(), line);
        assert_eq!(codes[&7].folder, "/data/\u{fffd}");
    }

    #[test]
    fn what_is_no_answer_says_nothing() {
        for wrong in [
            "\x01code\t7\tfatal: not a git repository\t0\tmain\t/a\x02".to_string(),
            piece(7, "0", "main", ""),
            piece(7, "0", "main", "/a").replace("code", "other"),
            piece(7, "0", "main", "/a").replace("\t7\t", "\tx\t"),
            piece(7, "0", "main", "/a").replace('\x02', ""),
            "\x01\x02".into(),
        ] {
            let (line, codes) = read(&format!("ok{wrong}"));
            assert_eq!((line.as_str(), codes.len()), ("ok", 0), "{wrong:?}");
        }
        assert_eq!(read("cpu 1 2").0, "cpu 1 2");
    }

    #[test]
    fn the_answer_stays_with_its_program_until_that_is_gone() {
        let mut codes = Codes::new();
        take(piece(4242, "0", "main", "/a").as_bytes(), 1, &mut codes);
        // Not the user's own: never asked for, and not shown either.
        take(piece(777, "0", "main", "/b").as_bytes(), 1, &mut codes);
        // A later answer for the same program does not count.
        take(piece(4242, "9", "dev", "/a").as_bytes(), 2, &mut codes);

        let mut round = parse_round(ROUND);
        attach(&mut round, &mut codes);
        let seen = &round.gpus[0].processes;
        assert_eq!(seen[0].code.as_ref().unwrap().read_at, 1);
        assert_eq!((seen[1].pid, &seen[1].code), (777, &None));

        // The query for the programs failed: they may well be there.
        let mut unknown = parse_round("@gpu\n@apps\n@apps_failed\n");
        attach(&mut unknown, &mut codes);
        assert_eq!(codes.len(), 1);
        attach(&mut parse_round("@gpu\n@apps\n"), &mut codes);
        assert!(codes.is_empty());
    }
}
