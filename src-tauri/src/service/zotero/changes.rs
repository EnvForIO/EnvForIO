//! What a reading changed, for the line shown after a sync ("12 new, 3
//! updated"): the copy before it is compared with the copy after it.

use std::collections::HashMap;

use rusqlite::Connection;

use crate::entity::zotero::LibraryChanges;
use crate::errors::AppResult;

/// Each item's key with all its details and the collections it is in.
type Snapshot = HashMap<String, String>;

pub fn snapshot(conn: &Connection) -> AppResult<Snapshot> {
    let mut items: Snapshot = conn
        .prepare(
            "SELECT key, json_array(title, authors, year, venue, kind, doi, arxiv_id, url,
                                    summary, citation_key, pdf_key, file_type)
             FROM zotero_items",
        )?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    // In one pass: there is no index from an item to its collections.
    let mut stmt = conn.prepare(
        "SELECT item_key, collection_key FROM zotero_item_collections ORDER BY collection_key",
    )?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        if let Some(details) = items.get_mut(&row.get::<_, String>(0)?) {
            details.push_str(&row.get::<_, String>(1)?);
        }
    }
    Ok(items)
}

pub fn compare(before: &Snapshot, after: &Snapshot) -> LibraryChanges {
    let count = |all: &Snapshot, test: &dyn Fn(&str, &str) -> bool| {
        all.iter().filter(|(k, v)| test(k, v)).count() as i64
    };
    LibraryChanges {
        added: count(after, &|key, _| !before.contains_key(key)),
        updated: count(after, &|key, now| before.get(key).is_some_and(|b| b != now)),
        removed: count(before, &|key, _| !after.contains_key(key)),
    }
}
