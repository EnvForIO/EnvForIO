//! Paper map commands; the work is in `service::paper_maps`. A map asks
//! OpenAlex only when it is opened for the first time or read again, and the
//! database lock is not held meanwhile.

use tauri::State;

use crate::config::AppState;
use crate::entity::paper_map::{MapPaper, PaperMap, PaperMapTarget};
use crate::errors::AppResult;
use crate::service::paper_maps::{self, fetch::OPENALEX};

/// The map of a paper: the one kept here, else (or with `refresh`) a new one.
/// None when OpenAlex does not know the paper by its ids: search by title.
#[tauri::command]
#[specta::specta]
pub async fn get_paper_map(
    state: State<'_, AppState>,
    target: PaperMapTarget,
    refresh: bool,
) -> AppResult<Option<PaperMap>> {
    paper_maps::open(|| state.db(), OPENALEX, &target, refresh).await
}

/// Papers with a title like this one, for the user to say which it is.
#[tauri::command]
#[specta::specta]
pub async fn find_paper_matches(title: String) -> AppResult<Vec<MapPaper>> {
    paper_maps::fetch::search(OPENALEX, &title).await
}

/// Remembers that the target is the paper `work_id`.
#[tauri::command]
#[specta::specta]
pub fn confirm_paper_match(
    state: State<'_, AppState>,
    target: PaperMapTarget,
    work_id: String,
) -> AppResult<()> {
    paper_maps::store::name(&state.db(), &target, &work_id)
}
