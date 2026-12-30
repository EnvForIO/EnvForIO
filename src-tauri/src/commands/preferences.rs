//! Preferences management commands.
//!
//! Handles loading and saving user preferences to disk.

use std::path::PathBuf;
use tauri::{AppHandle, Manager, Runtime};

use crate::errors::{AppError, AppResult};
use crate::language;
use crate::types::{validate_theme, AppPreferences};

fn failed(why: impl ToString) -> AppError {
    let e = AppError::refused("error.preferences").with("why", why);
    log::error!("preferences: {}", e.message());
    e
}

fn path<R: Runtime>(app: &AppHandle<R>) -> AppResult<PathBuf> {
    let folder = app.path().app_data_dir().map_err(failed)?;
    std::fs::create_dir_all(&folder).map_err(failed)?;
    Ok(folder.join("preferences.json"))
}

/// What is saved, or the defaults when nothing is yet.
fn load<R: Runtime>(app: &AppHandle<R>) -> AppResult<AppPreferences> {
    let path = path(app)?;
    if !path.exists() {
        return Ok(AppPreferences::default());
    }
    let contents = std::fs::read_to_string(&path).map_err(failed)?;
    serde_json::from_str(&contents).map_err(failed)
}

/// For Rust itself, before there is any window. None on any failure.
pub fn read<R: Runtime>(app: &AppHandle<R>) -> Option<AppPreferences> {
    load(app).ok()
}

#[tauri::command]
#[specta::specta]
pub async fn load_preferences(app: AppHandle) -> AppResult<AppPreferences> {
    load(&app)
}

/// Saves user preferences to disk.
/// Uses atomic write (temp file + rename) to prevent corruption.
#[tauri::command]
#[specta::specta]
pub async fn save_preferences(app: AppHandle, preferences: AppPreferences) -> AppResult<()> {
    validate_theme(&preferences.theme).map_err(AppError::fault)?;
    log::debug!("Saving preferences to disk: {preferences:?}");
    let path = path(&app)?;
    let json = serde_json::to_string_pretty(&preferences).map_err(failed)?;

    // Write to a temporary file first, then rename (atomic operation)
    let beside = path.with_extension("tmp");
    std::fs::write(&beside, json).map_err(failed)?;
    if let Err(e) = std::fs::rename(&beside, &path) {
        if let Err(e) = std::fs::remove_file(&beside) {
            log::warn!("Failed to remove temp file after rename failure: {e}");
        }
        return Err(failed(e));
    }
    #[cfg(desktop)]
    crate::desktop::titles::show(&app);
    Ok(())
}

/// The language every window shows: "zh-Hans". The one chosen, or the system's.
#[tauri::command]
#[specta::specta]
pub fn get_language(app: AppHandle) -> String {
    language::current(&app)
}
