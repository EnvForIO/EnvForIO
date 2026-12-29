//! The words of reviews and the passages of points, in `reviews.db` beside
//! the database: they are confidential, so the backups leave them out.
//!
//! Notable rules:
//! - a text is known by a random key that a row of the database holds. An
//!   edited text gets a new key: undo brings the old key back, and a database
//!   restored from a backup can miss a text but never show a wrong one
//! - a text whose row was deleted stays for Undo until the next start
//! - one whose row is missing for another reason (a backup was restored, the
//!   database was lost) stays for a month, in case the row comes back
//! - unlike the index of papers this cannot be made again: a damaged file is
//!   moved aside, and one that cannot be opened is an error, not empty

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::{DateTime, Local};
use rusqlite::{params, Connection, ErrorCode};

use super::aside;
use crate::errors::{AppError, AppResult};

const VERSION: i64 = 1;
const SCHEMA: &str = "
    CREATE TABLE texts (
        key     TEXT    PRIMARY KEY,
        text    TEXT    NOT NULL,
        gone    INTEGER NOT NULL DEFAULT 0, -- its row was deleted by the user
        lost_at INTEGER                     -- its row is missing since, Unix ms
    );";
const KEPT_LOST: i64 = 30 * 24 * 3_600_000; // ms

pub struct Texts {
    path: Option<PathBuf>,           // None: in memory
    conn: Mutex<Option<Connection>>, // opened when first needed
}

/// The file beside the database at `path`.
pub fn beside(path: &Path) -> PathBuf {
    path.with_file_name("reviews.db")
}

fn set_up(conn: &Connection) -> rusqlite::Result<()> {
    // No -wal: what is deleted is not to stay in another file. What was
    // there is written over.
    conn.pragma_update(None, "journal_mode", "DELETE")?;
    conn.pragma_update(None, "secure_delete", "ON")?;
    let version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
    if version == 0 {
        conn.execute_batch(&format!(
            "BEGIN; {SCHEMA} PRAGMA user_version = {VERSION}; COMMIT;"
        ))?;
    }
    let health: String = conn.query_row("PRAGMA quick_check(1)", [], |r| r.get(0))?;
    if health != "ok" {
        return Err(rusqlite::Error::InvalidQuery);
    }
    conn.query_row("SELECT count(gone + lost_at) FROM texts", [], |_| Ok(()))
}

fn open_file(path: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open(path)?;
    set_up(&conn)?;
    Ok(conn)
}

fn is_damaged(e: &rusqlite::Error) -> bool {
    let code = e.sqlite_error_code();
    matches!(e, rusqlite::Error::InvalidQuery)
        || matches!(
            code,
            Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase)
        )
}

/// Opens it. A damaged file is kept under another name.
fn open_or_begin(path: &Path) -> rusqlite::Result<Connection> {
    match open_file(path) {
        Err(e) if is_damaged(&e) => {
            log::error!("the file of the reviews is damaged and moved aside: {e}");
            match aside::set_aside(path) {
                Ok(()) => open_file(path),
                Err(why) => {
                    log::error!("it could not be moved: {why}");
                    Err(e)
                }
            }
        }
        opened => opened,
    }
}

impl Texts {
    pub fn open(path: &Path) -> Self {
        Self {
            path: Some(path.to_path_buf()),
            conn: Mutex::new(None),
        }
    }

    #[cfg(test)]
    pub fn in_memory() -> Self {
        Self {
            path: None,
            conn: Mutex::new(None),
        }
    }

