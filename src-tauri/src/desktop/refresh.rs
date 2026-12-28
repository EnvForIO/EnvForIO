//! Background work: the daily database backup, and downloads: subscribed calendars
//! on start and every hour, RSS feeds on start and every three hours. Each
//! runs on a thread of its own and tells the windows with an event when it
//! had anything to refresh.

use std::thread;
use std::time::Duration;

use chrono::Local;
use tauri::{AppHandle, Emitter, Manager};

use crate::api::{calendars, feeds};
use crate::config::AppState;
use crate::db::backup;
use crate::errors::{AppError, AppResult};

pub const CALENDARS_CHANGED: &str = "calendars-changed";
pub const FEEDS_CHANGED: &str = "feeds-changed";
pub const BACKUPS_CHANGED: &str = "backups-changed";

pub fn start(app: &AppHandle) {
    // Looks every hour: EnvForIO can stay in the tray for days.
    every(
        app,
        Duration::from_secs(3600),
        BACKUPS_CHANGED,
        "backup",
        daily_backup,
    );
    every(
        app,
        Duration::from_secs(3600),
        CALENDARS_CHANGED,
        "calendar refresh",
        |state| {
            calendars::go_on(state)?;
            tauri::async_runtime::block_on(calendars::refresh(state, None)).map(|l| !l.is_empty())
        },
    );
    every(
        app,
        Duration::from_secs(3 * 3600),
        FEEDS_CHANGED,
        "feed refresh",
        |state| tauri::async_runtime::block_on(feeds::refresh(state)).map(|l| !l.is_empty()),
    );
}

/// Keeps why it failed for Preferences: a backup that is quietly not made is
/// noticed only once it is needed.
fn daily_backup(state: &AppState) -> AppResult<bool> {
    let result = backup::daily(&state.database, Local::now());
    let failure = result.as_ref().err().map(|e| match e {
        AppError::Invalid { message } => message.clone(),
        other => other.to_string(),
    });
    if let Some(why) = &failure {
        log::warn!("backup failed: {why}");
    }
    let failed = failure.is_some();
    *state.backup_failure.lock().unwrap() = failure;
    Ok(failed || result.unwrap_or(false)) // either way there is news to show
}

/// Runs `work` now and then every `interval`; emits `event` when it says
/// something was refreshed, logs when it fails.
fn every<F>(app: &AppHandle, interval: Duration, event: &'static str, what: &'static str, work: F)
where
    F: Fn(&AppState) -> AppResult<bool> + Send + 'static,
{
    let app = app.clone();
    thread::spawn(move || loop {
        match work(&app.state::<AppState>()) {
            Ok(true) => {
                let _ = app.emit(event, ());
            }
            Ok(false) => {}
            Err(e) => log::warn!("{what} failed: {e}"),
        }
        thread::sleep(interval);
    });
}
