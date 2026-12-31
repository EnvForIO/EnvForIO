//! Writing down which paper a key belongs to. Rows are only added; the one
//! change is that an identifier the paper did not have yet is filled in.

use rusqlite::{params, Connection};

use super::library::{Library, Paper};
use crate::errors::{AppError, AppResult};

/// At a sync, with what was just read: every key Zotero has, and what is new
/// about the papers with a key of ours.
pub fn remember(conn: &Connection) -> AppResult<()> {
    conn.execute(
        "INSERT INTO citation_keys (key, is_made, zotero_key, doi, arxiv_id)
             SELECT citation_key, 0, key, doi, arxiv_id FROM zotero_items
              WHERE citation_key <> '' ORDER BY added_at, key
         ON CONFLICT (key, zotero_key) WHERE is_made = 0 DO UPDATE
             SET doi = coalesce(doi, excluded.doi), arxiv_id = coalesce(arxiv_id, excluded.arxiv_id)
           WHERE (doi IS NULL AND excluded.doi IS NOT NULL)
              OR (arxiv_id IS NULL AND excluded.arxiv_id IS NOT NULL)",
        [],
    )?;
    let given: Vec<String> = conn
        .prepare(
            "SELECT key FROM citation_keys
              WHERE is_made = 1 AND (zotero_key IS NULL OR doi IS NULL OR arxiv_id IS NULL)",
        )?
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    if given.is_empty() {
        return Ok(());
    }
    let library = Library::load(conn)?;
    for key in given {
        let Some(found) = library.find(&key).filter(|found| found.is_given) else {
            continue;
        };
        let paper = found.paper;
        conn.execute(
            "UPDATE citation_keys
                SET zotero_key = coalesce(zotero_key, ?2), doi = coalesce(doi, ?3),
                    arxiv_id = coalesce(arxiv_id, ?4), added = coalesce(added, ?5)
              WHERE key = ?1 AND is_made = 1",
            params![key, paper.item, paper.doi, paper.arxiv_id, paper.added],
        )?;
    }
    Ok(())
}

/// These keys were put into a note or copied: what EnvForIO made up for a
/// paper is its key from now on. Keys of Zotero, and what is no key, are left.
pub fn keep(conn: &Connection, library: &Library, keys: &[String]) -> AppResult<()> {
    for key in keys.iter().filter(|key| library.is_fresh(key)) {
        if let Some(found) = library.find(key) {
            give(conn, key, found.paper)?;
        }
    }
    Ok(())
}

/// The person picked the paper with this `reference` for `key`. That settles
/// it too where Zotero has the key for several papers.
pub fn keep_given(
    conn: &Connection,
    library: &Library,
    key: &str,
    reference: &str,
) -> AppResult<()> {
    let gone = || AppError::refused("error.cite.gone");
    let paper = library.paper_at(reference).ok_or_else(gone)?;
    match library.find(key) {
        Some(found) if std::ptr::eq(found.paper, paper) => {
            let is_settled = found.is_given || (found.others.is_empty() && !library.is_fresh(key));
            match is_settled {
                true => Ok(()),
                false => give(conn, key, paper),
            }
        }
        _ => Err(gone()), // the library has changed meanwhile
    }
}

fn give(conn: &Connection, key: &str, paper: &Paper) -> AppResult<()> {
    conn.execute(
        "INSERT OR IGNORE INTO citation_keys (key, is_made, zotero_key, doi, arxiv_id, added)
         VALUES (?1, 1, ?2, ?3, ?4, ?5)",
        params![key, paper.item, paper.doi, paper.arxiv_id, paper.added],
    )?;
    Ok(())
}
