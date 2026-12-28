//! Zotero commands; the work is in `service::zotero`. Zotero is only read,
//! and the database lock is not held while it is asked.

use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use crate::config::AppState;
use crate::domain::zotero::{item_link, pdf_link};
use crate::entity::paper::Paper;
use crate::entity::zotero::{
    LibraryFilter, ZoteroCollection, ZoteroItem, ZoteroItemDetail, ZoteroStatus, ZoteroTarget,
};
use crate::errors::{AppError, AppResult};
use crate::service::zotero::{self, fetch::LOCAL, mutation, query};

/// Whether Zotero can be read now, and when it last was.
#[tauri::command]
#[specta::specta]
pub async fn zotero_status(state: State<'_, AppState>) -> AppResult<ZoteroStatus> {
    zotero::status(|| state.db(), LOCAL).await
}

/// Reads the library if it changed. The first time, this connects.
#[tauri::command]
#[specta::specta]
pub async fn refresh_zotero(state: State<'_, AppState>) -> AppResult<ZoteroStatus> {
    zotero::refresh(|| state.db(), &state.zotero_disconnects, LOCAL).await
}

/// Forgets what was read. Papers in EnvForIO stay.
#[tauri::command]
#[specta::specta]
pub fn disconnect_zotero(state: State<'_, AppState>) -> AppResult<()> {
    mutation::disconnect(&mut state.db(), &state.zotero_disconnects)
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

#[tauri::command]
#[specta::specta]
pub fn list_zotero_collections(state: State<'_, AppState>) -> AppResult<Vec<ZoteroCollection>> {
    query::collections(&state.db())
}

/// The item's paper, made if needed: call it before linking the item to an
/// idea or giving it a status or notes, then use the paper commands.
#[tauri::command]
#[specta::specta]
pub fn keep_zotero_item(state: State<'_, AppState>, key: String) -> AppResult<Paper> {
    mutation::keep(&mut state.db(), &key)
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
    app.opener()
        .open_url(link, None::<&str>)
        .map_err(|_| AppError::invalid("cannot open Zotero")) // the error has the link in it
}
