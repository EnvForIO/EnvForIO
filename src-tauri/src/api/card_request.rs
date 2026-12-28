//! Commands for "Tell me when GPUs are free". That a request is over
//! arrives as `card-request-over` from `desktop::monitor`; the main window
//! words the notification and has it shown here.

use chrono::Local;
use tauri::{AppHandle, State};

use crate::config::AppState;
use crate::desktop::notices;
use crate::entity::card_request::{CardRequest, CardWish, FoundCards};
use crate::errors::{AppError, AppResult};
use crate::service::machines::card_request;

fn now() -> i64 {
    Local::now().timestamp_millis()
}

/// The request, or how it ended within the last day.
#[tauri::command]
#[specta::specta]
pub fn get_card_request(state: State<'_, AppState>) -> AppResult<Option<CardRequest>> {
    card_request::get(&state.db(), now())
}

/// Waits for these cards, in the place of any request before. `already`:
/// those the window shows as free; then there is nothing to wait for.
#[tauri::command]
#[specta::specta]
pub fn ask_for_cards(
    state: State<'_, AppState>,
    wish: CardWish,
    already: Option<FoundCards>,
) -> AppResult<CardRequest> {
    card_request::ask(&state.db(), wish, already, now())
}

/// Cancels the request, or puts away how it ended.
#[tauri::command]
#[specta::specta]
pub fn end_card_request(state: State<'_, AppState>) -> AppResult<()> {
    card_request::end(&state.db())
}

/// Says in the system's own way that the cards are free.
#[tauri::command]
#[specta::specta]
pub fn notify_cards_free(app: AppHandle, title: String, body: String) -> AppResult<()> {
    notices::show(&app, notices::Subject::Cards, title, body)
        .map_err(|e| AppError::invalid(format!("could not show a notification: {e}")))
}
