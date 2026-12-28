//! The user's jobs and what they showed. Jobs found to have ended arrive as
//! `jobs-ended` from `desktop::monitor`; the main window words the
//! notification and has it shown here.

use tauri::{AppHandle, State};

use crate::config::AppState;
use crate::desktop::job_notice;
use crate::entity::job::{JobChange, JobIdea, JobRecord};
use crate::errors::{AppError, AppResult};
use crate::service::machines::records;

/// Running jobs on the machines with alerts on.
#[tauri::command]
#[specta::specta]
pub fn list_running_jobs(state: State<'_, AppState>) -> AppResult<Vec<JobRecord>> {
    records::running(&state.db())
}

/// Ended jobs the user has not cleared, newest first.
#[tauri::command]
#[specta::specta]
pub fn list_ended_jobs(state: State<'_, AppState>) -> AppResult<Vec<JobRecord>> {
    records::ended(&state.db())
}

#[tauri::command]
#[specta::specta]
pub fn dismiss_ended_jobs(state: State<'_, AppState>, ids: Vec<i64>) -> AppResult<Vec<JobRecord>> {
    records::dismiss(&state.db(), &ids)
}

/// Newest first, at most `limit`; an empty search finds all.
#[tauri::command]
#[specta::specta]
pub fn list_past_jobs(
    state: State<'_, AppState>,
    search: String,
    limit: u32,
) -> AppResult<Vec<JobRecord>> {
    records::past(&state.db(), &search, limit as usize)
}

/// The runs with a result connected to an idea, newest first.
#[tauri::command]
#[specta::specta]
pub fn list_idea_jobs(state: State<'_, AppState>, idea_id: i64) -> AppResult<Vec<JobRecord>> {
    records::of_idea(&state.db(), idea_id)
}

/// The ideas a run can be connected to, recent ones first.
#[tauri::command]
#[specta::specta]
pub fn list_job_ideas(state: State<'_, AppState>) -> AppResult<Vec<JobIdea>> {
    records::ideas(&state.db())
}

#[tauri::command]
#[specta::specta]
pub fn change_job(state: State<'_, AppState>, id: i64, change: JobChange) -> AppResult<()> {
    records::change(&state.db(), id, &change)
}

/// Says in the system's own way that a job has ended.
#[tauri::command]
#[specta::specta]
pub fn notify_job_ended(app: AppHandle, id: i64, title: String, body: String) -> AppResult<()> {
    job_notice::show(&app, id, title, body)
        .map_err(|e| AppError::invalid(format!("could not show a notification: {e}")))
}
