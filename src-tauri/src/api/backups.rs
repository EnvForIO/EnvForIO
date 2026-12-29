//! Backup commands; the work is in `db::backup`.

use std::sync::Arc;

use chrono::Local;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

use crate::config::AppState;
use crate::db::backup::{self, Backup, BackupProblem};
use crate::db::rescue::Rescued;
use crate::desktop::monitor::Monitor;
use crate::domain::day;
use crate::errors::{AppError, AppResult};
use crate::service::{machines, settings, submissions};

/// Newest first.
#[tauri::command]
#[specta::specta]
pub fn list_backups(state: State<'_, AppState>) -> Vec<Backup> {
    backup::list(&backup::folder(&state.database))
}

/// Whether the daily backups fail or are missing; None if all is well.
#[tauri::command]
#[specta::specta]
pub fn get_backup_problem(state: State<'_, AppState>) -> Option<BackupProblem> {
    let failure = state.backup_failure.lock().unwrap().clone();
    let folder = backup::folder(&state.database);
    backup::problem(&folder, failure, state.started, Local::now())
}

/// How EnvForIO started although the database was lost, the first time this
/// is asked; None if it was not.
#[tauri::command]
#[specta::specta]
pub fn take_rescued(state: State<'_, AppState>) -> Option<Rescued> {
    state.rescued.lock().unwrap().take()
}

/// Puts a backup in place of all current data (which is saved first), then
/// reloads every window: nothing they show or have selected holds any more.
#[tauri::command]
#[specta::specta]
pub fn restore_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    monitor: State<'_, Arc<Monitor>>,
    name: String,
) -> AppResult<()> {
    let mut db = state.db();
    let folder = backup::folder(&state.database);
    backup::restore(&mut db, &folder, &name, Local::now())?;
    state.undo_stack().clear();
    settings::apply(&db)?;
    // Jobs running back then would now be reported as just ended.
    machines::jobs::forget_all(&db)?;
    // Its reviews are not in the backup, and its reminders are old news.
    let now = Local::now().timestamp_millis();
    submissions::reminders::skip_past(&db, day::day_of_ms(now), now)?;
    let used = submissions::texts::used(&db)?;
    if let Err(e) = state.reviews.after_restore(&used, now) {
        log::warn!("the texts of reviews were not looked through: {e}");
    }
    let machines = machines::list(&db)?;
    drop(db);
    monitor.set_machines(machines);
    for window in app.webview_windows().values() {
        if let Err(e) = window.eval("window.location.reload()") {
            log::warn!("could not reload {}: {e}", window.label());
        }
    }
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn open_backup_folder(app: AppHandle, state: State<'_, AppState>) -> AppResult<()> {
    let folder = backup::folder(&state.database);
    app.opener()
        .open_path(folder.to_string_lossy(), None::<&str>)
        .map_err(|e| AppError::invalid(format!("could not open the backups folder: {e}")))
}
