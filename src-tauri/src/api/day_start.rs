//! Commands for the start of My Day; the work is in `service::day_start`.

use chrono::Local;
use tauri::State;

use crate::config::AppState;
use crate::errors::AppResult;
use crate::service::day_start::{self, DayNews};

/// The user clicked, typed or scrolled in the main window.
#[tauri::command]
#[specta::specta]
pub fn note_use(state: State<'_, AppState>) -> AppResult<()> {
    day_start::note_use(&state.db(), Local::now().timestamp_millis())
}

/// What happened since the last work.
#[tauri::command]
#[specta::specta]
pub fn get_day_news(state: State<'_, AppState>) -> AppResult<DayNews> {
    day_start::news(&state.db(), Local::now().timestamp_millis())
}

/// Takes runs and moved deadlines (by their project) off My Day.
#[tauri::command]
#[specta::specta]
pub fn clear_day_news(
    state: State<'_, AppState>,
    run_ids: Vec<i64>,
    project_ids: Vec<i64>,
) -> AppResult<()> {
    day_start::clear(&mut state.db(), &run_ids, &project_ids)
}
