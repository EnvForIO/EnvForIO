//! The maps kept in the database, and which of their papers the user has.

use std::collections::HashMap;

use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::paper_map::title_key;
use crate::entity::paper_map::{MapContent, MapPaper, OwnedPaper, PaperMap, PaperMapTarget};
use crate::errors::{AppError, AppResult};

/// Shorter titles ("Introduction") are shared by papers that differ.
const TELLING_TITLE: usize = 20; // letters and digits

/// What a target is remembered under, best first.
fn names(target: &PaperMapTarget) -> Vec<String> {
    let mut names = Vec::new();
    if let Some(doi) = &target.doi {
        names.push(format!("doi:{}", doi.to_lowercase()));
    }
    if let Some(id) = &target.arxiv_id {
        names.push(format!("arxiv:{id}"));
    }
    let title = title_key(&target.title);
    // A title alone names a paper only where there is nothing better.
    if names.is_empty() && !title.is_empty() {
        names.push(format!("title:{title}"));
    }
    names
}

/// The OpenAlex id a target is known to have.
pub fn work_id(conn: &Connection, target: &PaperMapTarget) -> AppResult<Option<String>> {
    if target.work_id.is_some() {
        return Ok(target.work_id.clone());
    }
    for name in names(target) {
        let found = conn
            .query_row(
                "SELECT work_id FROM paper_map_names WHERE name = ?1",
                [name],
                |r| r.get(0),
            )
            .optional()?;
        if found.is_some() {
            return Ok(found);
        }
    }
    Ok(None)
}

pub fn name(conn: &Connection, target: &PaperMapTarget, work_id: &str) -> AppResult<()> {
    for name in names(target) {
        conn.execute(
            "INSERT INTO paper_map_names (name, work_id) VALUES (?1, ?2)
             ON CONFLICT (name) DO UPDATE SET work_id = excluded.work_id",
            params![name, work_id],
        )?;
    }
    Ok(())
}

pub fn save(conn: &Connection, content: &MapContent, read_at: &str) -> AppResult<()> {
    let json = serde_json::to_string(content)
        .map_err(|e| AppError::invalid(format!("cannot keep the map: {e}")))?;
    conn.execute(
        "INSERT INTO paper_maps (work_id, content, read_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (work_id) DO UPDATE SET content = excluded.content, read_at = excluded.read_at",
        params![content.centre.work_id, json, read_at],
    )?;
    Ok(())
}

pub fn load(conn: &Connection, work_id: &str) -> AppResult<Option<PaperMap>> {
    let row: Option<(String, String)> = conn
        .query_row(
            "SELECT content, read_at FROM paper_maps WHERE work_id = ?1",
            [work_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let Some((json, read_at)) = row else {
        return Ok(None);
    };
    // One written by another version of EnvForIO is as good as none.
    let Ok(content) = serde_json::from_str(&json) else {
        log::warn!("a kept paper map cannot be read, reading it again");
        return Ok(None);
    };
    shown(conn, content, read_at).map(Some)
}

/// A map with the user's own papers marked, as they are now.
pub fn shown(conn: &Connection, content: MapContent, read_at: String) -> AppResult<PaperMap> {
    let owned = owned(conn, &content)?;
    Ok(PaperMap {
        content,
        owned,
        read_at,
    })
}

// ---------------------------------------------------------------------------
// The user's own papers

#[derive(Debug, Clone, Default)]
struct Own {
    paper_id: Option<i64>,
    zotero_key: Option<String>,
    has_notes: bool,
}

/// Every paper of the library and of Zotero, found by DOI, arXiv id or title.
/// A paper in both is one: the second reading adds to the first.
fn library(conn: &Connection) -> AppResult<HashMap<String, Own>> {
    let mut library: HashMap<String, Own> = HashMap::new();
    // EnvForIO's papers know their Zotero item; those still there count.
    let mut stmt = conn.prepare(
        "SELECT p.doi, p.arxiv_id, p.title, p.id, z.key, trim(p.notes) <> '', -1 AS place
         FROM papers p LEFT JOIN zotero_items z ON z.key = p.zotero_key
         UNION ALL
         SELECT doi, arxiv_id, title, NULL, key, 0, library FROM zotero_items
         ORDER BY place", // My Library before the groups
    )?;
    let mut rows = stmt.query([])?;
    while let Some(r) = rows.next()? {
        let own = Own {
            paper_id: r.get(3)?,
            zotero_key: r.get(4)?,
            has_notes: r.get(5)?,
        };
        for key in keys(r.get(0)?, r.get(1)?, &r.get::<_, String>(2)?) {
            let known = library.entry(key).or_default();
            known.paper_id = known.paper_id.or(own.paper_id);
            known.zotero_key = known.zotero_key.take().or(own.zotero_key.clone());
            known.has_notes |= own.has_notes;
        }
    }
    Ok(library)
}

fn keys(doi: Option<String>, arxiv_id: Option<String>, title: &str) -> Vec<String> {
    let title = Some(title_key(title)).filter(|t| t.chars().count() >= TELLING_TITLE);
    [
        doi.map(|d| format!("doi:{}", d.to_lowercase())),
        arxiv_id.map(|a| format!("arxiv:{a}")),
        title.map(|t| format!("title:{t}")),
    ]
    .into_iter()
    .flatten()
    .collect()
}

fn owned(conn: &Connection, content: &MapContent) -> AppResult<Vec<OwnedPaper>> {
    let library = library(conn)?;
    let beside = content.earlier.iter().chain(&content.later);
    let papers = std::iter::once(&content.centre)
        .chain(content.near.iter().map(|n| &n.paper))
        .chain(beside.map(|s| &s.paper));
    let mut owned: Vec<OwnedPaper> = Vec::new();
    for paper in papers {
        let found = find(&library, paper);
        if found.is_empty() || owned.iter().any(|o| o.work_id == paper.work_id) {
            continue;
        }
        owned.push(OwnedPaper {
            work_id: paper.work_id.clone(),
            paper_id: found.iter().find_map(|o| o.paper_id),
            zotero_key: found.iter().find_map(|o| o.zotero_key.clone()),
            has_notes: found.iter().any(|o| o.has_notes),
        });
    }
    Ok(owned)
}

fn find<'a>(library: &'a HashMap<String, Own>, paper: &MapPaper) -> Vec<&'a Own> {
    keys(paper.doi.clone(), paper.arxiv_id.clone(), &paper.title)
        .iter()
        .filter_map(|k| library.get(k))
        .collect()
}
