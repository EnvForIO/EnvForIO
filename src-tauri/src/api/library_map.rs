//! Maps of the user's own papers; the work is in `service::library_map`.
//! Nothing outside this computer is asked. Async, so that a large library
//! does not hold up the window.

use tauri::State;

use crate::config::AppState;
use crate::entity::library_map::{LibraryMap, LibraryMapRequest, MapTarget};
use crate::errors::AppResult;
use crate::service::library_map::Papers;

/// These papers and how they are tied to each other.
#[tauri::command(async)]
#[specta::specta]
pub fn get_library_map(
    state: State<'_, AppState>,
    request: LibraryMapRequest,
) -> AppResult<LibraryMap> {
    let papers = Papers::read(&state.db())?;
    Ok(papers.map(&request))
}

/// One paper and those of the library closest to it. None if it is gone.
#[tauri::command(async)]
#[specta::specta]
pub fn get_paper_map(
    state: State<'_, AppState>,
    target: MapTarget,
) -> AppResult<Option<LibraryMap>> {
    let papers = Papers::read(&state.db())?;
    Ok(papers.around(&target))
}
