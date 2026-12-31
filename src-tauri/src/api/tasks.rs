//! Task commands the frontend can call. Each one takes the lock, works out
//! "today", and hands over to `service::tasks`; no logic lives here.

use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager, State};

use crate::config::AppState;
use crate::domain::day::today;
use crate::entity::task::Task;
use crate::errors::AppResult;
use crate::service::note_todos;
use crate::service::notes::Notes;
use crate::service::tasks::add::{self, NewTask};
use crate::service::tasks::items::{self, ItemStatus};
use crate::service::tasks::many::{self, TaskChange};
use crate::service::tasks::mutation::{self, TaskStage, TaskUpdate};
use crate::service::tasks::query::{self, DayCompletion, TaskView};
use crate::service::undo::Undone;

use super::note_todos::this_day;
use super::submissions::forget_unused;

/// Today as EnvForIO counts it (from the day start, midnight by default), 'YYYY-MM-DD'.
/// The UI uses it to show "My Day" and overdue dates without its own day logic.
#[tauri::command]
#[specta::specta]
pub fn get_today() -> String {
    today()
}

#[tauri::command]
#[specta::specta]
pub fn list_tasks(state: State<'_, AppState>, view: TaskView) -> AppResult<Vec<Task>> {
    query::list(&state.db(), view, &today())
}

/// A new task from an add field, in a list or a project, with the day and
/// the estimate read off its title.
#[tauri::command]
#[specta::specta]
pub fn add_task(state: State<'_, AppState>, task: NewTask) -> AppResult<Task> {
    state.creating("Add task", |db| add::add(db, &task, &today()))
}

#[tauri::command]
#[specta::specta]
pub fn update_task(state: State<'_, AppState>, id: i64, update: TaskUpdate) -> AppResult<Task> {
    state.changing("Edit task", &[id], |db| mutation::update(db, id, &update))
}

/// Puts a list's tasks in the order the user dragged them into.
#[tauri::command]
#[specta::specta]
pub fn reorder_tasks(state: State<'_, AppState>, ids: Vec<i64>) -> AppResult<()> {
    state.changing("Reorder tasks", &ids, |db| mutation::reorder(db, &ids))
}

/// Moves a task to To do, Doing or Done on a project's board.
#[tauri::command]
#[specta::specta]
pub fn set_task_stage(state: State<'_, AppState>, id: i64, stage: TaskStage) -> AppResult<Task> {
    state.changing("Move task", &[id], |db| mutation::set_stage(db, id, stage))
}

/// Moves a task to a project, or out of any with None.
#[tauri::command]
#[specta::specta]
pub fn set_task_project(
    state: State<'_, AppState>,
    id: i64,
    project_id: Option<i64>,
) -> AppResult<Task> {
    state.changing("Move task", &[id], |db| {
        mutation::set_project(db, id, project_id)
    })
}

/// Returns the change's id, for the Undo button of its toast.
#[tauri::command]
#[specta::specta]
pub fn set_task_done(state: State<'_, AppState>, id: i64, done: bool) -> AppResult<Option<i64>> {
    let label = if done { "Finish task" } else { "Reopen task" };
    state.changing_with_undo(label, &[id], |db| mutation::set_done(db, id, done))
}

#[tauri::command]
#[specta::specta]
pub fn delete_task(state: State<'_, AppState>, id: i64) -> AppResult<i64> {
    state.removing("Delete task", "tasks", id, |db| mutation::delete(db, id))
}

/// One change to several tasks, or to none when one fails. Returns the
/// change's id, for Undo; None when nothing changed.
#[tauri::command]
#[specta::specta]
pub fn change_tasks(
    state: State<'_, AppState>,
    ids: Vec<i64>,
    change: TaskChange,
) -> AppResult<Option<i64>> {
    state.changing_with_undo(&change.label(ids.len()), &ids, |db| {
        many::change(db, &ids, &change)
    })
}

/// Deletes several tasks; one undo brings all of them back.
#[tauri::command]
#[specta::specta]
pub fn delete_tasks(state: State<'_, AppState>, ids: Vec<i64>) -> AppResult<i64> {
    state.removing_tasks(&many::named("Delete", ids.len()), &ids, |db| {
        many::delete(db, &ids)
    })
}

/// A task's subtasks, open first. Ticking, editing and deleting one use the
/// ordinary task commands.
#[tauri::command]
#[specta::specta]
pub fn list_subtasks(state: State<'_, AppState>, parent_id: i64) -> AppResult<Vec<Task>> {
    query::subtasks(&state.db(), parent_id)
}

/// A new subtask at the bottom of a task's subtasks, with an optional
/// estimate typed like "45m".
#[tauri::command]
#[specta::specta]
pub fn add_subtask(
    state: State<'_, AppState>,
    parent_id: i64,
    title: String,
    estimate: Option<String>,
) -> AppResult<Task> {
    state.creating("Add subtask", |db| {
        mutation::add_subtask(db, parent_id, &title, &estimate)
    })
}

// ---------------------------------------------------------------------------
// Days (Todo Duo and the calendar)

#[tauri::command]
#[specta::specta]
pub fn list_day_tasks(state: State<'_, AppState>, date: String) -> AppResult<Vec<Task>> {
    query::list_day(&state.db(), &date, &today())
}

/// A new task planned for `date` (the Todo Duo card, the calendar's day dialog).
#[tauri::command]
#[specta::specta]
pub fn create_day_task(state: State<'_, AppState>, title: String, date: String) -> AppResult<Task> {
    state.creating("Add task", |db| mutation::create_on_day(db, &title, &date))
}

#[tauri::command]
#[specta::specta]
pub fn get_day_completion(
    state: State<'_, AppState>,
    from: String,
    to: String,
) -> AppResult<Vec<DayCompletion>> {
    query::day_completion(&state.db(), &from, &to)
}

/// One task by id, for the details pane (wherever it was opened from).
#[tauri::command]
#[specta::specta]
pub fn get_task(state: State<'_, AppState>, id: i64) -> AppResult<Task> {
    query::get(&state.db(), id)
}

/// The item list: tasks filtered by status and project
/// (`project` None = any, 0 = outside projects).
#[tauri::command]
#[specta::specta]
pub fn list_items(
    state: State<'_, AppState>,
    status: ItemStatus,
    project: Option<i64>,
) -> AppResult<Vec<Task>> {
    items::list(&state.db(), status, project)
}

/// Undo one change (deleting something returns its id, and so does undoing,
/// for Redo), or the most recent (None). Returns what was undone, or None if
/// there is nothing to undo.
#[tauri::command]
#[specta::specta]
pub async fn undo(app: AppHandle, change: Option<i64>) -> AppResult<Option<Undone>> {
    // It can wait for the notes drive.
    let done = spawn_blocking(move || {
        let notes = app.try_state::<Notes>();
        undo_now(&app.state::<AppState>(), notes.as_deref(), change)
    });
    done.await.expect("undo does not panic")
}

pub(super) fn undo_now(
    state: &AppState,
    notes: Option<&Notes>,
    change: Option<i64>,
) -> AppResult<Option<Undone>> {
    let undone = note_todos::undo::undo(state, notes, change, this_day()?)?;
    forget_unused(state, &state.db());
    Ok(undone)
}

/// The id of the most recent change, if any.
#[tauri::command]
#[specta::specta]
pub fn peek_undo(state: State<'_, AppState>) -> Option<i64> {
    state.undo_stack().latest()
}
