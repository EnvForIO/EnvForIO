//! The user's jobs and what they showed. Jobs found to have ended arrive as
//! `jobs-ended` from `desktop::monitor`; the main window words the
//! notification and has it shown here.

use tauri::{AppHandle, State};

use crate::config::AppState;
use crate::desktop::notices;
use crate::entity::job::{JobChange, JobIdea, JobRecord, RunFilter, SeenJob};
use crate::entity::note::{LinkTarget, Mention};
use crate::errors::{AppError, AppResult};
use crate::service::machines::{jobs, records};
use crate::service::notes::{mentions, refs, run_refs};

/// Running jobs that are followed: on the machines with alerts on, and those
/// the user wrote on.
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

/// Newest first, at most `limit`.
#[tauri::command]
#[specta::specta]
pub fn list_past_jobs(
    state: State<'_, AppState>,
    filter: RunFilter,
    limit: u32,
) -> AppResult<Vec<JobRecord>> {
    records::past(&state.db(), &filter, limit as usize)
}

#[tauri::command]
#[specta::specta]
pub fn get_job(state: State<'_, AppState>, id: i64) -> AppResult<JobRecord> {
    records::get(&state.db(), id)
}

/// A link to a run, to paste into a note: `[[run:...|its title]]`.
#[tauri::command]
#[specta::specta]
pub fn get_job_link(state: State<'_, AppState>, id: i64) -> AppResult<String> {
    let job = records::get(&state.db(), id)?;
    Ok(format!("[[{}]]", run_refs::insert(&job)))
}

/// The notes on ideas, papers and tasks that link to a run.
#[tauri::command]
#[specta::specta]
pub fn list_job_mentions(state: State<'_, AppState>, id: i64) -> AppResult<Vec<Mention>> {
    let db = state.db();
    let leads = refs::leads_to(&db, &LinkTarget::Run { id })?;
    mentions::list(&db, leads)
}

/// The runs with a result connected to an idea, newest first.
#[tauri::command]
#[specta::specta]
pub fn list_idea_jobs(state: State<'_, AppState>, idea_id: i64) -> AppResult<Vec<JobRecord>> {
    records::of_idea(&state.db(), idea_id)
}

/// The ideas a run can be connected to, recent ones first; or only those
/// that have runs.
#[tauri::command]
#[specta::specta]
pub fn list_job_ideas(state: State<'_, AppState>, with_runs: bool) -> AppResult<Vec<JobIdea>> {
    records::ideas(&state.db(), with_runs)
}

#[tauri::command]
#[specta::specta]
pub fn change_job(state: State<'_, AppState>, id: i64, change: JobChange) -> AppResult<()> {
    records::change(&state.db(), id, &change)
}

/// Keeps what a job seen running is to test, whether or not it is followed
/// already.
#[tauri::command]
#[specta::specta]
pub fn note_job(state: State<'_, AppState>, job: SeenJob, aim: String) -> AppResult<()> {
    jobs::note(&state.db(), &job, &aim)
}

/// Says in the system's own way that a job has ended.
#[tauri::command]
#[specta::specta]
pub fn notify_job_ended(app: AppHandle, id: i64, title: String, body: String) -> AppResult<()> {
    notices::show(&app, notices::Subject::Job(id), title, body)
        .map_err(|e| AppError::invalid(format!("could not show a notification: {e}")))
}
