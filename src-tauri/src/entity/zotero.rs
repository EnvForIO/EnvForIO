//! The `zotero_*` tables as Rust types: what was last read from Zotero.

use std::collections::HashMap;

use rusqlite::Row;
use serde::{Deserialize, Serialize};
use specta::Type;

use super::paper::Paper;
use crate::domain::zotero::FileType;

/// The last sync: which Zotero database, and each library's version.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reading {
    pub server_id: String,
    pub versions: HashMap<i64, i64>, // by the library's id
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
    /// Papers, one in several libraries counted once.
    pub item_count: i64,
    /// The groups were never asked for: read before EnvForIO knew them, or
    /// their list could not be read. A sync adds them.
    pub groups_missing: bool,
    /// Names of the groups the last sync could not read; the copy from before
    /// is shown.
    pub behind: Vec<String>,
    /// Only after a sync that worked.
    pub changes: Option<LibraryChanges>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ZoteroItem {
    /// "ABCD2345" in My Library, "123/ABCD2345" in group 123.
    pub key: String,
    pub library: i64,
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
    /// The same paper in a library before this one: lists of everything show
    /// that instead.
    pub copy_of: Option<String>,
    /// A file without details: only its name is known.
    pub file_type: Option<FileType>,
}

/// The columns `ZoteroItem::from_row` reads, in order. Zotero can hold a
/// paper twice while EnvForIO has it once: both items then show that paper.
pub const ZOTERO_ITEM_COLUMNS: &str = "z.key, z.title, z.authors, z.year, z.venue, z.doi, \
     z.arxiv_id, z.url, z.citation_key, z.pdf_key IS NOT NULL, z.added_at, \
     coalesce((SELECT p.id FROM papers p WHERE p.zotero_key = z.key), \
              (SELECT p.id FROM zotero_items c JOIN papers p ON p.zotero_key = c.key \
                WHERE c.work = z.work ORDER BY p.id LIMIT 1), \
              (SELECT p.id FROM papers p WHERE p.doi = z.doi), \
              (SELECT p.id FROM papers p WHERE p.arxiv_id = z.arxiv_id)), \
     z.library, z.file_type, \
     (SELECT c.key FROM zotero_items c WHERE c.key = z.work AND c.library <> z.library)";

impl ZoteroItem {
    pub fn from_row(row: &Row<'_>) -> rusqlite::Result<Self> {
        let authors: String = row.get(2)?;
        let file_type: Option<String> = row.get(13)?;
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
            library: row.get(12)?,
            file_type: file_type.and_then(|t| FileType::ALL.into_iter().find(|f| f.as_str() == t)),
            copy_of: row.get(14)?,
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
    pub libraries: Vec<String>,   // names of all that have it; "" is My Library
    pub paper: Option<Paper>,     // its status, notes and ideas
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ZoteroCollection {
    pub key: String,
    pub library: i64,
    pub name: String,
    pub parent: Option<String>,
    pub item_count: i64, // as Zotero counts, see `list_zotero_collections`
}

/// My Library or a group.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ZoteroLibrary {
    pub id: i64,      // the group's; 0 = My Library
    pub name: String, // "" for My Library
    pub item_count: i64,
    /// The last sync could not read it. `read_at` is of its copy, if any.
    pub is_behind: bool,
    pub read_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LibraryBibtex {
    pub text: String,
    pub left_out: i64, // files without details
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LibraryFilter {
    /// Every word must be in the title, authors, venue, year or an identifier.
    pub search: Option<String>,
    /// A collection's key.
    pub collection: Option<String>,
    /// Also what is in the collections below it.
    pub include_below: bool,
}

/// What to show in Zotero.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum ZoteroTarget {
    Item,
    Pdf,
}