    fn with<T>(&self, work: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> AppResult<T> {
        let mut conn = self
            .conn
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if conn.is_none() {
            let opened = match &self.path {
                Some(path) => open_or_begin(path),
                None => Connection::open_in_memory().and_then(|c| set_up(&c).map(|()| c)),
            };
            *conn = Some(opened.map_err(|e| {
                log::error!("the file of the reviews did not open: {e}");
                AppError::invalid(
                    "the file with the reviews (reviews.db) cannot be opened. If another \
                     program is using it, close that, then try again.",
                )
            })?);
        }
        let result = work(conn.as_ref().expect("just opened"));
        if result.as_ref().is_err_and(is_damaged) {
            *conn = None; // the next use looks at the file
        }
        Ok(result?)
    }

    fn write<T>(&self, work: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> AppResult<T> {
        self.with(|conn| {
            let tx = conn.unchecked_transaction()?;
            let done = work(&tx)?;
            tx.commit()?;
            Ok(done)
        })
    }

    /// Keeps these: (key, text).
    pub fn put(&self, texts: &[(String, &str)]) -> AppResult<()> {
        if texts.is_empty() {
            return Ok(());
        }
        self.write(|conn| {
            let mut insert = conn.prepare("INSERT INTO texts (key, text) VALUES (?1, ?2)")?;
            for (key, text) in texts {
                insert.execute(params![key, text])?;
            }
            Ok(())
        })
    }

    /// Those that are there, by key.
    pub fn get(&self, keys: &[String]) -> AppResult<HashMap<String, String>> {
        if keys.is_empty() {
            return Ok(HashMap::new());
        }
        self.with(|conn| {
            let mut stmt = conn.prepare("SELECT text FROM texts WHERE key = ?1")?;
            let mut found = HashMap::new();
            for key in keys {
                let mut rows = stmt.query([key])?;
                if let Some(row) = rows.next()? {
                    found.insert(key.clone(), row.get(0)?);
                }
            }
            Ok(found)
        })
    }

    /// Is there anything to look after? A file is made with the first text.
    fn is_empty(&self) -> bool {
        self.path.as_ref().is_some_and(|path| !path.exists())
    }

    /// The user deleted something: the texts without a row in the database
    /// (`used` are those with one) go at the next start.
    pub fn after_change(&self, used: &HashSet<String>) -> AppResult<()> {
        if self.is_empty() {
            return Ok(());
        }
        self.write(|conn| {
            for (key, _, lost_at) in kept(conn)? {
                if used.contains(&key) {
                    found_again(conn, &key)?; // an undo brought it back
                } else if lost_at.is_none() {
                    conn.execute("UPDATE texts SET gone = 1 WHERE key = ?1", [key])?;
                }
            }
            Ok(())
        })
    }

    /// The database is another one now: nobody deleted what is missing in it.
    pub fn after_restore(&self, used: &HashSet<String>, now: i64) -> AppResult<()> {
        if self.is_empty() {
            return Ok(());
        }
        self.write(|conn| {
            for (key, gone, _) in kept(conn)? {
                if used.contains(&key) {
                    found_again(conn, &key)?;
                } else if !gone {
                    lost(conn, &key, now)?;
                }
            }
            Ok(())
        })
    }

    /// At the start, when nothing can be undone any more: deletes the texts
    /// of rows that are gone for good.
    pub fn tidy(&self, used: &HashSet<String>, now: i64) -> AppResult<()> {
        if let (Some(path), Some(now)) = (&self.path, DateTime::from_timestamp_millis(now)) {
            aside::delete_old(path, now.with_timezone(&Local).naive_local());
        }
        if self.is_empty() {
            return Ok(());
        }
        self.write(|conn| {
            for (key, gone, lost_at) in kept(conn)? {
                if used.contains(&key) {
                    found_again(conn, &key)?;
                } else if gone || lost_at.is_some_and(|at| at < now - KEPT_LOST) {
                    conn.execute("DELETE FROM texts WHERE key = ?1", [key])?;
                } else {
                    lost(conn, &key, now)?;
                }
            }
            Ok(())
        })
    }
}

/// (key, gone, lost_at)
type Kept = (String, bool, Option<i64>);

fn kept(conn: &Connection) -> rusqlite::Result<Vec<Kept>> {
    let mut stmt = conn.prepare("SELECT key, gone, lost_at FROM texts")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    rows.collect()
}

fn found_again(conn: &Connection, key: &str) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE texts SET gone = 0, lost_at = NULL
          WHERE key = ?1 AND (gone OR lost_at IS NOT NULL)",
        [key],
    )?;
    Ok(())
}

fn lost(conn: &Connection, key: &str, now: i64) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE texts SET lost_at = ?2 WHERE key = ?1 AND lost_at IS NULL",
        params![key, now],
    )?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Keys

/// A key that no other text has or had.
pub fn new_key(conn: &Connection) -> AppResult<String> {
    Ok(conn.query_row("SELECT lower(hex(randomblob(16)))", [], |r| r.get(0))?)
}

