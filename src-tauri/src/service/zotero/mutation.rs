//! Writing the copy of the Zotero library, and which paper is which item.

use std::collections::HashSet;
use std::sync::atomic::{AtomicU64, Ordering};

use rusqlite::{params, Connection};

use super::fetch::{Answer, Content};
use super::{changes, query};
use crate::domain::day::now_timestamp;
use crate::domain::paper_ref::PaperRef;
use crate::domain::zotero::{pair, works, FileType, Ids};
use crate::entity::paper::Paper;
use crate::entity::zotero::{LibraryChanges, Reading};
use crate::errors::AppResult;
use crate::service::{citations, papers};

/// Puts an answer in place of the reading `before` it was asked with,
/// unless something newer happened meanwhile (then None). A library that was
/// not read keeps its last copy.
pub fn store(
    conn: &mut Connection,
    before: Option<&Reading>,
    answer: &Answer,
    now: &str,
) -> AppResult<Option<LibraryChanges>> {
    let tx = conn.transaction()?;
    let current = query::reading(&tx)?;
    if !still_fits(before, current.as_ref(), answer) {
        return Ok(None);
    }
    let old = changes::snapshot(&tx)?;
    let current = current.filter(|c| c.server_id == answer.server_id);
    if current.is_none() {
        clear(&tx)?;
    }
    if answer.has_groups {
        leave_other_groups(&tx, answer)?;
    }
    tx.execute(
        "INSERT INTO zotero_state (id, server_id, read_at, groups_read) VALUES (1, ?1, ?2, ?3)
         ON CONFLICT (id) DO UPDATE SET read_at = ?2, groups_read = groups_read OR ?3",
        params![answer.server_id, now, answer.has_groups],
    )?;
    for (position, library) in answer.libraries.iter().enumerate() {
        tx.execute(
            "INSERT INTO zotero_libraries (id, name, position, version) VALUES (?1, ?2, ?3, 0)
             ON CONFLICT (id) DO UPDATE SET name = ?2, position = ?3",
            params![library.id, library.name, position as i64],
        )?;
        let Ok(read) = &library.read else { continue };
        let version = |r: Option<&Reading>| r.and_then(|r| r.versions.get(&library.id).copied());
        let is_now = version(current.as_ref());
        // Another refresh may have read it meanwhile: then only a later state.
        if is_now == version(before) || is_now < Some(read.version) {
            if let Some(content) = &read.content {
                empty(&tx, library.id)?;
                insert(&tx, library.id, content)?;
            }
            tx.execute(
                "UPDATE zotero_libraries SET version = ?2 WHERE id = ?1",
                params![library.id, read.version],
            )?;
        }
        tx.execute(
            "UPDATE zotero_libraries SET read_at = ?2 WHERE id = ?1",
            params![library.id, now],
        )?;
    }
    let changes = changes::compare(&old, &changes::snapshot(&tx)?);
    // Also when nothing changed in Zotero: papers may have been added here.
    match_papers(&tx)?;
    take_details(&tx)?;
    citations::remember(&tx)?;
    tx.commit()?;
    Ok(Some(changes))
}

/// Whether an answer still counts: not after a disconnect, nor after a backup
/// from before the connection was restored, nor an answer from another
/// database than the one connected meanwhile.
fn still_fits(before: Option<&Reading>, current: Option<&Reading>, answer: &Answer) -> bool {
    let Some(current) = current else {
        return before.is_none();
    };
    current.server_id == answer.server_id
        || before.is_some_and(|b| b.server_id == current.server_id)
}

/// Groups the user is no longer in. Papers made from them stay.
fn leave_other_groups(tx: &Connection, answer: &Answer) -> AppResult<()> {
    let known: Vec<i64> = tx
        .prepare("SELECT id FROM zotero_libraries")?
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    for id in known {
        if !answer.libraries.iter().any(|l| l.id == id) {
            empty(tx, id)?;
            tx.execute("DELETE FROM zotero_libraries WHERE id = ?1", params![id])?;
        }
    }
    Ok(())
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
         DELETE FROM zotero_citations;
         DELETE FROM zotero_item_collections;
         DELETE FROM zotero_collections;
         DELETE FROM zotero_items;
         DELETE FROM zotero_libraries;",
    )?;
    Ok(())
}

