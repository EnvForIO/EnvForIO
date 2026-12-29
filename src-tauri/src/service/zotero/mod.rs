//! The user's Zotero library, read over the interface Zotero offers to
//! programs on the same computer. Zotero is the source and is only ever
//! read; the `zotero_*` tables are a copy of the last reading, shown also
//! when Zotero is closed. EnvForIO's own part (status, notes, ideas) stays
//! in `papers`, matched to the items and never deleted from here.
//!
//! Zotero is asked only by `refresh`, and that runs only when the user
//! clicks Connect or Sync: no timer, no start-up check, nothing else.
//!
//! Requests are in `fetch`, the PDFs' texts in `texts`, who cites whom in
//! `citations`, writes in `mutation`, reads in `query`.

pub mod bibtex;
mod changes;
mod citations;
pub mod fetch;
pub mod mutation;
pub mod query;
mod texts;

use std::ops::DerefMut;
use std::sync::atomic::{AtomicU64, Ordering};

use rusqlite::Connection;

use crate::domain::day::now_timestamp;
use crate::entity::found::TextsRead;
use crate::entity::zotero::{ZoteroState, ZoteroStatus};
use crate::errors::AppResult;
use crate::service::find::index::Index;

/// Reads the library if it changed; the first time, this connects. That
/// Zotero is closed or switched off is a status, not an error, and leaves
/// the last reading as it was. `lock` is not held during the requests;
/// `disconnects` counts the disconnects, to notice one made during them;
/// `tell` hears how far the texts of the papers are.
pub async fn refresh<C: DerefMut<Target = Connection>>(
    lock: impl Fn() -> C,
    disconnects: &AtomicU64,
    base: &str,
    index: &Index,
    tell: impl Fn(TextsRead),
) -> AppResult<ZoteroStatus> {
    let (before, disconnected) = {
        let db = lock();
        (query::reading(&db)?, disconnects.load(Ordering::SeqCst))
    };
    let answer = fetch::read(base, before.as_ref()).await;
    let changes = {
        let mut db = lock();
        // Disconnected meanwhile: that wins, also over the very first reading.
        if disconnects.load(Ordering::SeqCst) != disconnected {
            return status(&db);
        }
        match answer {
            Ok(answer) => mutation::store(&mut db, before.as_ref(), &answer, &now_timestamp())?,
            Err(state) => return query::status(&db, state),
        }
    };
    let server_id = query::reading(&lock())?.map(|r| r.server_id);
    if let Some(server_id) = server_id {
        let goes_on = || disconnects.load(Ordering::SeqCst) == disconnected;
        let updated = texts::update(&lock, index, base, &server_id, goes_on, tell).await;
        // The library is read, and shown, whatever happens to its texts.
        match updated {
            Ok(true) => citations::update(&lock, index)?,
            Ok(false) => {}
            Err(e) => log::error!("texts not kept: {e}"),
        }
    }
    Ok(ZoteroStatus {
        changes,
        ..status(&lock())?
    })
}

/// Whether a library is connected and when it was last read. Zotero itself
/// is not asked.
pub fn status(conn: &Connection) -> AppResult<ZoteroStatus> {
    let state = match query::reading(conn)? {
        Some(_) => ZoteroState::Ready,
        None => ZoteroState::NotConnected,
    };
    query::status(conn, state)
}

#[cfg(test)]
mod tests;
