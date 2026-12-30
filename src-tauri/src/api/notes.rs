//! Notes commands; the work is in `service::notes`. All but `edit_note` can
//! wait for the notes drive, so they run on threads made for waiting: when a
//! drive hangs, neither the window nor other commands may hang with it.

use chrono::NaiveDate;
use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

use crate::config::AppState;
use crate::domain::day::today;
use crate::entity::note::{
    FolderCount, LastNote, LinkSuggestion, LinkTarget, LinkingNote, MovedNote, NoteHits, NotePeek,
    NoteStatus, NoteTree, NotesGraph, NotesNotice, NotesState, OpenNote,
};
use crate::errors::{AppError, AppResult};
use crate::service::day_start;
use crate::service::days;
use crate::service::notes::{graph, refs, Notes};

async fn waiting<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&Notes) -> T + Send + 'static,
) -> T {
    let done = spawn_blocking(move || work(&app.state::<Notes>())).await;
    done.expect("a notes command does not panic")
}

/// Which folder is in use and whether it can be read.
#[tauri::command]
#[specta::specta]
pub async fn get_notes_state(app: AppHandle) -> NotesState {
    waiting(app, move |notes| notes.overview()).await
}

#[tauri::command]
#[specta::specta]
pub async fn open_notes_folder(app: AppHandle, path: String) -> AppResult<()> {
    waiting(app, move |notes| notes.use_folder(&path)).await
}

/// Makes the folder `name` in `parent` and uses it.
#[tauri::command]
#[specta::specta]
pub async fn create_notes_folder(app: AppHandle, parent: String, name: String) -> AppResult<()> {
    waiting(app, move |notes| notes.create_folder_to_use(&parent, &name)).await
}

/// Whether the Notes page is on screen, so changes by other programs are
/// looked for more often.
#[tauri::command]
#[specta::specta]
pub async fn set_notes_page_open(app: AppHandle, open: bool) {
    waiting(app, move |notes| {
        notes.set_page_open(open);
    })
    .await
}

/// What is open side by side, and which of it is in use.
#[tauri::command]
#[specta::specta]
pub async fn set_open_notes(app: AppHandle, open: Vec<String>, in_use: Option<String>) {
    waiting(app, move |notes| notes.set_open(open, in_use)).await;
}

#[tauri::command]
#[specta::specta]
pub async fn list_notes(app: AppHandle) -> NoteTree {
    waiting(app, move |notes| notes.tree()).await
}

/// The text of a note. `shown` is the session the window has of it, if any:
/// what that one still waits to save, or the note its text went to, comes
/// before what is in the file.
#[tauri::command]
#[specta::specta]
pub async fn open_note(app: AppHandle, path: String, shown: Option<u32>) -> AppResult<OpenNote> {
    waiting(app, move |notes| notes.open_again(&path, shown)).await
}

/// The whole text after a change; it is saved a moment later.
#[tauri::command(async)]
#[specta::specta]
pub fn edit_note(notes: State<'_, Notes>, session: u32, text: String) -> AppResult<()> {
    notes.edit(session, text)
}

#[tauri::command]
#[specta::specta]
pub async fn get_note_status(app: AppHandle, session: u32) -> AppResult<NoteStatus> {
    waiting(app, move |notes| notes.status(session)).await
}

/// Returns the new note's path. Without a name it is "Untitled".
#[tauri::command]
#[specta::specta]
pub async fn create_note(
    app: AppHandle,
    folder: String,
    name: Option<String>,
) -> AppResult<String> {
    waiting(app, move |notes| notes.create(&folder, name.as_deref())).await
}

#[tauri::command]
#[specta::specta]
pub async fn create_note_folder(app: AppHandle, parent: String) -> AppResult<String> {
    waiting(app, move |notes| notes.create_folder(&parent, None)).await
}

/// Today's note, made if there is none, with the line My Day has for today
/// as its first. Returns its path.
#[tauri::command]
#[specta::specta]
pub async fn open_daily_note(app: AppHandle) -> AppResult<String> {
    let state_of = app.clone();
    waiting(app, move |notes| {
        let today = today();
        let said = days::notes(&state_of.state::<AppState>().db(), &today, &today)?;
        let day: NaiveDate = today
            .parse()
            .map_err(|e| AppError::fault(format!("no date for today: {e}")))?;
        notes.open_day(day, said.first().map_or("", |note| &note.text))
    })
    .await
}

/// The note that was left last before today's work.
#[tauri::command]
#[specta::specta]
pub async fn get_last_note(app: AppHandle) -> AppResult<Option<LastNote>> {
    let state_of = app.clone();
    waiting(app, move |notes| {
        let began = day_start::began(&state_of.state::<AppState>().db())?;
        let day: NaiveDate = today()
            .parse()
            .map_err(|e| AppError::fault(format!("no date for today: {e}")))?;
        Ok(notes.left(began, day))
    })
    .await
}

