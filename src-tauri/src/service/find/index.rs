//! The texts and highlights of the user's papers, cut into sentences, with
//! an index of their words (SQLite's FTS5).
//!
//! In a file of its own beside the database: it is large, holds nothing that
//! a sync cannot read again, and so has no place in the daily backups. When
//! it is damaged or of another version it is thrown away. The papers' titles
//! and authors are not in it but in the `zotero_*` tables. A sync fills it, see
//! `filling.rs`.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use rusqlite::{params, Connection, ErrorCode, OptionalExtension};

use crate::errors::{AppError, AppResult};

/// Goes up when sentences or words are cut in another way: all is read again.
const VERSION: i64 = 1;

const SCHEMA: &str = "
    CREATE TABLE state (
        id        INTEGER PRIMARY KEY CHECK (id = 1),
        server_id TEXT NOT NULL,           -- the Zotero database it is of
        read_at   TEXT                     -- last time all was read, RFC 3339
    );
    CREATE TABLE texts (
        id       INTEGER PRIMARY KEY,
        pdf_key  TEXT    NOT NULL UNIQUE,
        item_key TEXT    NOT NULL,
        version  INTEGER NOT NULL,         -- of the text in Zotero
        first    INTEGER NOT NULL,         -- its sentences: these ids
        last     INTEGER NOT NULL
    );
    CREATE INDEX texts_first ON texts (first);
    CREATE TABLE sentences (
        id           INTEGER PRIMARY KEY,
        page         INTEGER,
        is_reference INTEGER NOT NULL,
        text         TEXT    NOT NULL
    );
    -- Holds no text of its own, only where each word stands.
    CREATE VIRTUAL TABLE words USING fts5 (
        text, content = '', contentless_delete = 1, tokenize = 'unicode61 remove_diacritics 0'
    );
    CREATE TABLE highlights (
        key        TEXT    NOT NULL,         -- unique within the library
        library    INTEGER NOT NULL,
        pdf_key    TEXT    NOT NULL,
        item_key   TEXT    NOT NULL,
        text       TEXT    NOT NULL,
        comment    TEXT    NOT NULL,
        page_label TEXT    NOT NULL,
        page       INTEGER,
        at         TEXT    NOT NULL,
        is_mine    INTEGER NOT NULL,       -- not of somebody else in a group
        PRIMARY KEY (library, key)
    );
    CREATE TABLE highlights_read (
        library INTEGER PRIMARY KEY,
        version INTEGER NOT NULL           -- of the library then
    );";

pub struct Index {
    path: Option<PathBuf>, // None: in memory
    conn: Mutex<Connection>,
}

/// A sentence of a paper as the index has it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sentence {
    pub id: i64,
    pub page: Option<u32>,
    pub is_reference: bool,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Marked {
    pub key: String,
    pub library: i64,
    pub pdf_key: String,
    pub item_key: String,
    pub text: String,
    pub comment: String,
    pub page_label: String,
    pub page: Option<u32>,
    pub at: String,
    pub is_mine: bool,
}

/// The file of the index beside the database at `path`.
pub fn beside(path: &Path) -> PathBuf {
    path.with_file_name("sentences.db")
}

fn set_up(conn: &Connection) -> rusqlite::Result<()> {
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    let version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
    if version == 0 {
        conn.execute_batch(&format!(
            "BEGIN; {SCHEMA} PRAGMA user_version = {VERSION}; COMMIT;"
        ))?;
    } else if version != VERSION {
        return Err(rusqlite::Error::InvalidQuery); // of another EnvForIO
    }
    // Reads something of each part: a damaged file is found out here.
    conn.query_row("SELECT count(*) FROM texts, state", [], |r| {
        r.get::<_, i64>(0)
    })?;
    conn.query_row("SELECT count(*) FROM words WHERE rowid = 1", [], |_| Ok(()))
}

fn open_file(path: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open(path)?;
    set_up(&conn)?;
    Ok(conn)
}

fn delete_file(path: &Path) {
    for end in ["", "-wal", "-shm"] {
        let mut name = path.as_os_str().to_owned();
        name.push(end);
        let _ = fs::remove_file(PathBuf::from(name));
    }
}

fn in_memory() -> Connection {
    let conn = Connection::open_in_memory().expect("a database in memory");
    set_up(&conn).expect("an empty index");
    conn
}

