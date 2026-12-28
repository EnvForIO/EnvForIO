//! External calendar commands; storage is in `service::calendars`, parsing
//! in `domain::ics`. Downloads never hold the database lock across the
//! network call, and files are read outside it. `refresh` is also run on
//! start and hourly by `desktop::refresh`.

use chrono::Utc;
use tauri::State;

use crate::config::AppState;
use crate::domain::day::{day_of_ms, now_timestamp, starts};
use crate::domain::ics;
use crate::entity::calendar::{
    Calendar, CalendarEvent, CalendarImport, EventDetails, EventTask, IcsPreview, IcsSource,
};
use crate::errors::{AppError, AppResult};
use crate::service::calendars::{self, fetch, files, store, to_tasks, KEEP_AHEAD_MS, KEEP_BACK_MS};
use crate::service::tasks::many::named;

/// Repeating events of imported files go on; see `files::go_on`.
pub fn go_on(state: &AppState) -> AppResult<bool> {
    let now = Utc::now().timestamp_millis();
    files::go_on(&mut state.db(), day_of_ms(now), now)
}

/// Downloads and stores the given calendars (all when `only` is None).
/// A calendar that fails keeps its old events and records why.
pub async fn refresh(state: &AppState, only: Option<i64>) -> AppResult<Vec<Calendar>> {
    let targets: Vec<(i64, String)> = calendars::list(&state.db())?
        .into_iter()
        .filter(|c| only.is_none_or(|id| id == c.id) && c.file_name.is_none())
        .map(|c| (c.id, c.url))
        .collect();
    for (id, url) in targets {
        let now = Utc::now().timestamp_millis();
        match fetch::download(&url).await {
            Ok(ics) => {
                let feed = ics::read(&ics, now - KEEP_BACK_MS, now + KEEP_AHEAD_MS);
                if feed.is_calendar {
                    store::store(&mut state.db(), id, &feed, &now_timestamp())?;
                } else {
                    // A sign-in page, say: the old events stay.
                    calendars::set_error(
                        &state.db(),
                        id,
                        "The link does not lead to a calendar. Copy its ICS link again.",
                    )?;
                }
            }
            Err(e) => calendars::set_error(&state.db(), id, &e.to_string())?,
        }
    }
    calendars::list(&state.db())
}

#[tauri::command]
#[specta::specta]
pub fn list_calendars(state: State<'_, AppState>) -> AppResult<Vec<Calendar>> {
    calendars::list(&state.db())
}

/// Subscribes and downloads it at once (a failed first download is kept
/// as the calendar's error, not refused, so the link can be fixed later).
#[tauri::command]
#[specta::specta]
pub async fn add_calendar(
    state: State<'_, AppState>,
    name: String,
    url: String,
    color: String,
) -> AppResult<Vec<Calendar>> {
    let calendar = calendars::add(&state.db(), &name, &url, &color)?;
    refresh(&state, Some(calendar.id)).await
}

#[tauri::command]
#[specta::specta]
pub fn update_calendar(
    state: State<'_, AppState>,
    id: i64,
    name: String,
    color: String,
    visible: bool,
    busy: bool,
) -> AppResult<Calendar> {
    calendars::update(&state.db(), id, &name, &color, visible, busy)
}

/// Returns the change's id, for Undo: the file of an imported one may be gone.
#[tauri::command]
#[specta::specta]
pub fn remove_calendar(state: State<'_, AppState>, id: i64) -> AppResult<i64> {
    state.removing("Remove calendar", "calendars", id, |db| {
        calendars::remove(db, id)
    })
}

#[tauri::command]
#[specta::specta]
pub async fn refresh_calendars(state: State<'_, AppState>) -> AppResult<Vec<Calendar>> {
    refresh(&state, None).await
}

/// Events of visible calendars overlapping `from_ms`..`to_ms` (Unix ms).
#[tauri::command]
#[specta::specta]
pub fn list_calendar_events(
    state: State<'_, AppState>,
    from_ms: i64,
    to_ms: i64,
) -> AppResult<Vec<CalendarEvent>> {
    store::events(&state.db(), from_ms, to_ms)
}

/// The rest of an event, for its card.
#[tauri::command]
#[specta::specta]
pub fn get_event_details(state: State<'_, AppState>, id: i64) -> AppResult<EventDetails> {
    store::details(&state.db(), id)
}

// ---------------------------------------------------------------------------
// Files

/// A large file takes a while: not on the thread of the window.
async fn apart<T: Send + 'static>(
    work: impl FnOnce() -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| AppError::invalid("The file could not be read. Try it again."))?
}

/// What is in an .ics file. Nothing of it is kept yet.
#[tauri::command]
#[specta::specta]
pub async fn preview_ics(state: State<'_, AppState>, source: IcsSource) -> AppResult<IcsPreview> {
    let now = Utc::now().timestamp_millis();
    let today = starts(day_of_ms(now)).timestamp_millis();
    let mut preview = apart(move || files::preview(source, now, today)).await?;
    files::compare(&state.db(), &mut preview)?;
    Ok(preview)
}

/// Keeps a file's events as a calendar.
#[tauri::command]
#[specta::specta]
pub async fn import_calendar(
    state: State<'_, AppState>,
    calendar: CalendarImport,
) -> AppResult<Calendar> {
    files::import(&mut state.db(), &calendar, Utc::now().timestamp_millis())
}

/// Adds events as tasks, or updates the tasks they are already. Returns the
/// change's id, for Undo; None when nothing changed.
#[tauri::command]
#[specta::specta]
pub fn put_event_tasks(
    state: State<'_, AppState>,
    tasks: Vec<EventTask>,
) -> AppResult<Option<i64>> {
    let ids = to_tasks::known(&state.db(), &tasks)?;
    state.changing_with_undo(&named("Add", tasks.len()), &ids, |db| {
        to_tasks::put(db, &tasks)
    })
}