/// Drops the copy of one library.
fn empty(tx: &Connection, library: i64) -> AppResult<()> {
    for sql in [
        "DELETE FROM zotero_item_collections
          WHERE item_key IN (SELECT key FROM zotero_items WHERE library = ?1)",
        "DELETE FROM zotero_collections WHERE library = ?1",
        "DELETE FROM zotero_items WHERE library = ?1",
    ] {
        tx.execute(sql, params![library])?;
    }
    Ok(())
}

fn insert(tx: &Connection, library: i64, content: &Content) -> AppResult<()> {
    let Content { collections, items } = content;
    let mut add_collection = tx.prepare(
        "INSERT OR REPLACE INTO zotero_collections (key, name, parent, library)
         VALUES (?1, ?2, ?3, ?4)",
    )?;
    for c in collections {
        add_collection.execute(params![c.key, c.name, c.parent, library])?;
    }
    let mut add_item = tx.prepare(
        "INSERT OR REPLACE INTO zotero_items (key, title, authors, year, venue, kind, doi, arxiv_id,
                                              url, summary, citation_key, pdf_key, added_at,
                                              library, file_type, work, whole_names)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13,
                 ?14, ?15, ?1, ?16)",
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
            item.added_at,
            library,
            item.file_type.map(FileType::as_str),
            m.whole_names.join("\n")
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

/// Finds which items are the same paper, and which paper that is here.
fn match_papers(tx: &Connection) -> AppResult<()> {
    let ids = |r: &rusqlite::Row<'_>| {
        Ok(Ids {
            key: r.get(0)?,
            doi: r.get(1)?,
            arxiv_id: r.get(2)?,
            pdf_key: r.get(3)?,
        })
    };
    let papers: Vec<(i64, Ids)> = tx
        .prepare("SELECT zotero_key, doi, arxiv_id, NULL, id FROM papers ORDER BY id")?
        .query_map([], |r| Ok((r.get(4)?, ids(r)?)))?
        .collect::<Result<_, _>>()?;
    let items: Vec<Ids> = tx
        .prepare(
            "SELECT z.key, z.doi, z.arxiv_id, z.pdf_key
             FROM zotero_items z JOIN zotero_libraries l ON l.id = z.library
             ORDER BY l.position, l.id, z.added_at, z.key",
        )?
        .query_map([], ids)?
        .collect::<Result<_, _>>()?;

    let works = works(&items);
    let mut set = tx.prepare("UPDATE zotero_items SET work = ?2 WHERE key = ?1 AND work <> ?2")?;
    for (item, first) in items.iter().zip(&works) {
        set.execute(params![item.key, items[*first].key])?;
    }
    let mut set =
        tx.prepare("UPDATE papers SET zotero_key = ?2 WHERE id = ?1 AND zotero_key IS NOT ?2")?;
    for (id, key) in pair(&papers, &items, &works) {
        set.execute(params![id, key])?;
    }
    Ok(())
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
    // By itself, as it is no change of the paper that anyone sees.
    let mut take_whole = tx.prepare(
        "UPDATE papers SET whole_names = z.whole_names FROM zotero_items z
          WHERE papers.id = ?1 AND z.key = papers.zotero_key AND z.authors = papers.authors
            AND papers.whole_names <> z.whole_names",
    )?;
    let now = now_timestamp();
    for id in matched {
        take.execute(params![id, now])?;
        take_whole.execute(params![id])?;
    }
    Ok(())
}

/// The paper of a Zotero item, made now if there is none: called when the
/// item gets something of EnvForIO's own (a status, a note, an idea). One
/// paper for all its copies, made from the first. It has no status yet: being
/// linked to an idea does not mean that it is to be read.
pub fn keep(conn: &mut Connection, key: &str) -> AppResult<Paper> {
    let key = &query::first_copy(conn, key)?;
    let found = query::get(conn, key)?;
    let tx = conn.transaction()?;
    let id = match found.paper {
        Some(paper) => paper.id,
        None => {
            let mut meta = query::meta(&tx, key)?;
            if meta.title.is_empty() {
                meta.title = "Untitled".into(); // a paper must have a title
            }
            papers::mutation::insert_as(&tx, &meta, None)?.id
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
