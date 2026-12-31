//! Commands for links to a part of a note and for notes named without a link;
//! the work is in `service::notes`. They can wait for the notes drive, so
//! they run on threads made for waiting.

use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager};

use crate::domain::notes::unlinked::MentionPlace;
use crate::entity::note::{
    HeadingChange, HeadingLinks, HeadingSuggestion, LinkedMention, UnlinkedNotes, UpdatedLinks,
};
use crate::errors::AppResult;
use crate::service::notes::Notes;

async fn waiting<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&Notes) -> T + Send + 'static,
) -> T {
    let done = spawn_blocking(move || work(&app.state::<Notes>())).await;
    done.expect("a command for links does not panic")
}

/// What to offer for `[[Name#part` in the note `from`, given without the
/// brackets. None when the name is none of a note.
#[tauri::command]
#[specta::specta]
pub async fn suggest_note_headings(
    app: AppHandle,
    from: String,
    search: String,
) -> Option<Vec<HeadingSuggestion>> {
    waiting(app, move |notes| notes.suggest_headings(&from, &search)).await
}

/// How many links led to headings of the note at `path` before their words
/// were changed, and lead there no more.
#[tauri::command]
#[specta::specta]
pub async fn count_heading_links(
    app: AppHandle,
    path: String,
    change: HeadingChange,
) -> AppResult<HeadingLinks> {
    waiting(app, move |notes| notes.heading_links(&path, &change)).await
}

/// Makes those links lead there again.
#[tauri::command]
#[specta::specta]
pub async fn update_heading_links(
    app: AppHandle,
    path: String,
    change: HeadingChange,
) -> AppResult<UpdatedLinks> {
    waiting(app, move |notes| notes.update_heading_links(&path, &change)).await
}

/// Sentences in other notes that name the note at `path` without a link, at
/// most `most`.
#[tauri::command]
#[specta::specta]
pub async fn list_unlinked_mentions(app: AppHandle, path: String, most: u32) -> UnlinkedNotes {
    waiting(app, move |notes| {
        notes.unlinked(&path, usize::try_from(most).unwrap_or(usize::MAX))
    })
    .await
}

/// Makes the words at `place` in the note `other` a link to the note `path`.
#[tauri::command]
#[specta::specta]
pub async fn link_mention(
    app: AppHandle,
    other: String,
    place: MentionPlace,
    path: String,
) -> AppResult<LinkedMention> {
    waiting(app, move |notes| notes.link_mention(&other, &place, &path)).await
}

/// Takes that back.
#[tauri::command]
#[specta::specta]
pub async fn unlink_mention(app: AppHandle, linked: LinkedMention) -> AppResult<()> {
    waiting(app, move |notes| notes.unlink_mention(&linked)).await
}