/// Opens it, or begins a new one. Without a file it still works until
/// EnvForIO is closed.
fn open_or_begin(path: &Path) -> Connection {
    open_file(path).unwrap_or_else(|e| {
        log::warn!("the index of sentences is made anew: {e}");
        delete_file(path);
        open_file(path).unwrap_or_else(|e| {
            log::error!("no file for the index of sentences: {e}");
            in_memory()
        })
    })
}

impl Index {
    pub fn open(path: &Path) -> Self {
        Self {
            conn: Mutex::new(open_or_begin(path)),
            path: Some(path.to_path_buf()),
        }
    }

    #[cfg(test)]
    pub fn in_memory() -> Self {
        Self {
            path: None,
            conn: Mutex::new(in_memory()),
        }
    }

    fn conn(&self) -> MutexGuard<'_, Connection> {
        self.conn
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Forgets everything, on the disk too.
    pub fn clear(&self) {
        let mut conn = self.conn();
        *conn = in_memory(); // closes the file, which can then be deleted
        if let Some(path) = &self.path {
            delete_file(path);
            *conn = open_or_begin(path);
        }
    }

    /// What `read` gives; a damaged index is cleared, and the next sync fills
    /// it again.
    pub(super) fn read<T>(
        &self,
        read: impl FnOnce(&Connection) -> rusqlite::Result<T>,
    ) -> AppResult<T> {
        let result = read(&self.conn());
        if let Err(rusqlite::Error::SqliteFailure(e, _)) = &result {
            if matches!(e.code, ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase) {
                self.clear();
            }
        }
        Ok(result?)
    }

    pub(super) fn write(
        &self,
        write: impl FnOnce(&Connection) -> rusqlite::Result<()>,
    ) -> AppResult<()> {
        self.read(|conn| {
            let tx = conn.unchecked_transaction()?;
            write(&tx)?;
            tx.commit()
        })
    }

    /// How many sentences answer `fts`, and at most `most` of them, taken
    /// evenly from all papers when there are more.
    pub fn matching(&self, fts: &str, most: usize) -> AppResult<(usize, Vec<Sentence>)> {
        self.read(|conn| {
            let mut stmt = conn.prepare_cached("SELECT rowid FROM words WHERE words MATCH ?1")?;
            let ids: Vec<i64> = stmt
                .query_map([fts], |r| r.get(0))?
                .collect::<Result<_, _>>()?;
            let mut stmt = conn.prepare_cached(
                "SELECT id, page, is_reference, text FROM sentences WHERE id = ?1",
            )?;
            let every = ids.len().div_ceil(most.max(1)).max(1);
            let some = ids.iter().step_by(every);
            let found = some
                .map(|id| stmt.query_row([id], sentence))
                .collect::<Result<_, _>>()?;
            Ok((ids.len(), found))
        })
    }

    /// The PDF and the item a sentence is of, and up to `beside` sentences
    /// on each side of it on the same page.
    pub fn around(
        &self,
        of: &Sentence,
        beside: i64,
    ) -> AppResult<Option<(String, String, Vec<Sentence>)>> {
        self.read(|conn| {
            let text = conn
                .prepare_cached(
                    "SELECT pdf_key, item_key, first, last FROM texts
                      WHERE first <= ?1 AND last >= ?1 ORDER BY first DESC LIMIT 1",
                )?
                .query_row([of.id], |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get::<_, i64>(2)?,
                        r.get::<_, i64>(3)?,
                    ))
                })
                .optional()?;
            let Some((pdf_key, item_key, first, last)) = text else {
                return Ok(None);
            };
            let near = conn
                .prepare_cached(
                    "SELECT id, page, is_reference, text FROM sentences
                      WHERE id BETWEEN ?1 AND ?2 AND page IS ?3 ORDER BY id",
                )?
                .query_map(
                    params![first.max(of.id - beside), last.min(of.id + beside), of.page],
                    sentence,
                )?
                .collect::<Result<_, _>>()?;
            Ok(Some((pdf_key, item_key, near)))
        })
    }

    /// One page of a PDF, or all of it.
    pub fn page(&self, pdf_key: &str, page: Option<u32>) -> AppResult<Vec<Sentence>> {
        self.read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT s.id, s.page, s.is_reference, s.text
                   FROM texts t JOIN sentences s ON s.id BETWEEN t.first AND t.last
                  WHERE t.pdf_key = ?1 AND (?2 IS NULL OR s.page = ?2) ORDER BY s.id",
            )?;
            let rows = stmt.query_map(params![pdf_key, page], sentence)?;
            rows.collect()
        })
    }

    pub fn highlights(&self) -> AppResult<Vec<Marked>> {
        self.read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT key, library, pdf_key, item_key, text, comment, page_label, page, at, is_mine
                   FROM highlights ORDER BY library, at DESC",
            )?;
            let rows = stmt.query_map([], |r| {
                Ok(Marked {
                    key: r.get(0)?,
                    library: r.get(1)?,
                    pdf_key: r.get(2)?,
                    item_key: r.get(3)?,
                    text: r.get(4)?,
                    comment: r.get(5)?,
                    page_label: r.get(6)?,
                    page: r.get(7)?,
                    at: r.get(8)?,
                    is_mine: r.get(9)?,
                })
            })?;
            rows.collect()
        })
    }
}

