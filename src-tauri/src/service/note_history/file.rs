//! `note-history.db` beside the database: the versions of the notes.
//!
//! - texts are deflated whole, not as differences: one can be deleted, or be
//!   damaged, without the others
//! - it holds the user's texts a second time, so what is deleted is written
//!   over, there is no -wal it could stay in, and no backup has this file
//! - an empty file `note-history_off` beside it means that no versions are
//!   made. Not a row of the database: restoring a backup would turn them on
//!   again without a word
//! - a damaged file is moved aside (`note-history_old.db`) for a month, and a
//!   new one is begun

use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use flate2::{read::DeflateDecoder, write::DeflateEncoder, Compression};
use rusqlite::{Connection, ErrorCode};

const VERSION: i64 = 1;
const SCHEMA: &str = "
    CREATE TABLE notes (
        id      INTEGER PRIMARY KEY,
        root    TEXT NOT NULL,           -- the notes folder
        path    TEXT NOT NULL,           -- in it, the last one it had
        gone_at INTEGER,                 -- deleted then, Unix ms
        form    TEXT NOT NULL DEFAULT '', -- of its file, see `text::form`
        now     INTEGER                  -- hash of its text, if no version has that
    );
    CREATE UNIQUE INDEX notes_there ON notes (root, path) WHERE gone_at IS NULL;
    CREATE TABLE versions (
        id      INTEGER PRIMARY KEY AUTOINCREMENT, -- in the order they were made
        note    INTEGER NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
        at      INTEGER NOT NULL,        -- Unix ms, never before the last one's
        by      TEXT    NOT NULL,        -- see VersionBy
        hash    INTEGER NOT NULL,        -- of the text
        size    INTEGER NOT NULL,        -- of `text`, bytes
        text    BLOB    NOT NULL,        -- deflated UTF-8
        before  INTEGER,                 -- the version `summary` compares it with
        summary TEXT                     -- JSON
    );
    CREATE INDEX versions_note ON versions (note, id);";
/// What EnvForIO wrote last to a note, until it is in a version.
const SAVED: &str = "
    CREATE TABLE IF NOT EXISTS saved (
        root TEXT    NOT NULL,
        path TEXT    NOT NULL,
        hash INTEGER NOT NULL,           -- of the text
        at   INTEGER NOT NULL,           -- Unix ms
        PRIMARY KEY (root, path)
    );";
const OLD_KEPT: Duration = Duration::from_secs(30 * 24 * 3600);

/// The file beside the database at `path`.
pub fn beside(path: &Path) -> PathBuf {
    path.with_file_name("note-history.db")
}

fn old_one(path: &Path) -> PathBuf {
    path.with_file_name("note-history_old.db")
}

fn off_sign(path: &Path) -> PathBuf {
    path.with_file_name("note-history_off")
}

pub fn is_off(path: &Path) -> bool {
    off_sign(path).exists()
}

pub fn turn(path: &Path, on: bool) -> io::Result<()> {
    let sign = off_sign(path);
    match on {
        true => match fs::remove_file(sign) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        },
        false => fs::write(sign, ""),
    }
}

fn journal(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push("-journal");
    name.into()
}

fn set_up(conn: &Connection) -> rusqlite::Result<()> {
    let version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
    if version > VERSION {
        return Err(rusqlite::Error::InvalidQuery); // of a newer EnvForIO
    }
    conn.pragma_update(None, "auto_vacuum", "FULL")?; // the file shrinks, too
    conn.pragma_update(None, "journal_mode", "DELETE")?;
    conn.pragma_update(None, "secure_delete", "ON")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    if version == 0 {
        conn.execute_batch(&format!(
            "BEGIN; {SCHEMA} PRAGMA user_version = {VERSION}; COMMIT;"
        ))?;
    }
    conn.execute_batch(SAVED)?;
    // A history from before notes had one.
    if conn.prepare("SELECT form FROM notes").is_err() {
        conn.execute_batch("ALTER TABLE notes ADD COLUMN form TEXT NOT NULL DEFAULT ''")?;
    }
    if conn.prepare("SELECT now FROM notes").is_err() {
        conn.execute_batch("ALTER TABLE notes ADD COLUMN now INTEGER")?;
    }
    let health: String = conn.query_row("PRAGMA quick_check(1)", [], |r| r.get(0))?;
    if health != "ok" {
        return Err(rusqlite::Error::InvalidQuery);
    }
    conn.query_row(
        "SELECT count(*) FROM notes, versions WHERE notes.id = 0 AND versions.id = 0",
        [],
        |_| Ok(()),
    )
}

pub fn is_damaged(e: &rusqlite::Error) -> bool {
    let code = e.sqlite_error_code();
    matches!(e, rusqlite::Error::InvalidQuery)
        || matches!(
            code,
            Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase)
        )
}

pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open(path)?;
    conn.busy_timeout(Duration::from_millis(500))?;
    set_up(&conn)?;
    Ok(conn)
}

#[cfg(test)]
pub fn in_memory() -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    set_up(&conn).unwrap();
    conn
}

/// Moves a damaged file out of the way. Of several only the last is kept.
pub fn set_aside(path: &Path) -> io::Result<()> {
    let _ = fs::remove_file(journal(path)); // it would be read into the new one
    match fs::remove_file(old_one(path)) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
        _ => {}
    }
    fs::rename(path, old_one(path))?;
    // A rename keeps the old time, and the month begins now.
    let moved = fs::OpenOptions::new().write(true).open(old_one(path));
    if let Err(e) = moved.and_then(|file| file.set_modified(SystemTime::now())) {
        log::warn!("the old history has no new date: {e}");
    }
    Ok(())
}

pub fn delete_old(path: &Path) {
    let old = old_one(path);
    let modified = fs::metadata(&old).and_then(|meta| meta.modified());
    let age = modified.ok().and_then(|at| at.elapsed().ok());
    if age.is_some_and(|age| age > OLD_KEPT) {
        if let Err(e) = fs::remove_file(&old) {
            log::warn!("the old history was not deleted: {e}");
        }
    }
}

/// The file and what may lie beside it. The connection must be closed.
pub fn delete(path: &Path) -> io::Result<()> {
    for file in [path.to_path_buf(), journal(path), old_one(path)] {
        match fs::remove_file(file) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
            _ => {}
        }
    }
    Ok(())
}

/// What it takes on the disk, and what a damaged one that was moved aside does.
pub fn sizes(path: &Path) -> (u64, u64) {
    let of = |path: &Path| fs::metadata(path).map_or(0, |meta| meta.len());
    (of(path), of(&old_one(path)))
}

pub fn pack(text: &str) -> Vec<u8> {
    let mut encoder = DeflateEncoder::new(Vec::new(), Compression::best());
    let packed = encoder.write_all(text.as_bytes());
    packed
        .and_then(|()| encoder.finish())
        .expect("writing to memory does not fail")
}

pub fn unpack(packed: &[u8]) -> io::Result<String> {
    let mut text = String::new();
    DeflateDecoder::new(packed).read_to_string(&mut text)?;
    Ok(text)
}
