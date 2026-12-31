//! What an export has to know of the notes folder.

use std::path::{Path, PathBuf};

use super::files::{inside, shown};
use super::Notes;
use crate::domain::notes::without_md;

impl Notes {
    /// The file that the picture `path`, as written in the note `note`, is
    /// in. None when it is not there.
    pub fn picture_file(&self, note: &str, path: &str) -> Option<PathBuf> {
        let state = self.state();
        let folder = state.open_folder().ok()?;
        let path = folder.places().written(note, path)?;
        if state.is_note(path) {
            return None;
        }
        let full = inside(&folder.root, path).ok()?;
        full.is_file().then(|| PathBuf::from(shown(&full)))
    }

    /// Whether `file` is a note, which no export may write over.
    pub fn is_note_file(&self, file: &Path) -> bool {
        let Ok(file) = file.canonicalize() else {
            return false; // nothing there
        };
        let state = self.state();
        let is_in = |folder: &super::Folder| file.starts_with(&folder.root);
        state.folder.as_ref().is_some_and(is_in) && without_md(&file.to_string_lossy()).is_some()
    }
}
