//! Commands for the versions of a note; the work is in `service::note_history`.
//! They read files, so they run on threads made for waiting.

use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager};

use crate::entity::note_history::{
    CompareWith, DeletedNote, HistorySize, HistoryTrouble, NoteVersions, VersionText,
};
use crate::errors::AppResult;
use crate::service::note_history::NoteHistory;
use crate::service::notes::Notes;

async fn waiting<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&NoteHistory, &Notes) -> T + Send + 'static,
) -> T {
    let done =
        spawn_blocking(move || work(&app.state::<NoteHistory>(), &app.state::<Notes>())).await;
    done.expect("a note history command does not panic")
}

/// The versions of the note at `path`, which has `text` in the editor.
#[tauri::command]
#[specta::specta]
pub async fn list_note_versions(
    app: AppHandle,
    path: String,
    text: String,
) -> AppResult<NoteVersions> {
    waiting(app, move |history, _| history.list(&path, &text)).await
}

/// One version, and what it changed or what restoring it would change in
/// `now`, the text in the editor.
#[tauri::command]
#[specta::specta]
pub async fn get_note_version(
    app: AppHandle,
    id: i64,
    compare: CompareWith,
    now: String,
) -> AppResult<VersionText> {
    waiting(app, move |history, _| history.version(id, compare, &now)).await
}

/// Makes a version of the text a note has now, before another one is
/// restored. Returns the note's number in the history.
#[tauri::command]
#[specta::specta]
pub async fn keep_note_version(
    app: AppHandle,
    path: String,
    text: String,
) -> AppResult<Option<i64>> {
    waiting(app, move |history, _| history.keep(&path, &text)).await
}

/// Where the note with this number is now.
#[tauri::command]
#[specta::specta]
pub async fn find_versioned_note(app: AppHandle, note: i64) -> AppResult<String> {
    waiting(app, move |history, _| history.path_of(note)).await
}

/// Puts `text` in a note that is not in the editor, in place of `over`.
#[tauri::command]
#[specta::specta]
pub async fn put_note_text(
    app: AppHandle,
    note: i64,
    text: String,
    over: String,
) -> AppResult<String> {
    waiting(app, move |history, notes| {
        history.put_text(notes, note, &text, &over)
    })
    .await
}

/// Deleted notes whose versions are still there.
#[tauri::command]
#[specta::specta]
pub async fn list_deleted_notes(app: AppHandle) -> AppResult<Vec<DeletedNote>> {
    waiting(app, |history, _| history.deleted()).await
}

/// Returns the path of the note, which is there again.
#[tauri::command]
#[specta::specta]
pub async fn bring_back_note(app: AppHandle, id: i64) -> AppResult<String> {
    waiting(app, move |history, notes| history.bring_back(notes, id)).await
}

#[tauri::command]
#[specta::specta]
pub async fn get_note_history_size(app: AppHandle) -> AppResult<HistorySize> {
    waiting(app, |history, _| history.size()).await
}

/// Turns the making of versions on or off.
#[tauri::command]
#[specta::specta]
pub async fn turn_note_history(app: AppHandle, on: bool) -> AppResult<()> {
    waiting(app, move |history, _| history.turn(on)).await
}

/// Deletes every version of every note. The notes stay as they are.
#[tauri::command]
#[specta::specta]
pub async fn delete_note_history(app: AppHandle) -> AppResult<()> {
    waiting(app, |history, _| history.delete_all()).await
}

/// Why versions are not kept, the first time this is asked.
#[tauri::command]
#[specta::specta]
pub async fn take_note_history_trouble(app: AppHandle) -> Option<HistoryTrouble> {
    waiting(app, |history, _| history.take_trouble()).await
}
