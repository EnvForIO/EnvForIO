//! Reading the copy of the Zotero library.

use rusqlite::{params, Connection, OptionalExtension};

use crate::entity::zotero::{
    LibraryFilter, Reading, ZoteroCollection, ZoteroItem, ZoteroItemDetail, ZoteroState,
    ZoteroStatus, ZOTERO_ITEM_COLUMNS,
};
use crate::errors::{AppError, AppResult};
use crate::service::papers::query as papers;

pub fn gone() -> AppError {
    AppError::invalid("this item is no longer in Zotero")
}

/// The last reading; None when not connected.
pub fn reading(conn: &Connection) -> AppResult<Option<Reading>> {
    let row = conn.query_row(
        "SELECT server_id, version, read_at FROM zotero_state",
        [],
        |r| {
            Ok(Reading {
                server_id: r.get(0)?,
                version: r.get(1)?,
                read_at: r.get(2)?,
            })
        },
    );
    Ok(row.optional()?)
}

pub fn status(conn: &Connection, state: ZoteroState) -> AppResult<ZoteroStatus> {
    Ok(ZoteroStatus {
        state,
        read_at: reading(conn)?.map(|r| r.read_at),
        item_count: conn.query_row("SELECT count(*) FROM zotero_items", [], |r| r.get(0))?,
    })
}

/// Whether every word of `search` is somewhere in the item. Not in SQL:
/// SQLite ignores case only for ASCII, and names are not all ASCII.
fn matches(item: &ZoteroItem, search: &str) -> bool {
    let text = [
        item.title.as_str(),
        &item.authors.join(" "),
        &item.venue,
        &item.year.map(|y| y.to_string()).unwrap_or_default(),
        item.citation_key.as_deref().unwrap_or_default(),
        item.doi.as_deref().unwrap_or_default(),
        item.arxiv_id.as_deref().unwrap_or_default(),
    ]
    .join("\n")
    .to_lowercase();
    search
        .to_lowercase()
        .split_whitespace()
        .all(|word| text.contains(word))
}

/// Last added to Zotero first.
pub fn list(conn: &Connection, filter: &LibraryFilter) -> AppResult<Vec<ZoteroItem>> {
    let sql = format!(
        "SELECT {ZOTERO_ITEM_COLUMNS} FROM zotero_items z
         WHERE ?1 IS NULL OR z.key IN
             (SELECT item_key FROM zotero_item_collections WHERE collection_key = ?1)
         ORDER BY z.added_at DESC, z.key"
    );
    let mut stmt = conn.prepare(&sql)?;
    let mut items = stmt
        .query_map(params![filter.collection], ZoteroItem::from_row)?
        .collect::<Result<Vec<_>, _>>()?;
    if let Some(search) = &filter.search {
        items.retain(|item| matches(item, search));
    }
    Ok(items)
}

pub fn get(conn: &Connection, key: &str) -> AppResult<ZoteroItemDetail> {
    let sql = format!("SELECT {ZOTERO_ITEM_COLUMNS} FROM zotero_items z WHERE z.key = ?1");
    let item = conn
        .query_row(&sql, params![key], ZoteroItem::from_row)
        .optional()?
        .ok_or_else(gone)?;
    let mut stmt = conn.prepare(
        "SELECT c.name FROM zotero_item_collections ic
         JOIN zotero_collections c ON c.key = ic.collection_key
         WHERE ic.item_key = ?1 ORDER BY c.name",
    )?;
    let collections = stmt
        .query_map(params![key], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(ZoteroItemDetail {
        summary: conn.query_row(
            "SELECT summary FROM zotero_items WHERE key = ?1",
            params![key],
            |r| r.get(0),
        )?,
        collections,
        paper: item.paper_id.map(|id| papers::get(conn, id)).transpose()?,
        item,
    })
}

/// The attachment that opens as the item's PDF.
pub fn pdf_key(conn: &Connection, key: &str) -> AppResult<String> {
    conn.query_row(
        "SELECT pdf_key FROM zotero_items WHERE key = ?1",
        params![key],
        |r| r.get::<_, Option<String>>(0),
    )
    .optional()?
    .ok_or_else(gone)?
    .ok_or_else(|| AppError::invalid("this item has no PDF in Zotero"))
}

/// By name; the page puts them under their parents.
pub fn collections(conn: &Connection) -> AppResult<Vec<ZoteroCollection>> {
    let mut stmt = conn.prepare(
        "SELECT c.key, c.name, c.parent,
                (SELECT count(*) FROM zotero_item_collections ic WHERE ic.collection_key = c.key)
         FROM zotero_collections c ORDER BY c.name COLLATE NOCASE, c.key",
    )?;
    let all = stmt
        .query_map([], |r| {
            Ok(ZoteroCollection {
                key: r.get(0)?,
                name: r.get(1)?,
                parent: r.get(2)?,
                item_count: r.get(3)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(all)
}
