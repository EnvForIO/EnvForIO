//! Commands for notes made from templates; the work is in
//! `service::note_templates`. The database is let go of before the notes
//! folder is touched, which can be on a slow drive.

use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager};

use crate::config::AppState;
use crate::domain::notes::links::cites;
use crate::entity::note::LinkTarget;
use crate::entity::note_template::{
    NoteDraft, NoteTemplates, TemplateChoice, TemplateKind, TemplatedNote, WrittenNote,
};
use crate::errors::AppResult;
use crate::service::citations;
use crate::service::note_templates::{self, now, Thing};
use crate::service::notes::{refs, Notes};

async fn waiting<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&AppState, &Notes) -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    let done = spawn_blocking(move || work(&app.state::<AppState>(), &app.state::<Notes>())).await;
    done.expect("a note from a template does not panic")
}

fn thing(state: &AppState, about: &LinkTarget) -> AppResult<Thing> {
    let db = state.db();
    let library = state.citations.get(&db)?;
    note_templates::read(&db, &library, about, now())
}

/// What a new note leaves in the database: the keys it cites with are its
/// papers' from now on, and what the run showed by then.
fn keep(state: &AppState, thing: &Thing, text: &str) -> AppResult<()> {
    let db = state.db();
    let cites = cites(text).into_iter().flat_map(|cite| cite.parts);
    let keys: Vec<String> = cites.map(|part| part.key).collect();
    let library = state.citations.get(&db)?;
    citations::keep(&db, &library, &keys)?;
    note_templates::remember(&db, thing)
}

/// The templates in the notes folder, and those EnvForIO offers. Writes
/// nothing.
#[tauri::command]
#[specta::specta]
pub async fn list_note_templates(app: AppHandle) -> AppResult<NoteTemplates> {
    waiting(app, |_, notes| Ok(note_templates::list(notes))).await
}

/// Writes the templates EnvForIO brings along into the notes folder.
#[tauri::command]
#[specta::specta]
pub async fn write_first_templates(app: AppHandle) -> AppResult<NoteTemplates> {
    waiting(app, |_, notes| note_templates::write_first(notes)).await
}

/// The past runs, papers or ideas to fill a template from.
#[tauri::command]
#[specta::specta]
pub async fn list_template_choices(
    app: AppHandle,
    kind: TemplateKind,
    search: String,
) -> AppResult<Vec<TemplateChoice>> {
    waiting(app, move |state, _| {
        let db = state.db();
        let library = state.citations.get(&db)?;
        note_templates::choices(&db, &library, kind, &search)
    })
    .await
}

/// How a note from a template would be. Writes nothing.
#[tauri::command]
#[specta::specta]
pub async fn draft_templated_note(app: AppHandle, wish: TemplatedNote) -> AppResult<NoteDraft> {
    waiting(app, move |state, notes| {
        let thing = wish.about.as_ref().map(|about| thing(state, about));
        note_templates::draft(notes, &wish, thing.transpose()?.as_ref())
    })
    .await
}

/// Makes a note from a template, or returns the one that is there.
#[tauri::command]
#[specta::specta]
pub async fn create_templated_note(app: AppHandle, wish: TemplatedNote) -> AppResult<WrittenNote> {
    waiting(app, move |state, notes| {
        let thing = wish.about.as_ref().map(|about| thing(state, about));
        let thing = thing.transpose()?;
        let (note, text) = note_templates::create(notes, &wish, thing.as_ref(), true)?;
        if let Some(thing) = thing.filter(|_| note.is_new) {
            keep(state, &thing, &text)?;
        }
        Ok(note)
    })
    .await
}

/// The path of the note about a run, a paper or an idea.
#[tauri::command]
#[specta::specta]
pub async fn find_note_about(app: AppHandle, about: LinkTarget) -> AppResult<Option<String>> {
    waiting(app, move |state, notes| {
        let leads = refs::leads_to(&state.db(), &about)?;
        Ok(notes.note_about(leads))
    })
    .await
}

/// The note about a run, a paper or an idea, written if there is none. One
/// that is there is not changed; whether the run says more now is told.
#[tauri::command]
#[specta::specta]
pub async fn write_note_about(app: AppHandle, about: LinkTarget) -> AppResult<WrittenNote> {
    waiting(app, move |state, notes| {
        let thing = thing(state, &about)?;
        let wish = note_templates::wish_for(notes, &thing);
        let (mut note, text) = note_templates::create(notes, &wish, Some(&thing), false)?;
        match note.is_new {
            true => keep(state, &thing, &text)?,
            false => note.has_news = note_templates::has_news(&state.db(), &thing, &text)?,
        }
        Ok(note)
    })
    .await
}

/// Adds what a run shows now below its note. Returns the note's path.
#[tauri::command]
#[specta::specta]
pub async fn add_result_to_note(app: AppHandle, about: LinkTarget) -> AppResult<String> {
    waiting(app, move |state, notes| {
        let thing = thing(state, &about)?;
        let path = note_templates::add_news(notes, &thing)?;
        note_templates::remember(&state.db(), &thing)?;
        Ok(path)
    })
    .await
}
