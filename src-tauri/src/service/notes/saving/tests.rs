//! Writes that stop halfway, and what a power cut leaves.

use super::*;
use crate::service::notes::swap::{in_place, Swapped, FAIL_AFTER};

struct Bench {
    notes: tempfile::TempDir,
    safety: tempfile::TempDir,
    path: PathBuf,
}

impl Bench {
    fn new() -> Self {
        let notes = tempfile::tempdir().unwrap();
        Self {
            path: notes.path().join("n.md"),
            notes,
            safety: tempfile::tempdir().unwrap(),
        }
    }

    fn records(&self) -> usize {
        fs::read_dir(self.safety.path()).unwrap().count()
    }

    fn start(&self) -> Vec<PathBuf> {
        mend_all(self.safety.path(), self.notes.path(), To::New)
    }

    fn write(&self, old: &[u8], new: &[u8]) -> io::Result<Swapped> {
        in_place(&self.path, old, new, self.safety.path())
    }
}

/// Some text of `size` bytes; another one for each `seed`.
fn text(size: usize, seed: usize) -> Vec<u8> {
    let word = |i: usize| format!("{:x} ", i * 7919 + seed * 104_729);
    let words: String = (0..size / 2 + 1).map(word).collect();
    words.as_bytes()[..size].to_vec()
}

fn failing(after: usize, also_putting_back: bool, work: impl FnOnce()) {
    FAIL_AFTER.set(Some((after, also_putting_back)));
    work();
    FAIL_AFTER.set(None);
}

#[test]
fn a_write_that_stops_anywhere_leaves_a_whole_text() {
    let small = [(0, 30), (30, 0), (40, 25), (25, 40), (33, 33)];
    let large = [(73_960, 80_123), (200_000, 5), (9000, 300_000)];
    for (old, new) in small.into_iter().chain(large) {
        let (old, new) = (text(old, 1), text(new, 2));
        let every = if new.len() < 100 { 1 } else { new.len() / 29 };
        for after in (0..=new.len()).step_by(every) {
            for also_putting_back in [false, true] {
                let bench = Bench::new();
                fs::write(&bench.path, &old).unwrap();
                failing(after, also_putting_back, || {
                    assert!(bench.write(&old, &new).is_err(), "{after}");
                });
                let context = format!("{after} of {}, {also_putting_back}", new.len());
                if !also_putting_back {
                    assert_eq!(fs::read(&bench.path).unwrap(), old, "{context}");
                    assert_eq!(bench.records(), 0, "{context}");
                    continue;
                }
                assert_eq!(bench.records(), 1, "{context}");
                // The next try, while it runs, builds on the old text again.
                if after % 2 == 0 {
                    mend(bench.safety.path(), &bench.path, To::Old).unwrap();
                    assert_eq!(fs::read(&bench.path).unwrap(), old, "{context}");
                    assert_eq!(bench.write(&old, &new).unwrap(), Swapped::Done);
                } else {
                    assert!(bench.start().is_empty(), "{context}");
                }
                assert_eq!(fs::read(&bench.path).unwrap(), new, "{context}");
                assert_eq!(bench.records(), 0, "{context}");
            }
        }
    }
}

