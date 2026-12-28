//! Writing the copy of the Zotero library, and which paper is which item.

use std::collections::HashSet;
use std::sync::atomic::{AtomicU64, Ordering};

use rusqlite::{params, Connection};

use super::fetch::Answer;
use super::{changes, query};
use crate::domain::day::now_timestamp;
use crate::domain::paper_ref::PaperRef;
use crate::domain::zotero::{pair, Collection, Ids, Item};
use crate::entity::paper::Paper;
use crate::entity::zotero::{LibraryChanges, Reading};
use crate::errors::AppResult;
use crate::service::papers;

/// Puts an answer in place of the reading `before` it was asked with,
/// unless something newer happened meanwhile (then None).
pub fn store(
    conn: &mut Connection,
    before: Option<&Reading>,
    answer: &Answer,
    now: &str,
) -> AppResult<Option<LibraryChanges>> {
    let tx = conn.transaction()?;
    if !still_fits(before, query::reading(&tx)?.as_ref(), answer) {
        return Ok(None);
    }
    let mut changes = LibraryChanges::default();
    match answer {
        Answer::Unchanged => {
            tx.execute("UPDATE zotero_state SET read_at = ?1", params![now])?;
        }
        Answer::Library {
            server_id,
            version,
            collections,
            items,
        } => {
            let old = changes::snapshot(&tx)?;
            clear(&tx)?;
            insert(&tx, collections, items)?;
            changes = changes::compare(&old, &changes::snapshot(&tx)?);
            tx.execute(
                "INSERT INTO zotero_state (id, server_id, version, read_at) VALUES (1, ?1, ?2, ?3)",
                params![server_id, version, now],
            )?;
        }
    }
    // Also when nothing changed in Zotero: papers may have been added here.
    match_papers(&tx)?;
    take_details(&tx)?;
    tx.commit()?;
    Ok(Some(changes))
}

/// Whether an answer still counts. Not after a backup from before the
/// connection was restored; and if another refresh read the library
/// meanwhile, only when this one saw a later state of it.
fn still_fits(before: Option<&Reading>, current: Option<&Reading>, answer: &Answer) -> bool {
    let Some(current) = current else {
        return before.is_none();
    };
    // Not `read_at`: a refresh that found nothing new changes only that.
    let same =
        before.is_some_and(|b| (&b.server_id, b.version) == (&current.server_id, current.version));
    let later = matches!(answer, Answer::Library { server_id, version, .. }
        if *server_id == current.server_id && *version > current.version);
    same || later
}

/// Forgets the library, also for a refresh under way (see `refresh`). Papers keep their key, so connecting again finds
/// also those without a DOI.
pub fn disconnect(conn: &mut Connection, disconnects: &AtomicU64) -> AppResult<()> {
    let tx = conn.transaction()?;
    clear(&tx)?;
    tx.commit()?;
    disconnects.fetch_add(1, Ordering::SeqCst);
    Ok(())
}

fn clear(tx: &Connection) -> AppResult<()> {
    tx.execute_batch(
        "DELETE FROM zotero_state;
         DELETE FROM zotero_item_collections;
         DELETE FROM zotero_collections;
         DELETE FROM zotero_items;",
    )?;
    Ok(())
}

