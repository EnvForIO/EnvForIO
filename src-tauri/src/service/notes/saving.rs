//! Both texts of a file while it is written in place, in the app data folder.
//! If EnvForIO ends in the middle of the write, the next start finds them and
//! finishes it.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};

use serde::{Deserialize, Serialize};

use super::swap::{began, write_in_place, BEGAN};

#[derive(Serialize, Deserialize)]
struct Record {
    process: (u32, u64), // its number and when it began
    path: PathBuf,
    old: String, // only UTF-8 is ever written
    new: String,
}

pub struct Saving {
    file: PathBuf,
}

impl Saving {
    pub fn begin(safety: &Path, path: &Path, old: &[u8], new: &[u8]) -> io::Result<Self> {
        static COUNT: AtomicU32 = AtomicU32::new(0);
        let count = COUNT.fetch_add(1, Ordering::Relaxed);
        let process = (std::process::id(), *BEGAN);
        fs::create_dir_all(safety)?;
        let name = format!("{}-{}-{count}.json", process.0, process.1);
        let saving = Self {
            file: safety.join(name),
        };
        let record = Record {
            process,
            path: path.to_path_buf(),
            old: String::from_utf8_lossy(old).into_owned(),
            new: String::from_utf8_lossy(new).into_owned(),
        };
        let write = || -> io::Result<()> {
            let mut file = fs::File::create(&saving.file)?;
            file.write_all(&serde_json::to_vec(&record)?)?;
            file.sync_all()
        };
        write().inspect_err(|_| {
            let _ = fs::remove_file(&saving.file);
        })?;
        Ok(saving)
    }

    pub fn end(self) {
        if let Err(e) = fs::remove_file(&self.file) {
            log::warn!("the record of a save stays: {e}");
        }
    }
}

/// Finishes the writes in `root` that a crash cut off.
pub fn finish_left(safety: &Path, root: &Path) {
    for entry in fs::read_dir(safety).into_iter().flatten().flatten() {
        let bytes = fs::read(entry.path()).ok();
        let record = bytes.and_then(|bytes| serde_json::from_slice::<Record>(&bytes).ok());
        // Half a record: it was cut off before the write began.
        let is_done = record.is_none_or(|record| {
            let is_alive = began(record.process.0) == Some(record.process.1);
            !is_alive && record.path.starts_with(root) && finish(&record)
        });
        if is_done {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// Whether there is nothing left to do for it.
fn finish(record: &Record) -> bool {
    let now = match fs::read(&record.path) {
        Ok(now) => now,
        Err(e) => return e.kind() == io::ErrorKind::NotFound,
    };
    // Whole, old or new, or written by someone else since. What was typed is
    // in a draft too, and goes its usual way.
    if !is_half(&now, record.old.as_bytes(), record.new.as_bytes()) {
        return true;
    }
    log::info!("finishing a save that was cut short");
    write_in_place(&record.path, &now, record.new.as_bytes()).is_ok()
}

/// Whether `now` begins as `new` and goes on as `old`.
fn is_half(now: &[u8], old: &[u8], new: &[u8]) -> bool {
    let same = now.iter().zip(new).take_while(|(a, b)| a == b).count();
    now != new && now != old && now[same..] == *old.get(same..).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn half_a_text_is_told_from_any_other() {
        let (old, new) = (b"the old text, long".as_slice(), b"THE NEW".as_slice());
        assert!(is_half(b"THE old text, long", old, new));
        assert!(is_half(b"THE NEW text, long", old, new));
        for whole in [old, new, b"theirs", b"", b"THE"] {
            assert!(!is_half(whole, old, new));
        }
        assert!(is_half(b"longer t", b"old", b"longer text"));
    }

    #[test]
    fn a_write_cut_short_is_finished() {
        let notes = tempfile::tempdir().unwrap();
        let safety = tempfile::tempdir().unwrap();
        let path = notes.path().join("n.md");
        let record = |now: &str| {
            let record = Record {
                process: (999_999_999, 1),
                path: path.clone(),
                old: "the old text".into(),
                new: "THE NEW".into(),
            };
            let bytes = serde_json::to_vec(&record).unwrap();
            fs::write(safety.path().join("1.json"), bytes).unwrap();
            fs::write(&path, now).unwrap();
            finish_left(safety.path(), notes.path());
            assert_eq!(fs::read_dir(safety.path()).unwrap().count(), 0);
            fs::read_to_string(&path).unwrap()
        };
        assert_eq!(record("THE NEW text"), "THE NEW");
        assert_eq!(record("the old text"), "the old text");
        assert_eq!(record("theirs"), "theirs");
    }
}
