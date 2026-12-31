//! Creating, renaming, moving and deleting notes and folders.
//!
//! Each of these first saves what is typed and reads the folder again, so
//! it decides on what is really there. The rename itself, and the links after
//! it, are in `relink.rs`.

use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use chrono::NaiveDate;

use super::files::{self, inside, ASSETS};
use super::folder::Folder;
use super::heard::By;
use super::saving::To;
use super::{no_folder, News, Notes, State};
use crate::domain::notes::name::{check, unused};
use crate::domain::notes::text::{decode, encode};
use crate::domain::notes::{daily, file_name, folder_of, is_within, join, note_name};
use crate::entity::note::{FolderCount, MovedNote};
use crate::errors::{AppError, AppResult};

const UNTITLED: &str = "Untitled";

impl Notes {
    /// Runs `change` on the folder as it is now, with nothing left to save.
    pub(super) fn arrange<T>(
        &self,
        change: impl FnOnce(&mut State) -> AppResult<T>,
    ) -> AppResult<T> {
        let mut state = self.state();
        // One that cannot be saved (read-only, say) is kept and tried again;
        // it must not stand in the way of all others.
        state.save_all(&self.desk);
        let folder = state.folder.as_mut().ok_or_else(no_folder)?;
        folder.mend_all(To::Old);
        folder.refresh(By::Others)?;
        let result = change(&mut state);
        // Also after a failure: part of it may have happened.
        if let Some(folder) = &mut state.folder {
            if let Err(e) = folder.refresh(By::EnvForIO) {
                log::warn!("the notes folder cannot be read: {e}");
            }
        }
        state.remember(&self.app_data);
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
            check(&name)?;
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
            write_new_note(vault, &path, b"")?;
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
                .map_err(|e| files::failed(files::Doing::Create, &path, &e))?;
            Ok(path)
        })
    }

    /// The note of a day, made if there is none. A new or still empty one
    /// starts with `line`, what My Day says about the day; one with a text
    /// is left as it is.
    pub fn open_day(&self, day: NaiveDate, line: &str) -> AppResult<String> {
        self.arrange(|state| {
            let vault = state.open_folder()?;
            let settings = fs::read_to_string(vault.root.join(daily::OBSIDIAN_SETTINGS)).ok();
            let path = daily::path(settings.as_deref(), day);
            let start = match line.trim() {
                "" => String::new(),
                line => format!("{line}\n\n"),
            };
            if let Some(there) = vault.places().at(&path) {
                start_empty(&inside(&vault.root, there)?, &start)
                    .map_err(|e| files::failed(files::Doing::Write, there, &e))?;
                return Ok(there.to_string());
            }
            write_new_note(vault, &path, start.as_bytes())?;
            Ok(path)
        })
    }

    /// Makes the note at `path` with `text`. One that is there and has a text
    /// is left as it is; that text is returned, with the path it is at.
    pub fn start_with(&self, path: &str, text: &str) -> AppResult<(String, Option<String>)> {
        self.start_in_form(path, text, "")
    }

    /// The same for a file with the line ends and the mark of `form`
    /// (`domain::notes::text`).
    pub fn start_in_form(
        &self,
        path: &str,
        text: &str,
        form: &str,
    ) -> AppResult<(String, Option<String>)> {
        self.arrange(|state| {
            let vault = state.open_folder()?;
            let Some(there) = vault.places().at(path) else {
                write_new_note(vault, path, &encode(form.as_bytes(), text))?;
                return Ok((path.to_string(), None));
            };
            let full = inside(&vault.root, there)?;
            let bytes =
                fs::read(&full).map_err(|e| files::failed(files::Doing::Open, there, &e))?;
            let old = decode(&bytes).ok_or_else(|| AppError::refused("error.notes.saveAsUtf8"))?;
            if !old.trim().is_empty() {
                return Ok((there.to_string(), Some(old)));
            }
            let there = there.to_string();
            let there = state.append(&there, text)?;
            Ok((there, None))
        })
    }

    /// Adds `text` below what a note has. Returns the note's path.
    pub fn append(&self, path: &str, text: &str) -> AppResult<String> {
        self.arrange(|state| state.append(path, text))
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
                    check(name)?;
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
                return Err(AppError::refused("error.notes.folderGone"));
            }
            if vault.folders.contains(path) && is_within(folder, path) {
                return Err(AppError::refused("error.notes.intoItself"));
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
                return Err(AppError::refused("error.notes.saving").with("path", path));
            }
            let full = inside(&vault.root, path)?;
            recycle(&full).map_err(|e| {
                AppError::refused("error.notes.recycle")
                    .with("path", path)
                    .with("why", &e)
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
            false => Err(AppError::refused("error.notes.gone").with("path", path)),
        }
    }
}

pub(super) fn known(folder: &Folder, path: &str) -> AppResult<()> {
    match folder.notes.contains_key(path) || folder.folders.contains(path) {
        true => Ok(()),
        false => Err(AppError::refused("error.notes.gone").with("path", path)),
    }
}

fn check_folder_name(name: &str) -> AppResult<()> {
    if name.eq_ignore_ascii_case(ASSETS) {
        return Err(AppError::refused("error.notes.assets"));
    }
    Ok(check(name)?)
}

/// Writes `text` into a note with nothing in it. It appends, so what another
/// program writes at this very moment stays.
fn start_empty(path: &Path, text: &str) -> io::Result<()> {
    if text.is_empty() || fs::metadata(path)?.len() > 0 {
        return Ok(());
    }
    let mut file = OpenOptions::new().append(true).open(path)?;
    file.write_all(text.as_bytes())
}

fn write_new_note(folder: &Folder, path: &str, bytes: &[u8]) -> AppResult<()> {
    let full = inside(&folder.root, path)?;
    let fail = |e| files::failed(files::Doing::Create, path, &e);
    if let Some(parent) = full.parent() {
        fs::create_dir_all(parent).map_err(fail)?;
    }
    files::write_new(&full, bytes).map_err(fail)
}
