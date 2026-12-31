//! What making notes from templates has to know of the notes folder.

use std::fs;

use super::folder::Body;
use super::{refs, Notes, State};
use crate::domain::notes::templates::{self, about::about, is_template};
use crate::errors::AppResult;

impl State {
    /// Reads where this folder has its templates.
    pub(super) fn find_templates(&self) {
        let Some(folder) = &self.folder else { return };
        let settings = folder.root.join(templates::OBSIDIAN_SETTINGS);
        templates::use_settings(fs::read_to_string(settings).ok().as_deref());
    }

    /// The note about what `leads` tells, last changed first.
    fn note_about(&self, leads: impl Fn(&str) -> bool) -> Option<(String, &Body)> {
        let notes = self.folder.iter().flat_map(|folder| &folder.notes);
        let about_it = notes.filter_map(|(path, entry)| {
            let body = entry.body.as_deref()?;
            // Cheap first: hardly any note has a link to it.
            let has = body.links.iter().any(|l| leads(&refs::reference_of(l)));
            let is_it =
                has && !is_template(path) && about(&body.text, &body.links).is_some_and(&leads);
            is_it.then_some((entry.stat.modified, path, body))
        });
        let last = about_it.max_by_key(|(modified, path, _)| (*modified, *path));
        last.map(|(_, path, body)| (path.clone(), body))
    }
}

impl Notes {
    /// The path and the text of each template, sorted by path.
    pub fn templates(&self) -> Vec<(String, String)> {
        let state = self.state();
        state.find_templates();
        let notes = state.folder.iter().flat_map(|folder| &folder.notes);
        let ours = notes.filter(|(path, _)| is_template(path));
        ours.filter_map(|(path, entry)| Some((path.clone(), entry.body.as_ref()?.text.clone())))
            .collect()
    }

    /// The text of a template and the form of its file (`domain::notes::text`).
    pub fn template(&self, path: &str) -> Option<(String, String)> {
        let state = self.state();
        let body = state.folder.as_ref()?.notes.get(path)?.body.as_ref()?;
        Some((body.text.clone(), body.form.clone()))
    }

    /// The path of the note about what `leads` tells, from memory.
    pub fn note_about(&self, leads: impl Fn(&str) -> bool) -> Option<String> {
        self.state().note_about(leads).map(|(path, _)| path)
    }

    /// The same with its text, from the folder as it is now: before one is
    /// written, so that there are never two.
    pub fn note_about_now(
        &self,
        leads: impl Fn(&str) -> bool,
    ) -> AppResult<Option<(String, String)>> {
        self.arrange(|state| {
            state.find_templates();
            let found = state.note_about(leads);
            Ok(found.map(|(path, body)| (path, body.text.clone())))
        })
    }
}
