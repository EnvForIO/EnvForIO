//! The BibTeX of what notes cite.

use std::collections::HashSet;

use rusqlite::Connection;

use super::library::{Library, Paper};
use crate::domain::paper_ref::{bibtex_as, PaperMeta};
use crate::entity::citation::Bibliography;
use crate::errors::AppResult;
use crate::service::papers::query as papers;
use crate::service::zotero::query as zotero;

pub fn meta(conn: &Connection, paper: &Paper) -> AppResult<PaperMeta> {
    match (&paper.item, paper.id) {
        (Some(item), _) => zotero::meta(conn, item),
        (None, id) => papers::meta(conn, id.unwrap_or_default()),
    }
}

/// One entry for each of `keys`, under that very key, or the one in `renamed`:
/// that is what the file with the note's text must have. Writes nothing: after the file is made, call
/// `keep` with the keys.
///
/// NOTE: a paper that a note cites by its old and its new key gets an entry
/// for each, or LaTeX would not find one of them.
pub fn bibliography(conn: &Connection, keys: &[String]) -> AppResult<Bibliography> {
    let library = Library::load(conn)?;
    let mut list = Bibliography::default();
    let mut entries = Vec::new();
    let mut done = HashSet::new();
    // In small letters, as BibTeX compares them. No new key takes one of these.
    let written: HashSet<String> = keys.iter().map(|key| key.to_lowercase()).collect();
    let mut used = HashSet::new();
    for key in keys.iter().filter(|key| done.insert(key.as_str())) {
        match library.find(key) {
            Some(found) => {
                let mut own = key.clone();
                let mut n = 1;
                let is_taken = |own: &str, n: i32| n > 1 && written.contains(own);
                while is_taken(&own.to_lowercase(), n) || !used.insert(own.to_lowercase()) {
                    n += 1;
                    own = format!("{key}-{n}");
                }
                entries.push(bibtex_as(&meta(conn, found.paper)?, &own));
                if own != *key {
                    list.renamed.insert(key.clone(), own);
                }
                list.found.push(key.clone());
            }
            None => list.missing.push(key.clone()),
        }
    }
    list.bibtex = entries.join("\n\n");
    Ok(list)
}
