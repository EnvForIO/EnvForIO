//! Images in notes: pasted ones go to `assets/` at the top of the notes
//! folder, and the window shows them through the `note-image` address.

use std::fs;

use chrono::Local;

use super::files::{self, inside, ASSETS};
use super::Notes;
use crate::domain::notes::name::{check, unused};
use crate::domain::notes::places::{escaped, path_between};
use crate::domain::notes::{folder_of, join};
use crate::errors::{AppError, AppResult};

/// By extension. Nothing else is written or shown.
const TYPES: &[(&str, &str)] = &[
    ("png", "image/png"),
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("gif", "image/gif"),
    ("webp", "image/webp"),
    ("svg", "image/svg+xml"),
    ("bmp", "image/bmp"),
    ("avif", "image/avif"),
];

pub struct NoteImage {
    pub bytes: Vec<u8>,
    pub mime: &'static str,
}

fn mime(name: &str) -> Option<&'static str> {
    let extension = name.rsplit_once('.')?.1.to_lowercase();
    let known = TYPES.iter().find(|(e, _)| *e == extension);
    known.map(|(_, mime)| *mime)
}

impl Notes {
    /// Saves an image and returns how to write its path in the note `note`.
    pub fn save_image(&self, note: &str, file: &str, bytes: &[u8]) -> AppResult<String> {
        let (stem, extension) = file.rsplit_once('.').unwrap_or((file, ""));
        if mime(file).is_none() {
            return Err(AppError::invalid("only images can be put into a note"));
        }
        let mut state = self.state();
        let folder = state.folder.as_mut().ok_or_else(super::no_folder)?;
        let assets = inside(&folder.root, ASSETS)?;
        fs::create_dir_all(&assets).map_err(|e| files::failed("create", ASSETS, &e))?;

        // Browsers call every pasted image "image.png": the time says more.
        let stem = match stem {
            "image" | "" => Local::now().format("image-%Y%m%d-%H%M%S").to_string(),
            stem => stem.replace(' ', "-"),
        };
        check(&stem).map_err(AppError::invalid)?;
        let extension = extension.to_lowercase();
        let stem = unused(&stem, |s| assets.join(format!("{s}.{extension}")).exists());
        let path = join(ASSETS, &format!("{stem}.{extension}"));
        files::write_new(&inside(&folder.root, &path)?, bytes)
            .map_err(|e| files::failed("save", &path, &e))?;
        // Known at once, so the note can show it before the next look.
        folder.add_file(path.clone());
        Ok(escaped(&path_between(folder_of(note), &path)))
    }

    /// The image that `path`, as written in the note `note`, leads to.
    pub fn image(&self, note: &str, path: &str) -> AppResult<NoteImage> {
        let gone = || AppError::invalid("no such image");
        let state = self.state();
        let folder = state.open_folder()?;
        let path = folder.places().written(note, path).ok_or_else(gone)?;
        let mime = mime(path).ok_or_else(gone)?;
        let full = inside(&folder.root, path)?;
        drop(state); // a large image on a slow drive keeps nobody waiting
        let bytes = fs::read(full).map_err(|_| gone())?;
        Ok(NoteImage { bytes, mime })
    }
}
