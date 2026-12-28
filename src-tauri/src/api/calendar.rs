//! Calendar commands: scheduled tasks, day notes and per-day available time.

use tauri::State;

use crate::config::AppState;
use crate::domain::day::today;
use crate::entity::task::Task;
use crate::errors::AppResult;
use crate::service::days::{self, DayNote};
use crate::service::month::{self, DayMarks};
use crate::service::tasks::schedule;

#[tauri::command]
#[specta::specta]
pub fn list_calendar_tasks(
    state: State<'_, AppState>,
    from: String,
    to: String,
) -> AppResult<Vec<Task>> {
    schedule::in_range(&state.db(), &from, &to)
}

#[tauri::command]
#[specta::specta]
pub fn list_unscheduled_tasks(state: State<'_, AppState>) -> AppResult<Vec<Task>> {
    schedule::unscheduled(&state.db(), &today())
}

#[tauri::command]
#[specta::specta]
pub fn schedule_task(state: State<'_, AppState>, id: i64, date: Option<String>) -> AppResult<Task> {
    state.changing("Plan task", &[id], |db| schedule::schedule(db, id, date))
}

/// Puts a task at a time of a day in the week view, or among the day's tasks
/// without a time.
#[tauri::command]
#[specta::specta]
pub fn place_task(
    state: State<'_, AppState>,
    id: i64,
    date: String,
    start: Option<String>,
) -> AppResult<Task> {
    state.changing("Schedule task", &[id], |db| {
        schedule::place(db, id, &date, start.as_deref())
    })
}

/// Plans several tasks for one day. Returns the change's id, for Undo.
#[tauri::command]
#[specta::specta]
pub fn schedule_tasks(
    state: State<'_, AppState>,
    ids: Vec<i64>,
    date: String,
) -> AppResult<Option<i64>> {
    state.changing_with_undo("Plan tasks", &ids, |db| {
        schedule::schedule_all(db, &ids, &date)
    })
}

#[tauri::command]
#[specta::specta]
pub fn list_day_notes(
    state: State<'_, AppState>,
    from: String,
    to: String,
) -> AppResult<Vec<DayNote>> {
    days::notes(&state.db(), &from, &to)
}

#[tauri::command]
#[specta::specta]
pub fn set_day_note(state: State<'_, AppState>, date: String, text: String) -> AppResult<()> {
    days::set_note(&state.db(), &date, &text)
}

/// Each day's marks for the Todo Duo card's Month tab, `from` to `to` inclusive.
#[tauri::command]
#[specta::specta]
pub fn month_marks(
    state: State<'_, AppState>,
    from: String,
    to: String,
) -> AppResult<Vec<DayMarks>> {
    month::marks(&state.db(), &from, &to, &today())
}
