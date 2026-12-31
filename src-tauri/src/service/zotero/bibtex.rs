//! BibTeX for papers picked in the Library, with the keys the notes cite
//! them by (`service::citations`): a paper's own in Zotero, if it has one.

use std::collections::HashSet;

use rusqlite::Connection;

use super::query;
use crate::domain::paper_ref::bibtex_as;
use crate::entity::note::LinkTarget;
use crate::entity::zotero::LibraryBibtex;
use crate::errors::{AppError, AppResult};
use crate::service::citations::{self, Library};

/// One entry for each Zotero item, then for each paper that is only in
/// EnvForIO, and one for all copies of a paper. Files without details have
/// nothing to cite. The keys stay with their papers from now on.
pub fn bibtex(conn: &Connection, keys: &[String], paper_ids: &[i64]) -> AppResult<LibraryBibtex> {
    let library = Library::load(conn)?;
    let mut left_out = 0;
    let mut wanted = Vec::new();
    for key in keys {
        match query::is_file(conn, key)? {
            true => left_out += 1,
            false => wanted.push(LinkTarget::ZoteroItem { key: key.clone() }),
        }
    }
    wanted.extend(paper_ids.iter().map(|id| LinkTarget::Paper { id: *id }));

    let mut used = HashSet::new();
    let mut entries = Vec::new();
    for target in &wanted {
        let found = library.with_key(target);
        let (paper, key) = found.ok_or_else(|| AppError::fault("a paper without a key"))?;
        if used.insert(key.to_string()) {
            entries.push(bibtex_as(&citations::meta(conn, paper)?, key));
        }
    }
    let used: Vec<String> = used.into_iter().collect();
    citations::keep(conn, &library, &used)?;
    Ok(LibraryBibtex {
        text: entries.join("\n\n"),
        left_out,
    })
}