fn sentence(r: &rusqlite::Row<'_>) -> rusqlite::Result<Sentence> {
    Ok(Sentence {
        id: r.get(0)?,
        page: r.get(1)?,
        is_reference: r.get(2)?,
        text: r.get(3)?,
    })
}

/// Nothing of the index is worth stopping a sync or a search for.
pub fn or_log<T: Default>(what: &str, result: Result<T, AppError>) -> T {
    result.unwrap_or_else(|e| {
        log::error!("{what}: {e}");
        T::default()
    })
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::*;
    use crate::domain::find::pdf::pieces;
    use crate::domain::find::query::Query;

    fn find(index: &Index, typed: &str) -> Vec<String> {
        let query = Query::new(typed).unwrap();
        let (_, found) = index.matching(&query.fts(query.len()), 100).unwrap();
        found.into_iter().map(|s| s.text).collect()
    }

    fn put(index: &Index, key: &str, version: i64, text: &str) {
        let pieces = pieces(text, Some(1));
        index.put(key, "ITEM1111", version, &pieces).unwrap();
    }

    #[test]
    fn a_text_is_found_replaced_and_dropped() {
        let index = Index::in_memory();
        put(
            &index,
            "A",
            1,
            "Tigers sleep. A single threshold hurts small organs.",
        );
        put(&index, "B", 1, "Thresholds are the same for all organs.");
        assert_eq!(find(&index, "threshold organ").len(), 2);
        assert_eq!(find(&index, "organization"), [""; 0]);

        let (_, found) = index.matching("tigers", 9).unwrap();
        let (pdf, _, near) = index.around(&found[0], 2).unwrap().unwrap();
        assert_eq!((pdf.as_str(), near.len()), ("A", 2)); // not of B

        put(&index, "A", 2, "Lions sleep.");
        assert_eq!(find(&index, "threshold organ").len(), 1);
        assert_eq!(index.versions().unwrap()["A"], 2);
        index.keep_only(&HashSet::from(["A"])).unwrap();
        assert_eq!(find(&index, "organs"), [""; 0]);
        assert_eq!(find(&index, "lion"), ["Lions sleep."]);
    }

    #[test]
    fn too_many_are_counted_and_taken_evenly() {
        let index = Index::in_memory();
        for n in 0..50 {
            put(&index, &n.to_string(), 1, "One organ. Two organs.");
        }
        let (total, some) = index.matching("organ OR organs", 10).unwrap();
        assert_eq!((total, some.len()), (100, 10));
        assert!(some[9].id > 80);
    }

    #[test]
    fn a_damaged_file_or_another_zotero_begins_anew() {
        let folder = tempfile::tempdir().unwrap();
        let path = beside(&folder.path().join("envio.db"));
        let index = Index::open(&path);
        index.use_for("one").unwrap();
        put(&index, "A", 1, "Small organs.");
        drop(index);
        assert_eq!(find(&Index::open(&path), "organ").len(), 1);

        let index = Index::open(&path);
        index.use_for("one").unwrap();
        assert_eq!(index.versions().unwrap().len(), 1);
        index.use_for("two").unwrap();
        assert_eq!(index.versions().unwrap().len(), 0);
        drop(index);

        fs::write(&path, "garbage".repeat(2000)).unwrap();
        let index = Index::open(&path);
        put(&index, "A", 1, "Small organs.");
        index.clear();
        assert_eq!(find(&index, "organ"), [""; 0]);
        assert!(path.exists());
    }
}
