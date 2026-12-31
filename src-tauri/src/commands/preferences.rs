//! Preferences management commands.
//!
//! Handles loading and saving user preferences to disk. What a file of another
//! version means is in `domain/saved_preferences.rs`. A damaged file is told to
//! the user (`src/services/preferences.ts`) and copied aside before the first
//! change of a setting writes over it.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, Runtime};

use crate::domain::day;
use crate::domain::saved_preferences::{self, Saved};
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

/// None when there is no file yet.
fn text(path: &Path) -> AppResult<Option<String>> {
    match std::fs::read(path) {
        Ok(bytes) => Ok(Some(String::from_utf8_lossy(&bytes).into_owned())),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(failed(e)),
    }
}

/// What is saved, or the defaults when nothing is yet.
fn load(path: &Path) -> AppResult<AppPreferences> {
    let Some(text) = text(path)? else {
        return Ok(AppPreferences::default());
    };
    let Some(Saved {
        preferences,
        unknown,
    }) = saved_preferences::read(&text)
    else {
        log::error!("preferences: the file is damaged");
        return Err(AppError::refused("error.preferences.damaged"));
    };
    if !unknown.is_empty() {
        log::warn!("preferences: not understood: {}", unknown.join(", "));
    }
    Ok(preferences)
}

/// For Rust itself, before there is any window. None on any failure.
pub fn read<R: Runtime>(app: &AppHandle<R>) -> Option<AppPreferences> {
    load(&path(app).ok()?).ok()
}

/// A copy of a damaged file: `preferences_old_2027-01-05.json`, or with a
/// number when that day has one.
fn copy_aside(path: &Path) -> AppResult<()> {
    let day = day::today();
    let names = (1..).map(|n| match n {
        1 => format!("preferences_old_{day}.json"),
        n => format!("preferences_old_{day}_{n}.json"),
    });
    let free = names.map(|name| path.with_file_name(name));
    if let Some(aside) = free.into_iter().find(|aside| !aside.exists()) {
        std::fs::copy(path, &aside).map_err(failed)?;
        log::warn!("preferences: the damaged file is kept as {aside:?}");
    }
    Ok(())
}

/// Uses atomic write (temp file + rename) to prevent corruption.
fn save(path: &Path, preferences: &AppPreferences) -> AppResult<()> {
    let kept = match text(path)? {
        Some(old) => {
            let kept = saved_preferences::write_over(&old, preferences);
            if kept.is_none() {
                copy_aside(path)?;
            }
            kept
        }
        None => None,
    };
    let json = match kept {
        Some(kept) => serde_json::to_string_pretty(&kept),
        None => serde_json::to_string_pretty(preferences),
    }
    .map_err(failed)?;

    // Write to a temporary file first, then rename (atomic operation)
    let beside = path.with_extension("tmp");
    std::fs::write(&beside, json).map_err(failed)?;
    if let Err(e) = std::fs::rename(&beside, path) {
        if let Err(e) = std::fs::remove_file(&beside) {
            log::warn!("Failed to remove temp file after rename failure: {e}");
        }
        return Err(failed(e));
    }
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub async fn load_preferences(app: AppHandle) -> AppResult<AppPreferences> {
    load(&path(&app)?)
}

/// Saves user preferences to disk.
#[tauri::command]
#[specta::specta]
pub async fn save_preferences(app: AppHandle, preferences: AppPreferences) -> AppResult<()> {
    validate_theme(&preferences.theme).map_err(AppError::fault)?;
    log::debug!("Saving preferences to disk: {preferences:?}");
    save(&path(&app)?, &preferences)?;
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_damaged_file_is_told_and_kept_when_a_setting_changes() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("preferences.json");
        assert_eq!(load(&path).unwrap().theme, "system"); // none yet

        for broken in ["{\"theme\": \"da", "\0\0\0"] {
            std::fs::write(&path, broken).unwrap();
            let AppError::Refused { said } = load(&path).unwrap_err() else {
                panic!("not said");
            };
            assert_eq!(said.key, "error.preferences.damaged");
            // Reading writes nothing.
            assert_eq!(std::fs::read_to_string(&path).unwrap(), broken);
            save(&path, &AppPreferences::default()).unwrap();
            assert_eq!(load(&path).unwrap().theme, "system");
        }
        save(&path, &AppPreferences::default()).unwrap();
        let mut kept: Vec<String> = std::fs::read_dir(dir.path())
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .filter(|kept| *kept != path)
            .map(|kept| std::fs::read_to_string(kept).unwrap())
            .collect();
        kept.sort();
        assert_eq!(kept, ["\0\0\0", "{\"theme\": \"da"]);
    }

    #[test]
    fn a_file_that_cannot_be_read_now_is_not_written_over() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("preferences.json");
        std::fs::create_dir(&path).unwrap(); // stands in for one that is locked
        assert!(load(&path).is_err());
        assert!(save(&path, &AppPreferences::default()).is_err());
        assert!(path.is_dir());
    }
}
