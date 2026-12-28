//! A map of the user's own papers: which are about the same thing, and which
//! cite each other.

use serde::{Deserialize, Serialize};
use specta::Type;

/// The papers wanted on a map, named as the Library's list does.
#[derive(Debug, Clone, Default, PartialEq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LibraryMapRequest {
    pub keys: Vec<String>,   // of Zotero items
    pub paper_ids: Vec<i64>, // of papers only in EnvForIO
}

/// One paper of the library.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum MapTarget {
    Item(String), // a Zotero key
    Paper(i64),   // a paper's id
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MapPaper {
    /// As in the Library's list: a Zotero key, or "paper-12".
    pub id: String,
    pub title: String,
    pub authors: Vec<String>,
    pub year: Option<i64>,
    pub venue: String,
    pub cited_here: i64, // papers of the library that cite it
    pub has_notes: bool,
    /// To the centre, 0..=1; 0 on a map without one.
    pub closeness: f64,
}

/// Two papers on a map, by id. `cites`: `a` cites `b`; else they only are
/// about the same thing.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MapLink {
    pub a: String,
    pub b: String,
    pub weight: f64, // 0..=1
    pub cites: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LibraryMap {
    pub centre: Option<String>,
    /// The centre first, then the closest; without a centre those with the
    /// most ties first.
    pub papers: Vec<MapPaper>,
    /// All that were asked for and are there; `papers` has at most 600.
    pub total: i64,
    pub links: Vec<MapLink>,
    /// Citations were looked for. If not, one sync does it.
    pub has_citations: bool,
}
