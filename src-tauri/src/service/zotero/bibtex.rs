//! BibTeX for papers picked in the Library. A paper's citation key in
//! Zotero is kept, so it is the one already used in the user's documents.

use std::collections::HashSet;

use rusqlite::Connection;

use super::query;
use crate::domain::paper_ref::{bibtex_as, bibtex_key};
use crate::entity::zotero::LibraryBibtex;
use crate::errors::AppResult;
use crate::service::papers::query as papers;

/// One entry for each Zotero item, then for each paper that is only in
/// EnvForIO. BibTeX refuses a file with the same key twice, so the second
/// one gets "-2". Files without details have nothing to cite.
pub fn bibtex(conn: &Connection, keys: &[String], paper_ids: &[i64]) -> AppResult<LibraryBibtex> {
    let mut metas = Vec::new();
    let mut left_out = 0;
    for key in keys {
        if query::is_file(conn, key)? {
            left_out += 1;
            continue;
        }
        metas.push(query::meta(conn, key)?);
    }
    for id in paper_ids {
        metas.push(papers::meta(conn, *id)?);
    }
    let mut used = HashSet::new();
    let mut entries = Vec::new();
    for (meta, citation_key) in metas {
        let base = citation_key.unwrap_or_else(|| bibtex_key(&meta));
        let mut key = base.clone();
        let mut n = 1;
        while !used.insert(key.clone()) {
            n += 1;
            key = format!("{base}-{n}");
        }
        entries.push(bibtex_as(&meta, &key));
    }
    Ok(LibraryBibtex {
        text: entries.join("\n\n"),
        left_out,
    })
}
