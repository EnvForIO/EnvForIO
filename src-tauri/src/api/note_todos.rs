//! Commands for the to-dos of the notes in My Day. They write files, so they
//! run on threads made for waiting.

use chrono::NaiveDate;
use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager};

use crate::config::AppState;
use crate::domain::day::today;
use crate::entity::note_todo::{NoteTodos, TodoChange, TodoMark, TodoOutcome, TodoPlace};
use crate::errors::{AppError, AppResult};
use crate::service::note_todos::{mutation, query};
use crate::service::notes::Notes;

pub(super) fn this_day() -> AppResult<NaiveDate> {
    let day = today().parse();
    day.map_err(|e| AppError::fault(format!("no date for today: {e}")))
}

async fn waiting<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&AppState, &Notes) -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    let done = spawn_blocking(move || work(&app.state::<AppState>(), &app.state::<Notes>())).await;
    done.expect("a to-do command does not panic")
}

/// Those with a day that has come.
#[tauri::command]
#[specta::specta]
pub async fn list_note_todos(app: AppHandle) -> AppResult<NoteTodos> {
    waiting(app, |_, notes| Ok(query::list(notes, this_day()?))).await
}

/// Changes the line in its note, wherever it is by now, if it still says the
/// same.
#[tauri::command]
#[specta::specta]
pub async fn change_note_todo(
    app: AppHandle,
    place: TodoPlace,
    change: TodoChange,
) -> AppResult<TodoOutcome> {
    waiting(app, move |state, notes| {
        mutation::change(state, notes, &place, &change, this_day()?)
    })
    .await
}

/// Where the line is by now, to open its note there.
#[tauri::command]
#[specta::specta]
pub async fn find_note_todo(app: AppHandle, place: TodoPlace) -> AppResult<TodoMark> {
    waiting(app, move |_, notes| {
        let (path, mark) = notes.mark_of_todo(&mutation::place(&place))?;
        Ok(TodoMark { path, mark })
    })
    .await
}
