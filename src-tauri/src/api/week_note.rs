//! Commands for the week's note; what it says is in `service::week_note`.
//! The database is let go of before the notes folder is touched, which can be
//! on a slow drive.

use chrono::NaiveDate;
use serde::Serialize;
use specta::Type;
use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager};

use crate::config::AppState;
use crate::domain::day::{day_range, month_day, today};
use crate::domain::notes::week::Week;
use crate::domain::notes::week_draft::{addition, count, note, unwritten};
use crate::errors::{AppError, AppResult};
use crate::service::notes::Notes;
use crate::service::week_note::{known, remember, sections};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WeekNote {
    /// None: there is nothing to say of the week, so no note was made.
    pub path: Option<String>,
    pub week: String, // its Monday, 'YYYY-MM-DD'
    /// How much there is that the note does not have; 0 when it was just made.
    pub news: u32,
}

fn day(text: &str) -> AppResult<NaiveDate> {
    let day = text.parse();
    day.map_err(|e| AppError::invalid(format!("no date {text}: {e}")))
}

async fn waiting<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&AppState, &Notes) -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    let done = spawn_blocking(move || work(&app.state::<AppState>(), &app.state::<Notes>())).await;
    done.expect("a week's note does not panic")
}

/// The note of the week `offset` weeks after this one, written if there is
/// none. One that is there is never changed by this.
#[tauri::command]
#[specta::specta]
pub async fn open_week_note(app: AppHandle, offset: i32) -> AppResult<WeekNote> {
    waiting(app, move |state, notes| {
        let today = day(&today())?;
        let week = Week::of(today).moved(offset);
        let all = sections(&state.db(), week, today)?;
        let mut found = WeekNote {
            path: None,
            week: week.first.to_string(),
            news: 0,
        };
        if count(&all) == 0 {
            // Nothing to write, but there may be a note.
            found.path = notes.tree().notes.into_iter().find(|n| *n == week.path());
            return Ok(found);
        }
        let (path, old) = notes.start_with(
            &week.path(),
            &note(&day_range(week.first, week.last, today), &all),
        )?;
        let db = state.db();
        match old {
            None => remember(&db, week, &all, true)?,
            Some(old) => {
                let new = count(&unwritten(&all, &known(&db, week)?, &old));
                found.news = u32::try_from(new).unwrap_or(u32::MAX);
            }
        }
        found.path = Some(path);
        Ok(found)
    })
    .await
}

/// Adds below the note of the week of `week` what is new since. Returns its
/// path.
#[tauri::command]
#[specta::specta]
pub async fn add_to_week_note(app: AppHandle, week: String) -> AppResult<String> {
    waiting(app, move |state, notes| {
        let today = day(&today())?;
        let week = Week::of(day(&week)?);
        let (all, written) = {
            let db = state.db();
            (sections(&db, week, today)?, known(&db, week)?)
        };
        let (path, old) = notes.start_with(
            &week.path(),
            &note(&day_range(week.first, week.last, today), &all),
        )?;
        if let Some(old) = old {
            let new = unwritten(&all, &written, &old);
            if !new.is_empty() {
                let date = month_day(today, today);
                notes.append(&path, &addition(&date, &new))?;
            }
        }
        remember(&state.db(), week, &all, false)?;
        Ok(path)
    })
    .await
}
