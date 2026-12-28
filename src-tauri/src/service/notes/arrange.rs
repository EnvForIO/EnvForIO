//! Creating, renaming, moving and deleting notes and folders.
//!
//! Each of these first saves what is typed and reads the folder again, so
//! it decides on what is really there. The rename itself, and the links after
//! it, are in `relink.rs`.

use std::fs;
use std::path::PathBuf;

use chrono::NaiveDate;

use super::files::{self, inside, ASSETS};
use super::folder::Folder;
use super::saving::To;
use super::{no_folder, News, Notes, State};
use crate::domain::notes::name::{check, unused};
use crate::domain::notes::{daily, file_name, folder_of, is_within, join, note_name};
use crate::entity::note::{FolderCount, MovedNote};
use crate::errors::{AppError, AppResult};

const UNTITLED: &str = "Untitled";

impl Notes {
    /// Runs `change` on the folder as it is now, with nothing left to save.
    fn arrange<T>(&self, change: impl FnOnce(&mut State) -> AppResult<T>) -> AppResult<T> {
        let mut state = self.state();
        // One that cannot be saved (read-only, say) is kept and tried again;
        // it must not stand in the way of all others.
        state.save_all(&self.desk);
        let folder = state.folder.as_mut().ok_or_else(no_folder)?;
        folder.mend_all(To::Old);
        folder.refresh()?;
        let result = change(&mut state);
        // Also after a failure: part of it may have happened.
        if let Some(folder) = &mut state.folder {
            if let Err(e) = folder.refresh() {
                log::warn!("the notes folder cannot be read: {e}");
            }
        }
        drop(state);
        (self.tell)(News::Changed);
        result
    }

    /// Makes an empty note in `folder` ("" is the top) and returns its path.
    /// Without a name it is "Untitled", or "Untitled 2" ...
    pub fn create(&self, folder: &str, name: Option<&str>) -> AppResult<String> {
        self.arrange(|state| {
            let vault = state.open_folder()?;
            let exists = |name: &str| {
                vault
                    .root
                    .join(join(folder, &format!("{name}.md")))
                    .exists()
            };
            let name = match name {
                Some(name) => name.trim().to_string(),
                None => unused(UNTITLED, exists),
            };
            check(&name).map_err(AppError::invalid)?;
            // A link can ask for a note in a folder that is not there yet.
            for part in folder
                .split('/')
                .filter(|_| !vault.folders.contains(folder))
            {
                if !folder.is_empty() {
                    check_folder_name(part)?;
                }
            }
            let path = join(folder, &format!("{name}.md"));
            write_empty(vault, &path)?;
            Ok(path)
        })
    }

    pub fn create_folder(&self, parent: &str, name: Option<&str>) -> AppResult<String> {
        self.arrange(|state| {
            let vault = state.open_folder()?;
            let exists = |name: &str| vault.root.join(join(parent, name)).exists();
            let name = match name {
                Some(name) => name.trim().to_string(),
                None => unused("New folder", exists),
            };
            check_folder_name(&name)?;
            let path = join(parent, &name);
            fs::create_dir(inside(&vault.root, &path)?)
                .map_err(|e| files::failed("create", &path, &e))?;
            Ok(path)
        })
    }

    /// The note of a day, made if there is none.
    pub fn open_day(&self, day: NaiveDate) -> AppResult<String> {
        self.arrange(|state| {
            let vault = state.open_folder()?;
            let settings = fs::read_to_string(vault.root.join(daily::OBSIDIAN_SETTINGS)).ok();
            let path = daily::path(settings.as_deref(), day);
            if let Some(there) = vault.places().at(&path) {
                return Ok(there.to_string());
            }
            write_empty(vault, &path)?;
            Ok(path)
        })
    }

    pub fn rename(&self, path: &str, name: &str) -> AppResult<MovedNote> {
        let name = name.trim();
        self.arrange(|state| {
            let vault = state.open_folder()?;
            let file = match vault.folders.contains(path) {
                true => {
                    check_folder_name(name)?;
                    name.to_string()
                }
                false => {
                    check(name).map_err(AppError::invalid)?;
                    // Keeps .MD as it is.
                    let extension = &file_name(path)[note_name(path).len()..];
                    format!("{name}{extension}")
                }
            };
            state.move_note(
                path,
                join(folder_of(path), &file),
                &self.app_data,
                &self.desk,
            )
        })
    }

    /// Moves a note or folder into `folder`; "" is the top.
    pub fn move_to(&self, path: &str, folder: &str) -> AppResult<MovedNote> {
        self.arrange(|state| {
            let vault = state.open_folder()?;
            if !folder.is_empty() && !vault.folders.contains(folder) {
                return Err(AppError::invalid("that folder is not there any more"));
            }
            if vault.folders.contains(path) && is_within(folder, path) {
                return Err(AppError::invalid("a folder cannot go into itself"));
            }
            state.move_note(
                path,
                join(folder, file_name(path)),
                &self.app_data,
                &self.desk,
            )
        })
    }

    /// Moves a note or folder to the recycle bin.
    pub fn delete(&self, path: &str) -> AppResult<()> {
        let recycle = self.recycle;
        self.arrange(|state| {
            let vault = state.open_folder()?;
            known(vault, path)?;
            if vault.is_broken(path) {
                return Err(AppError::invalid(format!(
                    "a save of {path} stopped halfway, try again when it is done"
                )));
            }
            let full = inside(&vault.root, path)?;
            recycle(&full).map_err(|e| {
                AppError::invalid(format!("could not move {path} to the recycle bin: {e}"))
            })?;
            state.drop_sessions(path, &self.desk); // or their text would bring it back
            Ok(())
        })
    }

    pub fn count_folder(&self, path: &str) -> AppResult<FolderCount> {
        let state = self.state();
        let folder = state.open_folder()?;
        let count = |paths: &mut dyn Iterator<Item = &String>| {
            u32::try_from(paths.filter(|p| is_within(p, path)).count()).unwrap_or(u32::MAX)
        };
        Ok(FolderCount {
            notes: count(&mut folder.notes.keys()),
            others: count(&mut folder.files.iter()),
        })
    }

    /// The full path, to show it in the file manager.
    pub fn full_path(&self, path: &str) -> AppResult<PathBuf> {
        let state = self.state();
        let folder = state.open_folder()?;
        let full = match path {
            "" => folder.root.clone(),
            path => inside(&folder.root, path)?,
        };
        match full.exists() {
            true => Ok(PathBuf::from(files::shown(&full))),
            false => Err(AppError::invalid(format!("{path} is not there any more"))),
        }
    }
}

pub(super) fn known(folder: &Folder, path: &str) -> AppResult<()> {
    match folder.notes.contains_key(path) || folder.folders.contains(path) {
        true => Ok(()),
        false => Err(AppError::invalid(format!("{path} is not there any more"))),
    }
}

fn check_folder_name(name: &str) -> AppResult<()> {
    if name.eq_ignore_ascii_case(ASSETS) {
        return Err(AppError::invalid(
            "the folder assets is for images and is not shown, take another name",
        ));
    }
    check(name).map_err(AppError::invalid)
}

fn write_empty(folder: &Folder, path: &str) -> AppResult<()> {
    let full = inside(&folder.root, path)?;
    let fail = |e| files::failed("create", path, &e);
    if let Some(parent) = full.parent() {
        fs::create_dir_all(parent).map_err(fail)?;
    }
    files::write_new(&full, b"").map_err(fail)
}
