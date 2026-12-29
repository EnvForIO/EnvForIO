//! A damaged `reviews.db` moved aside, as `reviews_old_<date>.db`: someone
//! may still get something out of it. The user is told once, and it is
//! deleted after a month: what is in it is confidential.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use chrono::{Duration, Local, NaiveDateTime};
use rusqlite::Connection;

use crate::errors::AppResult;
use crate::service::settings;

const TIME: &str = "%Y-%m-%d_%H%M%S";
const KEPT: i64 = 30; // days
const TOLD: &str = "reviews_old_told"; // the name of the last one told of
const JOURNAL: &str = "-journal"; // SQLite would read an old one into the new file

fn with_journal(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(JOURNAL);
    name.into()
}

/// Moves the file at `path` out of the way, never over another.
pub(super) fn set_aside(path: &Path) -> io::Result<()> {
    let now = Local::now().naive_local();
    let free = (0..)
        .map(|n| (now + Duration::seconds(n)).format(TIME).to_string())
        .map(|time| path.with_file_name(format!("reviews_old_{time}.db")))
        .find(|to| !to.exists())
        .expect("some second is free");
    let journal = with_journal(path);
    if journal.exists() {
        fs::rename(&journal, with_journal(&free))?;
    }
    fs::rename(path, free)
}

/// Those there are, the oldest first, with when they were moved.
fn old_ones(path: &Path) -> Vec<(NaiveDateTime, PathBuf)> {
    let Some(files) = path.parent().and_then(|folder| fs::read_dir(folder).ok()) else {
        return Vec::new();
    };
    let mut old: Vec<_> = files
        .flatten()
        .filter_map(|file| {
            let name = file.file_name().into_string().ok()?;
            let time = name.strip_prefix("reviews_old_")?.strip_suffix(".db")?;
            Some((NaiveDateTime::parse_from_str(time, TIME).ok()?, file.path()))
        })
        .collect();
    old.sort();
    old
}

/// Deletes those that have been there for a month.
pub(super) fn delete_old(path: &Path, now: NaiveDateTime) {
    for (moved, old) in old_ones(path) {
        if moved < now - Duration::days(KEPT) {
            let _ = fs::remove_file(with_journal(&old));
            if let Err(e) = fs::remove_file(&old) {
                log::warn!("an old file of reviews was not deleted: {e}");
            }
        }
    }
}

/// Where the last one is, the first time this is asked. `path` is that of
/// the file in use.
pub fn take_untold(conn: &Connection, path: &Path) -> AppResult<Option<String>> {
    let Some((_, last)) = old_ones(path).pop() else {
        return Ok(None);
    };
    let name = last.file_name().unwrap_or_default().to_string_lossy();
    if settings::get(conn, TOLD)?.as_deref() == Some(&*name) {
        return Ok(None);
    }
    settings::put(conn, TOLD, &name)?;
    Ok(Some(last.display().to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn it_is_told_once_and_deleted_after_a_month() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("reviews.db");
        let conn = open_in_memory();
        assert_eq!(take_untold(&conn, &path).unwrap(), None);
        fs::write(&path, "one").unwrap();
        fs::write(with_journal(&path), "its journal").unwrap();
        set_aside(&path).unwrap();
        assert!(!path.exists() && !with_journal(&path).exists());
        fs::write(&path, "two").unwrap();
        set_aside(&path).unwrap(); // in the same second
        assert_eq!(old_ones(&path).len(), 2);

        let told = take_untold(&conn, &path).unwrap().unwrap();
        assert_eq!(fs::read(told).unwrap(), b"two");
        assert_eq!(take_untold(&conn, &path).unwrap(), None);

        fs::write(folder.path().join("reviews_old_mine.db"), "not ours").unwrap();
        let now = Local::now().naive_local();
        delete_old(&path, now + Duration::days(29));
        assert_eq!(old_ones(&path).len(), 2);
        delete_old(&path, now + Duration::days(31));
        assert_eq!(fs::read_dir(folder.path()).unwrap().count(), 1);
    }
}
