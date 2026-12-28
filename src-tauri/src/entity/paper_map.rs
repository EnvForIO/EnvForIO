//! A paper map: one paper and those closest to it in the literature.

use serde::{Deserialize, Serialize};
use specta::Type;

/// The paper whose map is wanted. The first of these that is known is used.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PaperMapTarget {
    pub work_id: Option<String>, // OpenAlex id; set for a paper picked on a map
    pub doi: Option<String>,
    pub arxiv_id: Option<String>,
    pub title: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MapPaper {
    pub work_id: String,
    pub title: String,
    pub authors: Vec<String>, // OpenAlex names at most 100
    pub year: Option<i64>,
    pub venue: String,
    pub doi: Option<String>,
    pub arxiv_id: Option<String>,
    pub url: String,
    pub summary: String, // empty where the publisher does not share it
    pub cited: i64,      // times cited, by OpenAlex's count
}

/// A paper on the map; closeness to the centre is 0..=1, the nearest has 1.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NearPaper {
    pub paper: MapPaper,
    pub closeness: f64,
}

/// A paper beside the map, with how many papers on it it is tied to.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SharedPaper {
    pub paper: MapPaper,
    pub count: i64,
}

/// Two papers on the map, by work id, and how alike they are (0..=1).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct MapLink {
    pub a: String,
    pub b: String,
    pub weight: f64,
}

/// What is kept in the database.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MapContent {
    pub centre: MapPaper,
    pub near: Vec<NearPaper>, // closest first
    pub links: Vec<MapLink>,
    pub earlier: Vec<SharedPaper>, // cited by `count` papers on the map
    pub later: Vec<SharedPaper>,   // cites `count` papers on the map
}

/// A paper of the map that the user has. Looked up each time a map is shown.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OwnedPaper {
    pub work_id: String,
    pub paper_id: Option<i64>,
    pub zotero_key: Option<String>,
    pub has_notes: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PaperMap {
    pub content: MapContent,
    pub owned: Vec<OwnedPaper>,
    pub read_at: String,
}
