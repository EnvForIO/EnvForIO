//! Finding sentences, and opening Zotero where one stands. The work is in
//! `service::find`; nothing outside this computer is asked.

use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager};

use super::zotero::open;
use crate::config::AppState;
use crate::domain::zotero::place_link;
use crate::entity::found::FoundSentences;
use crate::errors::{AppError, AppResult};
use crate::service::find;
use crate::service::notes::Notes;

/// The sentences with all the words typed, the `most` best of each group.
/// Waits for the notes, so on a thread made for waiting.
#[tauri::command]
#[specta::specta]
pub async fn find_sentences(
    app: AppHandle,
    search: String,
    most: u32,
) -> AppResult<FoundSentences> {
    let find = move || {
        let state = app.state::<AppState>();
        let notes = app.try_state::<Notes>();
        let most = usize::try_from(most).unwrap_or(usize::MAX);
        find::find(
            || state.db(),
            &state.sentences,
            notes.as_deref(),
            &search,
            most,
        )
    };
    let done = spawn_blocking(find).await;
    done.map_err(|e| {
        log::error!("the search stopped: {e}");
        AppError::refused("error.search")
    })?
}

/// Opens a PDF in Zotero at a page (of the file, from 1) or a highlight.
/// Starts Zotero if it is closed.
#[tauri::command]
#[specta::specta]
pub fn open_pdf_at(
    app: AppHandle,
    pdf_key: String,
    page: Option<u32>,
    annotation: Option<String>,
) -> AppResult<()> {
    let link = place_link(&pdf_key, page, annotation.as_deref())
        .ok_or_else(|| AppError::refused("error.zotero.pdfGone"))?;
    open(&app, &link)
}
