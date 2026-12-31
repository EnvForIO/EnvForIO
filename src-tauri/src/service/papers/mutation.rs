//! Writing the paper library and attaching papers to ideas.

use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use specta::Type;

use super::query;
use crate::domain::day::now_timestamp;
use crate::domain::notes::last_words::mark;
use crate::domain::paper_ref::{PaperMeta, PaperRef};
use crate::entity::paper::{Paper, PaperRelation, ReadingStatus};
use crate::errors::{AppError, AppResult};
use crate::service::ideas::query as ideas;
use crate::service::validate::clean_name;

/// Add a paper by hand, to read it; see `insert_as`.
pub fn insert(conn: &Connection, meta: &PaperMeta) -> AppResult<Paper> {
    insert_as(conn, meta, Some(ReadingStatus::ToRead))
}

/// Add a paper; a DOI or arXiv id already in the library returns that paper.
pub fn insert_as(
    conn: &Connection,
    meta: &PaperMeta,
    status: Option<ReadingStatus>,
) -> AppResult<Paper> {
    let title = clean_name(&meta.title)?;
    let known = [
        meta.doi.clone().map(PaperRef::Doi),
        meta.arxiv_id.clone().map(PaperRef::Arxiv),
    ];
    for paper in known.iter().flatten() {
        if let Some(found) = query::find(conn, paper)? {
            return Ok(found);
        }
    }
    let now = now_timestamp();
    conn.execute(
        "INSERT INTO papers (title, authors, year, venue, kind, doi, arxiv_id, url, summary,
                             status, created_at, updated_at, whole_names)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11, ?12)",
        params![
            title,
            meta.authors.join("\n"),
            meta.year,
            meta.venue,
            if meta.kind.is_empty() {
                "misc"
            } else {
                &meta.kind
            },
            meta.doi,
            meta.arxiv_id,
            meta.url,
            meta.summary,
            status,
            now,
            meta.whole_names.join("\n")
        ],
    )?;
    query::get(conn, conn.last_insert_rowid())
}

/// Everything the paper page edits.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PaperUpdate {
    pub title: String,
    pub authors: Vec<String>,
    pub year: Option<i64>,
    pub venue: String,
    pub status: Option<ReadingStatus>,
    pub notes: String,
}

/// Saves the page, and remembers where its notes were left. The first notes on a paper without a status say that it is
/// being read; a status taken away after that stays away.
pub fn update(conn: &Connection, id: i64, update: &PaperUpdate) -> AppResult<Paper> {
    let title = clean_name(&update.title)?;
    let authors: Vec<&str> = update
        .authors
        .iter()
        .map(|a| a.trim())
        .filter(|a| !a.is_empty())
        .collect();
    let before = query::get(conn, id)?.notes;
    let changed = conn.execute(
        "UPDATE papers SET title = ?2, authors = ?3, year = ?4, venue = ?5,
                           status = coalesce(?6, iif(notes = '' AND ?7 <> '', 'Reading', NULL)),
                           notes = ?7, updated_at = ?8
         WHERE id = ?1",
        params![
            id,
            title,
            authors.join("\n"),
            update.year,
            update.venue.trim(),
            update.status,
            update.notes,
            now_timestamp()
        ],
    )?;
    if changed == 0 {
        return Err(AppError::not_found("paper", id));
    }
    if update.notes != before {
        conn.execute(
            "UPDATE papers SET notes_at = ?2, notes_last = ?3 WHERE id = ?1",
            params![
                id,
                Utc::now().timestamp_millis(),
                mark(&before, &update.notes)
            ],
        )?;
    }
    query::get(conn, id)
}

pub fn delete(conn: &Connection, id: i64) -> AppResult<()> {
    if conn.execute("DELETE FROM papers WHERE id = ?1", params![id])? == 0 {
        return Err(AppError::not_found("paper", id));
    }
    Ok(())
}

/// Attach a paper to an idea, or change how it is attached.
pub fn link(
    conn: &Connection,
    idea_id: i64,
    paper_id: i64,
    relation: PaperRelation,
    note: &str,
) -> AppResult<()> {
    ideas::get(conn, idea_id)?;
    query::get(conn, paper_id)?;
    conn.execute(
        "INSERT INTO idea_papers (idea_id, paper_id, relation, note) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (idea_id, paper_id) DO UPDATE SET relation = excluded.relation, note = excluded.note",
        params![idea_id, paper_id, relation, note.trim()],
    )?;
    Ok(())
}

pub fn unlink(conn: &Connection, idea_id: i64, paper_id: i64) -> AppResult<()> {
    conn.execute(
        "DELETE FROM idea_papers WHERE idea_id = ?1 AND paper_id = ?2",
        params![idea_id, paper_id],
    )?;
    Ok(())
}
