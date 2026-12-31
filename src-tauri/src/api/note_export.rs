//! Commands to export a note; the work is in `service::note_export`. They
//! read files, so they run on threads made for waiting.

use std::path::PathBuf;

use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

use crate::config::AppState;
use crate::errors::{AppError, AppResult};
use crate::service::citations::{self, Library};
use crate::service::note_export::papers::{self, Papers};
use crate::service::note_export::{self, choices, DrawnDiagram, ExportChoices, ExportPreview};
use crate::service::notes::Notes;

async fn waiting<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&AppHandle, &Notes) -> T + Send + 'static,
) -> T {
    let done = spawn_blocking(move || work(&app, &app.state::<Notes>())).await;
    done.expect("an export command does not panic")
}

fn papers_of(app: &AppHandle, keys: &[String]) -> AppResult<Papers> {
    let state = app.state::<AppState>();
    let db = state.db();
    let library = state.citations.get(&db)?;
    papers::papers(&db, &library, keys)
}

/// What to begin the dialog with for the note at `path`.
#[tauri::command]
#[specta::specta]
pub async fn start_note_export(app: AppHandle, path: String) -> AppResult<ExportChoices> {
    waiting(app, move |app, notes| {
        let file = notes.full_path(&path)?;
        let documents = app.path().document_dir().or_else(|_| app.path().home_dir());
        let documents = documents.unwrap_or_default();
        choices::load(&app.state::<AppState>().db(), &file, &documents)
    })
    .await
}

/// The diagrams of a note that LaTeX wants as pictures: their sources.
#[tauri::command]
#[specta::specta]
pub async fn list_note_diagrams(app: AppHandle, text: String) -> Vec<String> {
    waiting(app, move |_, _| note_export::diagrams(&text)).await
}

/// What exporting would write, and what will be different in it. `text` is
/// what the editor has, `drawings` are of its diagrams, without the pictures.
#[tauri::command]
#[specta::specta]
pub async fn preview_note_export(
    app: AppHandle,
    path: String,
    text: String,
    choices: ExportChoices,
    drawings: Vec<DrawnDiagram>,
) -> AppResult<ExportPreview> {
    waiting(app, move |app, notes| {
        // Before the notes are asked: never both at a time.
        let papers = papers_of(app, &papers::keys(&text))?;
        note_export::preview(notes, &path, &text, &choices, &papers, &drawings)
    })
    .await
}

/// Writes the files, remembers the choices, and returns the files' paths.
#[tauri::command]
#[specta::specta]
pub async fn export_note(
    app: AppHandle,
    path: String,
    text: String,
    choices: ExportChoices,
    drawings: Vec<DrawnDiagram>,
) -> AppResult<Vec<String>> {
    waiting(app, move |app, notes| {
        let keys = papers::keys(&text);
        let papers = papers_of(app, &keys)?;
        let written = note_export::export(notes, &path, &text, &choices, &papers, &drawings)?;
        let file = notes.full_path(&path)?;
        let state = app.state::<AppState>();
        let db = state.db();
        // The keys are out in a file: from now on they are those papers'.
        citations::keep(&db, &Library::load(&db)?, &keys)?;
        choices::save(&db, &file, &choices)?;
        Ok(written)
    })
    .await
}

/// Opens an exported file, or shows it in its folder.
#[tauri::command]
#[specta::specta]
pub async fn open_exported_note(app: AppHandle, file: String, in_folder: bool) -> AppResult<()> {
    waiting(app, move |app, _| {
        let path = PathBuf::from(&file);
        let is_ours = path.extension().is_some_and(|e| e == "tex" || e == "md");
        if !is_ours || !path.is_file() {
            return Err(AppError::refused("error.noteExport.gone").with("file", &file));
        }
        let opened = match in_folder {
            true => app.opener().reveal_item_in_dir(&path),
            false => app.opener().open_path(&file, None::<&str>),
        };
        opened.map_err(|e| {
            AppError::refused("error.file.open")
                .with("path", &file)
                .with("why", &e)
        })
    })
    .await
}
