//! Paper maps: read from OpenAlex once, then kept here with their date.
//! Requests in `source`, a map from them in `fetch`, the kept maps in `store`, the rules in
//! `domain::paper_map`.

pub mod fetch;
mod parse;
mod source;
pub mod store;

use std::ops::Deref;

use rusqlite::Connection;

use crate::domain::day::now_timestamp;
use crate::entity::paper_map::{PaperMap, PaperMapTarget};
use crate::errors::AppResult;

/// The kept map of a paper, else (or with `refresh`) a new one. `None` when
/// OpenAlex does not know the paper. Takes the database only between requests.
pub async fn open<C: Deref<Target = Connection>>(
    db: impl Fn() -> C,
    base: &str,
    target: &PaperMapTarget,
    refresh: bool,
) -> AppResult<Option<PaperMap>> {
    let known = store::work_id(&db(), target)?;
    if let (Some(id), false) = (&known, refresh) {
        let kept = store::load(&db(), id)?;
        if kept.is_some() {
            return Ok(kept);
        }
    }
    let Some(content) = fetch::map(base, known.as_deref(), target).await? else {
        return Ok(None);
    };
    let read_at = now_timestamp();
    let conn = db();
    // An empty one is not kept: OpenAlex may have the references next week.
    if !content.near.is_empty() {
        store::save(&conn, &content, &read_at)?;
        store::name(&conn, target, &content.centre.work_id)?;
    }
    store::shown(&conn, content, read_at).map(Some)
}

#[cfg(test)]
mod tests;