/// The keys that rows of the database hold.
pub fn used(conn: &Connection) -> AppResult<HashSet<String>> {
    let mut stmt =
        conn.prepare("SELECT key FROM submission_reviews UNION ALL SELECT key FROM review_points")?;
    let keys = stmt.query_map([], |r| r.get(0))?;
    Ok(keys.collect::<Result<_, _>>()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    const DAY: i64 = 24 * 3_600_000;

    fn file(folder: &tempfile::TempDir) -> PathBuf {
        beside(&folder.path().join("envio.db"))
    }

    fn used(keys: &[&str]) -> HashSet<String> {
        keys.iter().map(|k| k.to_string()).collect()
    }

    fn there(texts: &Texts) -> String {
        let keys = ["a", "b", "c"].map(String::from);
        let found = texts.get(&keys).unwrap();
        keys.iter()
            .filter_map(|k| found.get(k))
            .cloned()
            .collect::<Vec<_>>()
            .join(" ")
    }

    fn filled(path: &Path) -> Texts {
        let texts = Texts::open(path);
        let three = [("a", "one"), ("b", "two"), ("c", "three")];
        let three = three.map(|(key, text)| (key.to_string(), text));
        texts.put(&three).unwrap();
        texts
    }

    #[test]
    fn deleted_ones_go_at_the_next_start_and_not_before() {
        let folder = tempfile::tempdir().unwrap();
        let path = file(&folder);
        Texts::open(&path).tidy(&used(&[]), 0).unwrap();
        assert!(!path.exists()); // no file for nothing

        let texts = filled(&path);
        texts.after_change(&used(&["a", "b"])).unwrap();
        assert_eq!(there(&texts), "one two three");
        drop(texts);

        let texts = Texts::open(&path);
        texts.tidy(&used(&["a", "b"]), 0).unwrap();
        assert_eq!(there(&texts), "one two");
        drop(texts);
        let bytes = std::fs::read(&path).unwrap();
        assert!(!String::from_utf8_lossy(&bytes).contains("three"));
        assert!(!path.with_file_name("reviews.db-journal").exists());
    }

    #[test]
    fn an_undo_after_a_delete_keeps_it() {
        let folder = tempfile::tempdir().unwrap();
        let texts = filled(&file(&folder));
        texts.after_change(&used(&["a"])).unwrap();
        texts.tidy(&used(&["a", "b", "c"]), 0).unwrap(); // all undone
        texts.tidy(&used(&["a", "b", "c"]), DAY).unwrap();
        assert_eq!(there(&texts), "one two three");
    }

    #[test]
    fn after_a_restore_nothing_is_lost_for_a_month() {
        let folder = tempfile::tempdir().unwrap();
        let texts = filled(&file(&folder));
        texts.after_restore(&used(&["a"]), 0).unwrap();
        texts.after_change(&used(&["a"])).unwrap(); // another delete
        texts.tidy(&used(&["a"]), 29 * DAY).unwrap();
        assert_eq!(there(&texts), "one two three");
        // The restore is taken back for one of them.
        texts.after_restore(&used(&["a", "b"]), 29 * DAY).unwrap();
        texts.tidy(&used(&["a", "b"]), 31 * DAY).unwrap();
        assert_eq!(there(&texts), "one two");
    }

    #[test]
    fn a_damaged_file_is_moved_aside() {
        let folder = tempfile::tempdir().unwrap();
        let path = file(&folder);
        std::fs::write(&path, "garbage".repeat(2000)).unwrap();
        let texts = filled(&path);
        assert_eq!(there(&texts), "one two three");
        let names = std::fs::read_dir(folder.path()).unwrap();
        let kept = names
            .flatten()
            .filter(|f| f.file_name().to_string_lossy().starts_with("reviews_old_"));
        assert_eq!(kept.count(), 1);
    }

    #[test]
    fn a_file_that_does_not_open_is_an_error() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("missing").join("reviews.db");
        let e = Texts::open(&path)
            .put(&[("a".into(), "secret")])
            .unwrap_err();
        assert!(e.message().contains("cannot be opened"));
        assert!(!e.message().contains("secret"));
    }
}
