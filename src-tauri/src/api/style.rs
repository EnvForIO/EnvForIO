//! Commands of the user's own CSS.

use std::time::Instant;

use chrono::Local;
use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_opener::OpenerExt;

use crate::desktop::style::{restart_without, tell};
use crate::entity::style::{Hidden, OwnCss};
use crate::errors::{AppError, AppResult};
use crate::service::style::OwnStyle;

/// What the window is to put on top of the app's look. The main window has to
/// answer with `own_css_works` or `own_css_fails`.
#[tauri::command]
#[specta::specta]
pub fn get_own_css(window: WebviewWindow, style: State<'_, OwnStyle>) -> OwnCss {
    if window.label() == "main" {
        style.begin_trial(Instant::now());
    }
    style.state()
}

/// On, which also tries a sheet again that was turned off; or off.
#[tauri::command]
#[specta::specta]
pub fn turn_own_css(app: AppHandle, style: State<'_, OwnStyle>, is_on: bool) -> AppResult<()> {
    style.turn(is_on, Local::now().timestamp_millis())?;
    tell(&app);
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn own_css_works(style: State<'_, OwnStyle>, stamp: String) {
    style.works(&stamp);
}

#[tauri::command]
#[specta::specta]
pub fn own_css_fails(app: AppHandle, style: State<'_, OwnStyle>, stamp: String, hidden: Hidden) {
    if style.fails(&stamp, hidden) {
        tell(&app);
    }
}

/// The folder with `style.css`, which is made with an example if need be.
#[tauri::command]
#[specta::specta]
pub fn open_css_folder(app: AppHandle, style: State<'_, OwnStyle>) -> AppResult<()> {
    let folder = style.make_file()?;
    app.opener()
        .open_path(folder.to_string_lossy(), None::<&str>)
        .map_err(|e| AppError::refused("error.css.folder").with("why", &e))
}

/// The way back when the page is of no use any more (the tray's menu).
#[tauri::command]
#[specta::specta]
pub fn start_without_own_css(app: AppHandle) {
    restart_without(&app);
}
