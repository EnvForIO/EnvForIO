//! Writing the index of sentences, for a sync.

use std::collections::{HashMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension};

use super::index::{Index, Marked};
use crate::domain::find::pdf::Piece;
use crate::domain::find::words::spaced;
use crate::errors::AppResult;

impl Index {
    /// Makes it the index of this Zotero database: another one's is dropped.
    pub fn use_for(&self, server_id: &str) -> AppResult<()> {
        let of = self.read(|conn| {
            conn.query_row("SELECT server_id FROM state", [], |r| r.get::<_, String>(0))
                .optional()
        })?;
        if of.is_some_and(|of| of != server_id) {
            self.clear();
        }
        self.write(|tx| {
            tx.execute(
                "INSERT OR IGNORE INTO state (id, server_id) VALUES (1, ?1)",
                [server_id],
            )?;
            Ok(())
        })
    }

    pub fn set_read(&self, at: &str) -> AppResult<()> {
        self.write(|tx| {
            tx.execute("UPDATE state SET read_at = ?1", [at])?;
            Ok(())
        })
    }

    pub fn read_at(&self) -> AppResult<Option<String>> {
        self.read(|conn| {
            let row = conn.query_row("SELECT read_at FROM state", [], |r| r.get(0));
            Ok(row.optional()?.flatten())
        })
    }

    /// The version of each text it has, by the PDF's key.
    pub fn versions(&self) -> AppResult<HashMap<String, i64>> {
        self.read(|conn| {
            let mut stmt = conn.prepare("SELECT pdf_key, version FROM texts")?;
            let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
            rows.collect()
        })
    }

    /// The texts of PDFs that are no longer in the library, or that another
    /// copy stands for, are dropped.
    pub fn keep_only(&self, pdf_keys: &HashSet<&str>) -> AppResult<()> {
        let known = self.versions()?;
        for key in known.keys().filter(|k| !pdf_keys.contains(k.as_str())) {
            self.write(|tx| remove(tx, key))?;
        }
        Ok(())
    }

    pub fn put(
        &self,
        pdf_key: &str,
        item_key: &str,
        version: i64,
        pieces: &[Piece],
    ) -> AppResult<()> {
        // Before the lock: a search may be waiting for it.
        let words: Vec<String> = pieces.iter().map(|p| spaced(&p.text)).collect();
        self.write(|tx| {
            remove(tx, pdf_key)?;
            let last: i64 =
                tx.query_row("SELECT coalesce(max(id), 0) FROM sentences", [], |r| {
                    r.get(0)
                })?;
            let mut id = last;
            let mut add = tx.prepare_cached("INSERT INTO sentences VALUES (?1, ?2, ?3, ?4)")?;
            let mut add_words =
                tx.prepare_cached("INSERT INTO words (rowid, text) VALUES (?1, ?2)")?;
            for (piece, words) in pieces.iter().zip(&words) {
                id += 1;
                add.execute(params![id, piece.page, piece.is_reference, piece.text])?;
                add_words.execute(params![id, words])?;
            }
            tx.execute(
                "INSERT INTO texts (pdf_key, item_key, version, first, last)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![pdf_key, item_key, version, last + 1, id],
            )?;
            Ok(())
        })
    }

    /// The version of a library when its highlights were read.
    pub fn highlights_version(&self, library: i64) -> AppResult<Option<i64>> {
        self.read(|conn| {
            let sql = "SELECT version FROM highlights_read WHERE library = ?1";
            conn.query_row(sql, [library], |r| r.get(0)).optional()
        })
    }

    pub fn put_highlights(&self, library: i64, version: i64, all: &[Marked]) -> AppResult<()> {
        self.write(|tx| {
            tx.execute("DELETE FROM highlights WHERE library = ?1", [library])?;
            let mut add = tx.prepare(
                "INSERT OR REPLACE INTO highlights VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            )?;
            for h in all {
                add.execute(params![
                    h.key,
                    library,
                    h.pdf_key,
                    h.item_key,
                    h.text,
                    h.comment,
                    h.page_label,
                    h.page,
                    h.at,
                    h.is_mine
                ])?;
            }
            tx.execute(
                "INSERT OR REPLACE INTO highlights_read VALUES (?1, ?2)",
                [library, version],
            )?;
            Ok(())
        })
    }

    pub fn keep_libraries(&self, ids: &[i64]) -> AppResult<()> {
        let ids: Vec<String> = ids.iter().map(i64::to_string).collect();
        let ids = ids.join(", ");
        self.write(|tx| {
            tx.execute_batch(&format!(
                "DELETE FROM highlights WHERE library NOT IN ({ids});
                 DELETE FROM highlights_read WHERE library NOT IN ({ids});"
            ))
        })
    }
}

fn remove(tx: &Connection, pdf_key: &str) -> rusqlite::Result<()> {
    let range = tx
        .query_row(
            "SELECT first, last FROM texts WHERE pdf_key = ?1",
            [pdf_key],
            |r| Ok([r.get::<_, i64>(0)?, r.get(1)?]),
        )
        .optional()?;
    if let Some(range) = range {
        tx.execute("DELETE FROM words WHERE rowid BETWEEN ?1 AND ?2", range)?;
        tx.execute("DELETE FROM sentences WHERE id BETWEEN ?1 AND ?2", range)?;
        tx.execute("DELETE FROM texts WHERE pdf_key = ?1", [pdf_key])?;
    }
    Ok(())
}
