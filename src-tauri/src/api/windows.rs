//! Window commands: switching between the main window and mini mode, mini
//! mode's cards in windows of their own, and what the tray menu window asks for.

use tauri::{AppHandle, Emitter, WebviewWindow};

use crate::desktop::cards::{self, CardState, DeskCard};
use crate::desktop::duo;
use crate::desktop::notices::OPEN_SUBMISSION;
use crate::entity::monitor::MonitorTarget;
use crate::errors::{AppError, AppResult};

/// Keep the Todo Duo sticky on top of other windows, or not.
#[tauri::command]
#[specta::specta]
pub fn set_mini_pinned(app: AppHandle, pinned: bool) {
    duo::set_pinned(&app, pinned);
}

/// Shrink the main window into the Todo Duo sticky (the title bar's float button).
#[tauri::command]
#[specta::specta]
pub fn enter_mini_mode(app: AppHandle) {
    duo::enter_mini_mode(&app);
}

/// Bring the main window back from the sticky.
#[tauri::command]
#[specta::specta]
pub fn leave_mini_mode(app: AppHandle) {
    duo::leave_mini_mode(&app);
}

/// Close the sticky to the tray (the capsule's close button).
#[tauri::command]
#[specta::specta]
pub fn close_mini_mode(app: AppHandle) {
    duo::hide_both(&app);
}

/// Open the main window's calendar at a day (double-click in the Duo card's month).
#[tauri::command]
#[specta::specta]
pub fn open_calendar_day(app: AppHandle, date: String) {
    duo::open_calendar_day(&app, &date);
}

/// Leave mini mode for a submission's page (a paper on the Duo card), or with
/// None for all of them.
#[tauri::command]
#[specta::specta]
pub fn open_submission(app: AppHandle, id: Option<i64>) {
    duo::leave_mini_mode(&app);
    let _ = app.emit_to("main", OPEN_SUBMISSION, id);
}

/// Leave mini mode for the Monitor page, at one machine or at its start (the
/// GPU card).
#[tauri::command]
#[specta::specta]
pub fn open_monitor(app: AppHandle, target: Option<MonitorTarget>) {
    duo::leave_mini_mode(&app);
    let _ = app.emit_to("main", "open-monitor", target);
}

/// The four cards: which have a window of their own, and which stay on top.
#[tauri::command]
#[specta::specta]
pub fn list_cards(app: AppHandle) -> Vec<CardState> {
    cards::list(&app)
}

fn no_window(e: tauri::Error) -> AppError {
    log::error!("a card's window: {e}");
    AppError::invalid("Windows did not open or close the card. Restart EnvForIO, then try again.")
}

/// Take a card out of mini mode into its own window, showing `day`
/// ("YYYY-MM-DD") if one is picked. Async: on Windows a window made on the
/// main thread by a command waits for itself.
#[tauri::command]
#[specta::specta]
pub async fn take_out_card(app: AppHandle, card: DeskCard, day: Option<String>) -> AppResult<()> {
    let day = day.and_then(|day| day.parse().ok());
    cards::take_out(&app, card, day).map_err(no_window)
}

/// Close a card's window; the card is a tab of mini mode again.
#[tauri::command]
#[specta::specta]
pub fn put_card_back(app: AppHandle, card: DeskCard) -> AppResult<()> {
    cards::put_back(&app, card).map_err(no_window)
}

/// Keep a card's window on top of the others, or not.
#[tauri::command]
#[specta::specta]
pub fn set_card_pinned(app: AppHandle, card: DeskCard, is_pinned: bool) -> AppResult<()> {
    cards::set_pinned(&app, card, is_pinned).map_err(no_window)
}

/// Bring the cards out from under other windows (the tray menu).
#[tauri::command]
#[specta::specta]
pub fn show_cards(app: AppHandle) {
    cards::show(&app);
}

/// Bring the main window back on My Day (the tray menu's today row).
#[tauri::command]
#[specta::specta]
pub fn open_my_day(app: AppHandle) {
    duo::leave_mini_mode(&app);
    let _ = app.emit_to("main", "open-my-day", ());
}

/// The tray menu page's height in logical px; the window fits it and stays
/// anchored at the cursor. Does nothing on Linux, which keeps a native menu.
#[tauri::command]
#[specta::specta]
pub fn fit_tray_menu(window: WebviewWindow, height: f64) {
    #[cfg(not(target_os = "linux"))]
    crate::desktop::tray_menu::fit(&window, height);
    #[cfg(target_os = "linux")]
    let _ = (window, height);
}

/// Quit EnvForIO (the tray menu's last row); closing the window only hides it.
#[tauri::command]
#[specta::specta]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}
