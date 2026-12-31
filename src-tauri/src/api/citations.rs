//! Citing papers in notes; the work is in `service::citations`.

use tauri::State;

use crate::config::AppState;
use crate::entity::citation::{Citation, CitationHits};
use crate::errors::AppResult;
use crate::service::citations::{self, Library};

/// What to offer after `@`; `used` are the keys the note has already.
#[tauri::command(async)]
#[specta::specta]
pub fn suggest_citations(
    state: State<'_, AppState>,
    search: String,
    used: Vec<String>,
) -> AppResult<CitationHits> {
    let library = state.citations.get(&state.db())?;
    Ok(library.suggest(&search, &used))
}

/// The papers of the keys in a note, in the same order. Writes nothing.
#[tauri::command(async)]
#[specta::specta]
pub fn get_citations(state: State<'_, AppState>, keys: Vec<String>) -> AppResult<Vec<Citation>> {
    let library = state.citations.get(&state.db())?;
    Ok(keys.iter().map(|key| library.citation(key)).collect())
}

/// These keys were put into a note: from now on they are their papers' for
/// ever. Call it for what is written, never for what is only shown.
#[tauri::command(async)]
#[specta::specta]
pub fn keep_citation_keys(state: State<'_, AppState>, keys: Vec<String>) -> AppResult<()> {
    let db = state.db();
    let library = state.citations.get(&db)?;
    citations::keep(&db, &library, &keys)
}

/// The person picked a paper, by its `reference`, to be cited with this key.
#[tauri::command(async)]
#[specta::specta]
pub fn cite_paper(state: State<'_, AppState>, key: String, reference: String) -> AppResult<()> {
    let db = state.db();
    // Read anew: the text has the key already, so this must be right.
    citations::keep_given(&db, &Library::load(&db)?, &key, &reference)
}
