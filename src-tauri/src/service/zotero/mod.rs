//! The user's Zotero library, read over the interface Zotero offers to
//! programs on the same computer. Zotero is the source and is only ever
//! read; the `zotero_*` tables are a copy of the last reading, shown also
//! when Zotero is closed. EnvForIO's own part (status, notes, ideas) stays
//! in `papers`, matched to the items and never deleted from here.
//!
//! Requests are in `fetch`, writes in `mutation`, reads in `query`.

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
    // Disconnected meanwhile: that wins, also over the very first reading.
    if disconnects.load(Ordering::SeqCst) == disconnected {
        match answer {
            Ok(answer) => mutation::store(&mut db, before.as_ref(), &answer, &now_timestamp())?,
            Err(state) => return query::status(&db, state),
        }
    }
    let state = match query::reading(&db)? {
        Some(_) => ZoteroState::Ready,
        None => ZoteroState::NotConnected,
    };
    query::status(&db, state)
}

/// Whether Zotero can be read right now; asks it only when connected.
pub async fn status<'a>(
    lock: impl Fn() -> MutexGuard<'a, Connection>,
    base: &str,
) -> AppResult<ZoteroStatus> {
    let connected = query::reading(&lock())?.is_some();
    let state = if connected {
        fetch::check(base).await
    } else {
        ZoteroState::NotConnected
    };
    query::status(&lock(), state)
}

#[cfg(test)]
mod tests;