/// Renames a note or folder and updates the links to it.
#[tauri::command]
#[specta::specta]
pub async fn rename_note(app: AppHandle, path: String, name: String) -> AppResult<MovedNote> {
    waiting(app, move |notes| notes.rename(&path, &name)).await
}

/// Moves a note or folder into another folder and updates the links to it.
#[tauri::command]
#[specta::specta]
pub async fn move_note(app: AppHandle, path: String, folder: String) -> AppResult<MovedNote> {
    waiting(app, move |notes| notes.move_to(&path, &folder)).await
}

/// To the recycle bin, a note or a folder with all in it.
#[tauri::command]
#[specta::specta]
pub async fn delete_note(app: AppHandle, path: String) -> AppResult<()> {
    waiting(app, move |notes| notes.delete(&path)).await
}

#[tauri::command]
#[specta::specta]
pub async fn count_note_folder(app: AppHandle, path: String) -> AppResult<FolderCount> {
    waiting(app, move |notes| notes.count_folder(&path)).await
}

/// The user has read what `NotesState::notices` says.
#[tauri::command]
#[specta::specta]
pub async fn dismiss_note_notices(app: AppHandle, seen: Vec<NotesNotice>) {
    waiting(app, move |notes| notes.dismiss_notices(&seen)).await;
}

/// Shows a note, folder or other file in the file manager.
#[tauri::command]
#[specta::specta]
pub async fn reveal_note(app: AppHandle, path: String) -> AppResult<()> {
    let handle = app.clone();
    waiting(app, move |notes| {
        handle
            .opener()
            .reveal_item_in_dir(notes.full_path(&path)?)
            .map_err(|e| {
                AppError::refused("error.notes.reveal")
                    .with("path", &path)
                    .with("why", &e)
            })
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn search_notes(app: AppHandle, search: String) -> NoteHits {
    waiting(app, move |notes| notes.search(&search)).await
}

/// The notes that link to a note, idea, project or paper.
#[tauri::command]
#[specta::specta]
pub async fn list_linking_notes(app: AppHandle, to: LinkTarget) -> AppResult<Vec<LinkingNote>> {
    let handle = app.clone();
    waiting(app, move |notes| {
        if let LinkTarget::Note { path } = &to {
            return Ok(notes.linked_from(path));
        }
        let leads = refs::leads_to(&handle.state::<AppState>().db(), &to)?;
        Ok(notes.referring(leads))
    })
    .await
}

/// The notes with everything they link to, for the graph.
#[tauri::command]
#[specta::specta]
pub async fn get_notes_graph(app: AppHandle) -> AppResult<NotesGraph> {
    let handle = app.clone();
    waiting(app, move |notes| {
        let web = notes.web(); // first: never while holding the database
        graph::graph(&handle.state::<AppState>().db(), web)
    })
    .await
}

/// What to offer after `[[` in the note `from`.
#[tauri::command]
#[specta::specta]
pub async fn suggest_note_links(
    app: AppHandle,
    from: String,
    search: String,
) -> AppResult<Vec<LinkSuggestion>> {
    let handle = app.clone();
    waiting(app, move |notes| {
        let mut all = notes.suggest(&from, &search);
        all.extend(refs::suggest(&handle.state::<AppState>().db(), &search)?);
        Ok(all)
    })
    .await
}

/// Where a link in the note `from` leads, given what is between its
/// brackets.
#[tauri::command]
#[specta::specta]
pub async fn follow_note_link(
    app: AppHandle,
    from: String,
    target: String,
) -> AppResult<LinkTarget> {
    let handle = app.clone();
    waiting(app, move |notes| {
        let reference = refs::follow(&handle.state::<AppState>().db(), &target)?;
        match reference {
            Some(found) => Ok(found),
            None => notes.follow(&from, target.split('|').next().unwrap_or(&target)),
        }
    })
    .await
}

/// The beginning of a note, or of the part under a heading, for the card on a
/// link. Opens nothing to edit.
#[tauri::command]
#[specta::specta]
pub async fn peek_note(
    app: AppHandle,
    path: String,
    heading: Option<String>,
) -> AppResult<NotePeek> {
    waiting(app, move |notes| notes.peek(&path, heading.as_deref())).await
}

/// Saves a pasted image and returns how to write its path in the note.
#[tauri::command]
#[specta::specta]
pub async fn save_note_image(
    app: AppHandle,
    note: String,
    file: String,
    bytes: Vec<u8>,
) -> AppResult<String> {
    waiting(app, move |notes| notes.save_image(&note, &file, &bytes)).await
}
