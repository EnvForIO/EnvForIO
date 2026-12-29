//! Starting again after the database was lost: from a backup, or empty.
//!
//! The old file is never written to or deleted. It is moved aside first,
//! with the files SQLite keeps next to it, as `envio_old_<date>.db`; nothing
//! in EnvForIO ever touches those again. If a step fails, everything is put
//! back where it was.

use std::fs;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Local};
use serde::Serialize;
use specta::Type;

use super::backup::{self, Backup, TIME};
use super::trouble::Kind;
use crate::domain::day::day_of_ms;
use crate::errors::{AppError, AppResult};
use crate::service::machines::jobs;
use crate::service::submissions::reminders;

/// What SQLite keeps next to a database, itself ("") included.
pub const PARTS: [&str; 4] = ["", "-journal", "-wal", "-shm"];

/// Told to the user once EnvForIO has started.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Rescued {
    pub backup_of: Option<i64>, // Unix milliseconds; None: started empty
    pub kept: Option<String>,   // the old file's path now; None: there was none
}

#[derive(Debug, Clone, PartialEq)]
pub enum Usable {
    Newest(Backup),
    None,
    Unknown(String), // why they could not be checked: not the same as none
}

/// `path` with `end` after its extension: envio.db-wal.
pub fn part(path: &Path, end: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(end);
    name.into()
}

/// The newest backup that opens, passes the check and can be brought up to
/// date. Each is tried on a copy.
pub fn newest_usable(folder: &Path) -> Usable {
    let mut unknown = None;
    for backup in backup::list(folder) {
        match backup::prepare(folder, &backup) {
            Ok(_) => return Usable::Newest(backup),
            Err(t) => {
                log::warn!("the backup {} cannot be used: {}", backup.name, t.why);
                if !matches!(t.kind, Kind::Damaged | Kind::Failed | Kind::Newer) {
                    unknown.get_or_insert(t.why);
                }
            }
        }
    }
    unknown.map_or(Usable::None, Usable::Unknown)
}

/// Puts the backup in the place of the database at `path`.
pub fn restore(path: &Path, backup: &Backup, now: DateTime<Local>) -> AppResult<Rescued> {
    let folder = backup::folder(path);
    // All that can go wrong with the backup does so before the old file moves.
    let prepared = backup::prepare(&folder, backup)?;
    // Jobs running back then would now be reported as just ended.
    jobs::forget_all(&prepared.source)?;
    let ms = now.timestamp_millis();
    reminders::skip_past(&prepared.source, day_of_ms(ms), ms)?;
    let side = prepared.close();
    let flushed = fs::OpenOptions::new().write(true).open(side.path());
    flushed
        .and_then(|f| f.sync_all())
        .map_err(|e| failed("the backup could not be copied", &e))?;

    let moved = set_aside(path, now)?;
    if let Err(e) = fs::rename(side.path(), path) {
        moved.undo();
        return Err(failed("the backup could not be put in place", &e));
    }
    Ok(moved.told(Some(backup.made_at)))
}

/// Makes an empty database at `path`; only ever when the user asks for it.
pub fn start_empty(path: &Path, now: DateTime<Local>) -> AppResult<Rescued> {
    let moved = set_aside(path, now)?;
    if let Err(t) = super::create(path) {
        for end in PARTS {
            let _ = fs::remove_file(part(path, end)); // of the new one
        }
        moved.undo();
        return Err(t.into());
    }
    Ok(moved.told(None))
}

fn failed(what: &str, e: &std::io::Error) -> AppError {
    AppError::invalid(format!("{what}: {e}"))
}

struct Moved {
    files: Vec<(PathBuf, PathBuf)>, // from, to
}

/// Moves the database at `path` out of the way, or leaves all as it was.
fn set_aside(path: &Path, now: DateTime<Local>) -> AppResult<Moved> {
    let name = |n: u32| match n {
        1 => format!("envio_old_{}.db", now.format(TIME)),
        _ => format!("envio_old_{}_{n}.db", now.format(TIME)),
    };
    // Renaming replaces what has the name: take one nothing has.
    let free = (1..)
        .map(|n| path.with_file_name(name(n)))
        .find(|to| PARTS.iter().all(|end| !part(to, end).exists()))
        .expect("some number is free");
    let mut moved = Moved { files: Vec::new() };
    for end in PARTS {
        let (from, to) = (part(path, end), part(&free, end));
        if !from.exists() {
            continue;
        }
        if let Err(e) = fs::rename(&from, &to) {
            moved.undo();
            return Err(failed("the old database could not be moved aside", &e));
        }
        moved.files.push((from, to));
    }
    Ok(moved)
}

impl Moved {
    fn undo(&self) {
        for (from, to) in self.files.iter().rev() {
            if let Err(e) = fs::rename(to, from) {
                log::error!("{} could not be moved back: {e}", to.display());
            }
        }
    }

    fn told(&self, backup_of: Option<i64>) -> Rescued {
        Rescued {
            backup_of,
            kept: self.files.first().map(|(_, to)| to.display().to_string()),
        }
    }
}

#[cfg(test)]
mod tests;
