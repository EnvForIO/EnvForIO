//! The user's Zotero library, read over the interface Zotero offers to
//! programs on the same computer. Zotero is the source and is only ever
//! read; the `zotero_*` tables are a copy of the last reading, shown also
//! when Zotero is closed. EnvForIO's own part (status, notes, ideas) stays
//! in `papers`, matched to the items and never deleted from here.
//!
//! Zotero is asked only by `refresh`, and that runs only when the user
//! clicks Connect or Sync: no timer, no start-up check, nothing else.
//!
//! Requests are in `fetch`, writes in `mutation`, reads in `query`.

pub mod bibtex;
mod changes;
pub mod fetch;
pub mod mutation;
pub mod query;

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::MutexGuard;

use rusqlite::Connection;

use crate::domain::day::now_timestamp;
use crate::entity::zotero::{ZoteroState, ZoteroStatus};
use crate::errors::AppResult;

/// Reads the library if it changed; the first time, this connects. That
/// Zotero is closed or switched off is a status, not an error, and leaves
/// the last reading as it was. `lock` is not held during the requests;
/// `disconnects` counts the disconnects, to notice one made during them.
pub async fn refresh<'a>(
    lock: impl Fn() -> MutexGuard<'a, Connection>,
    disconnects: &AtomicU64,
    base: &str,
) -> AppResult<ZoteroStatus> {
    let (before, disconnected) = {
        let db = lock();
        (query::reading(&db)?, disconnects.load(Ordering::SeqCst))
    };
    let answer = fetch::read(base, before.as_ref()).await;
    let mut db = lock();
    let mut changes = None;
    // Disconnected meanwhile: that wins, also over the very first reading.
    if disconnects.load(Ordering::SeqCst) == disconnected {
        match answer {
            Ok(answer) => {
                changes = mutation::store(&mut db, before.as_ref(), &answer, &now_timestamp())?;
            }
            Err(state) => return query::status(&db, state),
        }
    }
    Ok(ZoteroStatus {
        changes,
        ..status(&db)?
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