fn insert(tx: &Connection, collections: &[Collection], items: &[Item]) -> AppResult<()> {
    let mut add_collection = tx.prepare(
        "INSERT OR REPLACE INTO zotero_collections (key, name, parent) VALUES (?1, ?2, ?3)",
    )?;
    for c in collections {
        add_collection.execute(params![c.key, c.name, c.parent])?;
    }
    let mut add_item = tx.prepare(
        "INSERT OR REPLACE INTO zotero_items (key, title, authors, year, venue, kind, doi, arxiv_id,
                                              url, summary, citation_key, pdf_key, added_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
    )?;
    let mut put_in = tx.prepare("INSERT OR IGNORE INTO zotero_item_collections VALUES (?1, ?2)")?;
    let known: HashSet<&str> = collections.iter().map(|c| c.key.as_str()).collect();
    for item in items {
        let m = &item.meta;
        add_item.execute(params![
            item.key,
            m.title,
            m.authors.join("\n"),
            m.year,
            m.venue,
            m.kind,
            m.doi,
            m.arxiv_id,
            m.url,
            m.summary,
            item.citation_key,
            item.pdf_key,
            item.added_at
        ])?;
        // One made between the two requests is not known yet.
        for c in item
            .collections
            .iter()
            .filter(|c| known.contains(c.as_str()))
        {
            put_in.execute(params![c, item.key])?;
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Papers

fn match_papers(tx: &Connection) -> AppResult<()> {
    let papers: Vec<(i64, Ids)> = tx
        .prepare("SELECT zotero_key, doi, arxiv_id, id FROM papers ORDER BY id")?
        .query_map([], |r| Ok((r.get(3)?, ids(r)?)))?
        .collect::<Result<_, _>>()?;
    let items: Vec<Ids> = tx
        .prepare("SELECT key, doi, arxiv_id FROM zotero_items ORDER BY added_at, key")?
        .query_map([], ids)?
        .collect::<Result<_, _>>()?;
    let mut set =
        tx.prepare("UPDATE papers SET zotero_key = ?2 WHERE id = ?1 AND zotero_key IS NOT ?2")?;
    for (id, key) in pair(&papers, &items) {
        set.execute(params![id, key])?;
    }
    Ok(())
}

fn ids(r: &rusqlite::Row<'_>) -> rusqlite::Result<Ids> {
    Ok(Ids {
        key: r.get(0)?,
        doi: r.get(1)?,
        arxiv_id: r.get(2)?,
    })
}

/// Matched papers take their details from Zotero, where it has them. Status,
/// notes and ideas are the user's and stay. All or nothing for each paper:
/// if its new DOI or arXiv id belongs to another paper here, it stays as it
/// is, not half one and half the other. One paper at a time, as two of them
/// can get the same DOI at once.
fn take_details(tx: &Connection) -> AppResult<()> {
    let matched: Vec<i64> = tx
        .prepare(
            "SELECT p.id FROM papers p JOIN zotero_items z ON z.key = p.zotero_key ORDER BY p.id",
        )?
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    let mut take = tx.prepare(
        "UPDATE papers
            SET title = n.title, authors = n.authors, year = n.year, venue = n.venue,
                kind = n.kind, doi = n.doi, arxiv_id = n.arxiv_id, url = n.url,
                summary = n.summary, updated_at = ?2
           FROM (SELECT p.id, coalesce(nullif(z.title, ''), p.title) AS title,
                        coalesce(nullif(z.authors, ''), p.authors) AS authors,
                        coalesce(z.year, p.year) AS year,
                        coalesce(nullif(z.venue, ''), p.venue) AS venue,
                        z.kind,
                        coalesce(z.doi, p.doi) AS doi,
                        coalesce(z.arxiv_id, p.arxiv_id) AS arxiv_id,
                        coalesce(nullif(z.url, ''), p.url) AS url,
                        coalesce(nullif(z.summary, ''), p.summary) AS summary
                   FROM papers p JOIN zotero_items z ON z.key = p.zotero_key
                  WHERE p.id = ?1) n
          WHERE papers.id = n.id
            AND (papers.title, papers.authors, papers.year, papers.venue, papers.kind,
                 papers.doi, papers.arxiv_id, papers.url, papers.summary)
                IS NOT (n.title, n.authors, n.year, n.venue, n.kind,
                        n.doi, n.arxiv_id, n.url, n.summary)
            AND NOT EXISTS (SELECT 1 FROM papers other WHERE other.id <> n.id
                             AND (other.doi = n.doi OR other.arxiv_id = n.arxiv_id))",
    )?;
    let now = now_timestamp();
    for id in matched {
        take.execute(params![id, now])?;
    }
    Ok(())
}

/// The paper of a Zotero item, made now if there is none: called when the
/// item gets something of EnvForIO's own (a status, a note, an idea).
pub fn keep(conn: &mut Connection, key: &str) -> AppResult<Paper> {
    let found = query::get(conn, key)?;
    let tx = conn.transaction()?;
    let id = match found.paper {
        Some(paper) => paper.id,
        None => {
            let (mut meta, _) = query::meta(&tx, key)?;
            if meta.title.is_empty() {
                meta.title = "Untitled".into(); // a paper must have a title
            }
            papers::mutation::insert(&tx, &meta)?.id
        }
    };
    // Not if it is another item already (Zotero has this paper twice).
    tx.execute(
        "UPDATE papers SET zotero_key = ?2 WHERE id = ?1
            AND (zotero_key IS NULL OR zotero_key NOT IN (SELECT key FROM zotero_items))",
        params![id, key],
    )?;
    take_details(&tx)?;
    let paper = papers::query::get(&tx, id)?;
    tx.commit()?;
    Ok(paper)
}

/// The paper with this DOI or arXiv id, if the library last read has it:
/// then nothing needs to be looked up online.
pub fn keep_known(conn: &mut Connection, paper: &PaperRef) -> AppResult<Option<Paper>> {
    query::find(conn, paper)?
        .map(|key| keep(conn, &key))
        .transpose()
}