#[test]
fn whatever_a_power_cut_leaves_the_new_text_comes_back() {
    let mut seed = 1usize;
    let mut roll = |sides: usize| {
        seed = seed * 48_271 % 2_147_483_647;
        seed % sides.max(1)
    };
    for round in 0..600 {
        let (old, new) = (text(roll(40_000), round), text(roll(40_000), round + 1));
        let longest = old.len().max(new.len());
        let block = [1, 512, 4096][roll(3)];
        let mut now = Vec::new();
        for start in (0..longest).step_by(block) {
            let from = |text: &[u8]| {
                let end = (start + block).min(text.len());
                text.get(start..end).unwrap_or_default().to_vec()
            };
            let mut part = match (round % 5, roll(3)) {
                (0, _) => from(&new),                        // in order, cut off below
                (1, 0) | (4, 0) => vec![0; block],           // never reached the disk
                (2, _) if start < longest / 2 => from(&old), // the end came first
                (3 | 4, 1) => from(&old),                    // in any order
                _ => from(&new),
            };
            if part.len() < block && start + block < longest {
                part.resize(block, 0);
            }
            now.extend(part);
        }
        now.truncate(longest);
        if round % 5 == 0 || roll(4) == 0 {
            now.truncate(roll(now.len()));
        }

        let bench = Bench::new();
        begin(bench.safety.path(), &bench.path, &old, &new).unwrap();
        fs::write(&bench.path, &now).unwrap();
        assert!(bench.start().is_empty(), "a copy of our own, {round}");
        assert_eq!(fs::read(&bench.path).unwrap(), new, "{round}");
        assert_eq!(bench.records(), 0);
    }
}

#[test]
fn what_someone_else_wrote_is_kept_beside_it() {
    let bench = Bench::new();
    begin(bench.safety.path(), &bench.path, b"the old", b"the new one").unwrap();
    fs::write(&bench.path, "the old, and theirs").unwrap();
    let copies = bench.start();
    assert_eq!(fs::read(&bench.path).unwrap(), b"the new one");
    assert_eq!(fs::read(&copies[0]).unwrap(), b"the old, and theirs");
    // Gone altogether: also then nothing is dropped.
    begin(bench.safety.path(), &bench.path, b"the old", b"the new one").unwrap();
    fs::remove_file(&bench.path).unwrap();
    assert!(bench.start().is_empty());
    assert_eq!(fs::read(&bench.path).unwrap(), b"the new one");
}

#[test]
fn a_record_stays_while_it_cannot_be_mended() {
    let bench = Bench::new();
    fs::write(&bench.path, "old").unwrap();
    failing(1, true, || {
        assert!(bench.write(b"old", b"the new").is_err());
        assert!(bench.start().is_empty());
        assert!(mend(bench.safety.path(), &bench.path, To::Old).is_err());
    });
    assert_eq!(bench.records(), 1);
    bench.start();
    assert_eq!(fs::read(&bench.path).unwrap(), b"the new");
}

/// On a disk that really is full: `ENVFORIO_SMALL_DISK` is a folder on a
/// drive of 256 kB (see docs/developer/data-persistence.md).
#[test]
#[ignore = "needs a small drive"]
fn a_full_disk_leaves_a_whole_text() {
    let folder = PathBuf::from(std::env::var("ENVFORIO_SMALL_DISK").unwrap());
    let safety = tempfile::tempdir().unwrap();
    let path = folder.join("n.md");
    let mut full = 0;
    for free in (0..120_000).step_by(1777) {
        let old = text(40_000, free);
        let new = text(40_000 + 90_000, free + 1);
        fs::write(&path, &old).unwrap();
        // Fill the drive but for `free` bytes.
        let filler = folder.join("filler");
        let mut size = 0;
        while fs::write(&filler, vec![1; size + 4096]).is_ok() {
            size += 4096;
        }
        fs::write(&filler, vec![1; size.saturating_sub(free)]).unwrap();
        let result = in_place(&path, &old, &new, safety.path());
        let now = fs::read(&path).unwrap();
        full += usize::from(result.is_err());
        match result {
            Ok(_) => assert_eq!(now, new),
            Err(_) if now == old => {}
            Err(_) => assert_eq!(fs::read_dir(safety.path()).unwrap().count(), 1),
        }
        fs::remove_file(&filler).unwrap();
        mend_all(safety.path(), &folder, To::New);
        let now = fs::read(&path).unwrap();
        assert!(now == old || now == new);
        assert_eq!(fs::read_dir(safety.path()).unwrap().count(), 0);
    }
    println!("the disk was full {full} times");
    assert!(full > 20);
}
