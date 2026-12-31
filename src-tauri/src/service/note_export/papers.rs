//! The papers a note cites. `service::citations` knows them; here a paper
//! that a note cites by an old and by a new key becomes one again, or it
//! would be in the list of references twice, and two that differ in the case
//! of their keys only stay two.

use std::collections::HashMap;

use rusqlite::Connection;

use crate::domain::notes::cites::is_label;
use crate::domain::notes::links;
use crate::entity::citation::Bibliography;
use crate::errors::AppResult;
use crate::service::citations::{self, Library};

#[derive(Debug, Default)]
pub struct Papers {
    pub list: Bibliography,
    /// Keys of the note by the one that is written in their place.
    pub renamed: HashMap<String, String>,
}

impl Papers {
    pub fn key<'a>(&'a self, written: &'a str) -> &'a str {
        self.renamed.get(written).map_or(written, String::as_str)
    }
}

/// The keys in a note, each once, in the order they come.
pub fn keys(note: &str) -> Vec<String> {
    let mut keys: Vec<String> = Vec::new();
    for part in links::cites(note).into_iter().flat_map(|cite| cite.parts) {
        if !is_label(&part.key) && !keys.contains(&part.key) {
            keys.push(part.key);
        }
    }
    keys
}

/// Writes nothing: once the file is there, call `citations::keep`.
pub fn papers(conn: &Connection, library: &Library, keys: &[String]) -> AppResult<Papers> {
    // By paper: the key that all its places get.
    let mut chosen: HashMap<&str, &str> = HashMap::new();
    for key in keys {
        let Some(found) = library.find(key) else {
            continue;
        };
        let paper = found.paper;
        let is_offered = library
            .with_key(&paper.target())
            .is_some_and(|(_, offered)| offered == key);
        // The one it has now goes before older ones.
        let slot = chosen.entry(&paper.reference).or_insert(key);
        if is_offered {
            *slot = key;
        }
    }
    let mut renamed = HashMap::new();
    for key in keys {
        let paper = library.find(key).map(|found| found.paper);
        let one = paper.and_then(|paper| chosen.get(paper.reference.as_str()));
        if let Some(one) = one.filter(|one| *one != key) {
            renamed.insert(key.clone(), one.to_string());
        }
    }
    let left = keys.iter().filter(|key| !renamed.contains_key(*key));
    let list = citations::bibliography(conn, &left.cloned().collect::<Vec<_>>())?;
    // What BibTeX needs another key for, also where an older key leads there.
    for one in renamed.values_mut() {
        if let Some(own) = list.renamed.get(one) {
            one.clone_from(own);
        }
    }
    renamed.extend(list.renamed.clone());
    Ok(Papers { list, renamed })
}
