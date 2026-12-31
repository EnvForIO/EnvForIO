//! Commands for the tags and properties in use, to be offered while typing.

use tauri::async_runtime::spawn_blocking;
use tauri::{AppHandle, Manager};

use crate::entity::note_tag::{PropertyUse, TagUse};
use crate::service::notes::Notes;

async fn waiting<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&Notes) -> T + Send + 'static,
) -> T {
    let done = spawn_blocking(move || work(&app.state::<Notes>())).await;
    done.expect("a command for tags does not panic")
}

/// Every tag in use, those of most notes first.
#[tauri::command]
#[specta::specta]
pub async fn list_note_tags(app: AppHandle) -> Vec<TagUse> {
    waiting(app, Notes::tags).await
}

/// The properties in use with their values, the most used first.
#[tauri::command]
#[specta::specta]
pub async fn list_note_properties(app: AppHandle) -> Vec<PropertyUse> {
    waiting(app, Notes::properties).await
}
