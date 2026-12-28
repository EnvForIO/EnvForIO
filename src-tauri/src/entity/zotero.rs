//! The `zotero_*` tables as Rust types: what was last read from Zotero.

use rusqlite::Row;
use serde::{Deserialize, Serialize};
use specta::Type;

use super::paper::Paper;

/// The `zotero_state` row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reading {
    pub server_id: String,
    pub version: i64,
    pub read_at: String,
}

/// How the last attempt to reach Zotero went.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum ZoteroState {
    /// The user has not connected it.
    NotConnected,
    /// Nothing answers: Zotero is closed.
    Unreachable,
    /// Zotero is there, but took too long to answer: busy, or a huge library.
    TimedOut,
    /// Zotero runs, but its local interface is off in its settings.
    SwitchedOff,
    /// Older than Zotero 10, whose interface cannot say what changed.
    TooOld,
    /// Something else answers there, or the answer makes no sense.
    Unexpected,
    /// Connected; right after a sync also: that worked.
    Ready,
}

/// What a sync changed in the copy of the library.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Type)]
pub struct LibraryChanges {
    pub added: i64,
    pub updated: i64,
    pub removed: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ZoteroStatus {
    pub state: ZoteroState,
    /// When the library was last read, RFC 3339; None when not connected.
    pub read_at: Option<String>,
    pub item_count: i64,
    /// Only after a sync that worked.
    pub changes: Option<LibraryChanges>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ZoteroItem {
    pub key: String,
    pub title: String, // can be empty
    pub authors: Vec<String>,
    pub year: Option<i64>,
    pub venue: String,
    pub doi: Option<String>,
    pub arxiv_id: Option<String>,
    pub url: String,
    pub citation_key: Option<String>,
    pub has_pdf: bool,
    pub added_at: String,
    /// The paper in EnvForIO that this is, if there is one.
    pub paper_id: Option<i64>,
}

/// The columns `ZoteroItem::from_row` reads, in order. Zotero can hold a
/// paper twice while EnvForIO has it once: both items then show that paper.
pub const ZOTERO_ITEM_COLUMNS: &str = "z.key, z.title, z.authors, z.year, z.venue, z.doi, \
     z.arxiv_id, z.url, z.citation_key, z.pdf_key IS NOT NULL, z.added_at, \
     coalesce((SELECT p.id FROM papers p WHERE p.zotero_key = z.key), \
              (SELECT p.id FROM papers p WHERE p.doi = z.doi), \
              (SELECT p.id FROM papers p WHERE p.arxiv_id = z.arxiv_id))";

impl ZoteroItem {
    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        let authors: String = row.get(2)?;
        Ok(Self {
            key: row.get(0)?,
            title: row.get(1)?,
            authors: authors.lines().map(str::to_string).collect(),
            year: row.get(3)?,
            venue: row.get(4)?,
            doi: row.get(5)?,
            arxiv_id: row.get(6)?,
            url: row.get(7)?,
            citation_key: row.get(8)?,
            has_pdf: row.get(9)?,
            added_at: row.get(10)?,
            paper_id: row.get(11)?,
        })
    }
}

/// One item with what the list leaves out.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ZoteroItemDetail {
    pub item: ZoteroItem,
    pub summary: String,
    pub collections: Vec<String>, // names
    pub paper: Option<Paper>,     // its status, notes and ideas
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ZoteroCollection {
    pub key: String,
    pub name: String,
    pub parent: Option<String>,
    pub item_count: i64, // in it and in the collections below it
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LibraryFilter {
    /// Every word must be in the title, authors, venue, year or an identifier.
    pub search: Option<String>,
    /// A collection's key; the ones below it count too.
    pub collection: Option<String>,
}

/// What to show in Zotero.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum ZoteroTarget {
    Item,
    Pdf,
}
