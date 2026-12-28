//! Zotero commands; the work is in `service::zotero`. Zotero is only read,
//! and the database lock is not held while it is asked.

use tauri::{AppHandle, Emitter, State};
#[cfg(not(feature = "test-zotero"))]
use tauri_plugin_opener::OpenerExt;

use crate::config::AppState;
use crate::domain::zotero::{item_link, pdf_link};
use crate::entity::found::TextsRead;
use crate::entity::paper::Paper;
use crate::entity::zotero::{
    LibraryBibtex, LibraryFilter, ZoteroCollection, ZoteroItem, ZoteroItemDetail, ZoteroLibrary,
    ZoteroStatus, ZoteroTarget,
};
use crate::errors::{AppError, AppResult};
use crate::service::zotero::{self, bibtex, fetch, mutation, query};

/// Emitted while a sync reads the texts of the papers.
const TEXTS_READ: &str = "zotero-texts-read";

/// Whether a library is connected and when it was last read. Zotero is not asked.
#[tauri::command]
#[specta::specta]
pub fn zotero_status(state: State<'_, AppState>) -> AppResult<ZoteroStatus> {
    zotero::status(&state.db())
}

/// Reads the library if it changed; the first time, this connects. The only
/// command that asks Zotero anything: call it only for a click on Connect or
/// Sync.
#[tauri::command]
#[specta::specta]
pub async fn refresh_zotero(app: AppHandle, state: State<'_, AppState>) -> AppResult<ZoteroStatus> {
    let tell = |read: TextsRead| {
        let _ = app.emit(TEXTS_READ, read); // only the progress on a button
    };
    zotero::refresh(
        || state.db(),
        &state.zotero_disconnects,
        &fetch::address(),
        &state.sentences,
        tell,
    )
    .await
}

/// Forgets what was read. Papers in EnvForIO stay.
#[tauri::command]
#[specta::specta]
pub fn disconnect_zotero(state: State<'_, AppState>) -> AppResult<()> {
    mutation::disconnect(&mut state.db(), &state.zotero_disconnects)?;
    state.sentences.clear();
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn list_library(
    state: State<'_, AppState>,
    filter: LibraryFilter,
) -> AppResult<Vec<ZoteroItem>> {
    query::list(&state.db(), &filter)
}

#[tauri::command]
#[specta::specta]
pub fn get_zotero_item(state: State<'_, AppState>, key: String) -> AppResult<ZoteroItemDetail> {
    query::get(&state.db(), &key)
}

/// My Library, then the groups.
#[tauri::command]
#[specta::specta]
pub fn list_zotero_libraries(state: State<'_, AppState>) -> AppResult<Vec<ZoteroLibrary>> {
    query::libraries(&state.db())
}

/// Of all libraries. Counts what is directly in each, as Zotero does, or with
/// `include_below` also what is in the ones below.
#[tauri::command]
#[specta::specta]
pub fn list_zotero_collections(
    state: State<'_, AppState>,
    include_below: bool,
) -> AppResult<Vec<ZoteroCollection>> {
    query::collections(&state.db(), include_below)
}

/// The item's paper, made if needed: call it before linking the item to an
/// idea or giving it a status or notes, then use the paper commands.
#[tauri::command]
#[specta::specta]
pub fn keep_zotero_item(state: State<'_, AppState>, key: String) -> AppResult<Paper> {
    mutation::keep(&mut state.db(), &key)
}

/// One BibTeX entry for each Zotero item and each paper only in EnvForIO.
#[tauri::command]
#[specta::specta]
pub fn library_bibtex(
    state: State<'_, AppState>,
    keys: Vec<String>,
    paper_ids: Vec<i64>,
) -> AppResult<LibraryBibtex> {
    bibtex::bibtex(&state.db(), &keys, &paper_ids)
}

/// Shows an item in Zotero, or opens its PDF there. Starts Zotero if it is
/// closed. `key` is the item's in both cases.
#[tauri::command]
#[specta::specta]
pub fn open_in_zotero(
    app: AppHandle,
    state: State<'_, AppState>,
    key: String,
    target: ZoteroTarget,
) -> AppResult<()> {
    let link = match target {
        ZoteroTarget::Item => item_link(&key),
        ZoteroTarget::Pdf => pdf_link(&query::pdf_key(&state.db(), &key)?),
    }
    .ok_or_else(|| AppError::invalid("not a Zotero key"))?;
    open(&app, &link)
}

#[cfg(not(feature = "test-zotero"))]
pub(super) fn open(app: &AppHandle, link: &str) -> AppResult<()> {
    app.opener()
        .open_url(link, None::<&str>)
        .map_err(|_| AppError::invalid("cannot open Zotero")) // the error has the link in it
}

/// A test build must not start the user's Zotero.
#[cfg(feature = "test-zotero")]
pub(super) fn open(_: &AppHandle, link: &str) -> AppResult<()> {
    log::info!("test build, not opened: {link}");
    Ok(())
}
