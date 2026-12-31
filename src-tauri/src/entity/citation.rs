//! Papers as they are cited in notes, see `service::citations`.

use std::collections::HashMap;

use serde::Serialize;
use specta::Type;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CitedPaper {
    /// The key to cite it with from now on.
    pub key: String,
    /// What a `[[link]]` to it goes by: "paper:10.1038/nature14539".
    pub reference: String,
    pub title: String, // can be empty
    pub authors: Vec<String>,
    /// Those of them that are one piece, as organisations are.
    pub whole_names: Vec<String>,
    pub year: Option<i64>,
    pub venue: String,
}

/// A key as it is written in a note.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Citation {
    pub key: String,
    /// None: no paper in the library has it.
    pub paper: Option<CitedPaper>,
    /// It may be meant for another paper: the person has to say.
    pub is_unsure: bool,
    /// Those that have the same key in Zotero, or had it.
    pub others: Vec<CitedPaper>,
    /// A paper had it once, so it is a key and not somebody's name.
    pub was_known: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct CitationHits {
    pub papers: Vec<CitedPaper>, // the first ones
    pub total: u32,
}

/// What the notes cite, as a .bib file.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Type)]
pub struct Bibliography {
    pub bibtex: String,
    pub found: Vec<String>,
    pub missing: Vec<String>,
    /// Those of `found` whose entry has another key, by the one in the note:
    /// BibTeX takes "Li2020" and "li2020" for the same.
    pub renamed: HashMap<String, String>,
}
