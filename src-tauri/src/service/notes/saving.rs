//! Both texts of a file while it is written in place, in the app data folder.
//!
//! Such a write can stop halfway: the disk is full, the drive is pulled out,
//! the power goes. Then the file holds neither the old nor the new text. So
//! both are on the disk, flushed, before the file is touched, and stay there
//! until the new text is flushed too. As long as there is a record, what the
//! file holds may be our own half of a text: nobody may read it as a note.
//! `mend` first puts a whole text back:
//! - at the next start the new one
//! - while EnvForIO runs the old one, as the new one is still waiting to be
//!   saved and builds on it

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::config::write_whole;
use super::files::{read_patiently, write_new};
use super::swap::{keep, write_in_place};
use crate::domain::notes::text::version;

#[derive(Serialize, Deserialize)]
struct Record {
    path: PathBuf,
    old: String, // only UTF-8 is ever written
    new: String,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum To {
    Old,
    New,
}

fn name_of(path: &Path) -> String {
    format!("{:016x}.json", version(path.to_string_lossy().as_bytes()))
}

/// Before `path` is written.
pub fn begin(safety: &Path, path: &Path, old: &[u8], new: &[u8]) -> io::Result<()> {
    let text = |bytes: &[u8]| String::from_utf8(bytes.to_vec()).map_err(io::Error::other);
    let record = Record {
        path: path.to_path_buf(),
        old: text(old)?,
        new: text(new)?,
    };
    fs::create_dir_all(safety)?;
    write_whole(safety, &name_of(path), &record)
}

/// Only when `path` holds a whole text again, and that is flushed.
pub fn end(safety: &Path, path: &Path) {
    if let Err(e) = fs::remove_file(safety.join(name_of(path))) {
        log::warn!("the record of a save stays: {e}");
    }
}

/// The files that hold half a text, as far as we know.
pub fn broken(safety: &Path) -> Vec<PathBuf> {
    records(safety).into_iter().map(|(_, r)| r.path).collect()
}

fn records(safety: &Path) -> Vec<(PathBuf, Record)> {
    let entries = fs::read_dir(safety).into_iter().flatten().flatten();
    let files = entries.filter(|e| e.path().extension().is_some_and(|x| x == "json"));
    // One that cannot be read stays where it is. It was not flushed when
    // EnvForIO ended, so its file was not touched yet.
    let read = files.filter_map(|entry| {
        let bytes = read_patiently(&entry.path()).ok()?;
        Some((entry.path(), serde_json::from_slice(&bytes).ok()?))
    });
    read.collect()
}

/// Puts a whole text back into `path` if a write there stopped halfway.
/// Returns the name of the note beside it that holds what was found, if that
/// was more than a mix of the two texts. Fails while it cannot be done.
pub fn mend(safety: &Path, path: &Path, to: To) -> io::Result<Option<String>> {
    let file = safety.join(name_of(path));
    let bytes = match fs::read(&file) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        bytes => bytes?,
    };
    match serde_json::from_slice::<Record>(&bytes) {
        Ok(record) if record.path == path => mend_one(&file, &record, to),
        _ => Ok(None),
    }
}

/// All in `root`. Those that cannot be mended keep their record.
pub fn mend_all(safety: &Path, root: &Path, to: To) -> Vec<PathBuf> {
    let mut copies = Vec::new();
    for (file, record) in records(safety) {
        if !record.path.starts_with(root) {
            continue;
        }
        match mend_one(&file, &record, to) {
            Ok(None) => {}
            Ok(Some(name)) => copies.push(record.path.with_file_name(name)),
            Err(e) => log::warn!("a note that was cut off cannot be mended yet: {e}"),
        }
    }
    copies
}

fn mend_one(file: &Path, record: &Record, to: To) -> io::Result<Option<String>> {
    let (path, old, new) = (&record.path, record.old.as_bytes(), record.new.as_bytes());
    let whole = if to == To::New { new } else { old };
    let mut copy = None;
    match fs::read(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => write_new(path, whole)?,
        Err(e) => return Err(e),
        Ok(now) => {
            if now != whole {
                log::info!("mending a note whose save was cut off");
            }
            if !is_ours(&now, old, new) {
                copy = Some(keep_copy(path, &now)?);
            }
            // Also when it holds it already: only this flushes it.
            write_in_place(path, &now, whole).map_err(|failed| failed.error)?;
        }
    }
    fs::remove_file(file)?;
    Ok(copy)
}

fn keep_copy(path: &Path, bytes: &[u8]) -> io::Result<String> {
    let beside = path.parent().unwrap_or(path);
    keep(path, beside, |to| write_new(to, bytes))
}

/// Whether there is nothing in `now` but what the two texts have at the same
/// place, and the zeros of blocks that never reached the disk. That covers a
/// file cut off, and blocks written in any order.
fn is_ours(now: &[u8], old: &[u8], new: &[u8]) -> bool {
    now.iter()
        .enumerate()
        .all(|(at, byte)| *byte == 0 || old.get(at) == Some(byte) || new.get(at) == Some(byte))
}

#[cfg(test)]
mod tests;
