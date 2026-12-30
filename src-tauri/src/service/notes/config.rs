//! Which notes folders were used, and what was typed but is not in its file
//! yet. Both are small files in the app data folder, not in the database:
//! restoring a backup must not bring back an old one of either.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::files::{read_patiently, sync_folder};
use crate::entity::note::NotesNotice;

const CONFIG: &str = "notes.json";
const DRAFTS: &str = "note-drafts";
const REMEMBERED: usize = 8;

/// A notes folder used before.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Used {
    pub path: String,
    pub last_note: Option<String>,
    /// All that were open side by side.
    #[serde(default)]
    pub open_notes: Vec<String>,
    /// Where typing stopped last; see `left.rs`.
    #[serde(default)]
    pub written: Option<Written>,
    /// What the user must know and has not dismissed.
    #[serde(default)]
    pub notices: Vec<NotesNotice>,
}

/// The note typed in last, and the text before the place.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Written {
    pub path: String,
    pub mark: String,
}

/// The folders used, the current one first.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Config {
    pub folders: Vec<Used>,
}

impl Config {
    pub fn load(app_data: &Path) -> Self {
        let read = read_patiently(&app_data.join(CONFIG)).ok();
        read.and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, app_data: &Path) {
        if let Err(e) = write_whole(app_data, CONFIG, self) {
            log::warn!("could not remember the notes folder: {e}");
        }
    }

    /// Makes `path` the current folder.
    pub fn use_folder(&mut self, path: String) {
        let known = self.folders.iter().position(|used| used.path == path);
        let used = match known {
            Some(at) => self.folders.remove(at),
            None => Used {
                path,
                last_note: None,
                open_notes: Vec::new(),
                written: None,
                notices: Vec::new(),
            },
        };
        self.folders.insert(0, used);
        self.folders.truncate(REMEMBERED);
    }

    /// Remembers what is open, to open it again next time.
    pub fn notes_open(&mut self, open: Vec<String>, in_use: Option<String>, app_data: &Path) {
        let Some(used) = self.folders.first_mut() else {
            return;
        };
        if used.open_notes != open || used.last_note != in_use {
            used.open_notes = open;
            used.last_note = in_use;
            self.save(app_data);
        }
    }

    pub fn keep_notices(&mut self, notices: &[NotesNotice], app_data: &Path) {
        let Some(used) = self.folders.first_mut() else {
            return;
        };
        if used.notices != notices {
            used.notices = notices.to_vec();
            self.save(app_data);
        }
    }

    pub fn note_written(&mut self, written: Written, app_data: &Path) {
        let Some(used) = self.folders.first_mut() else {
            return;
        };
        if used.written.as_ref() != Some(&written) {
            used.written = Some(written);
            self.save(app_data);
        }
    }
}

/// Text on its way to the file `path` in the notes folder `root`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Draft {
    pub root: String,
    pub path: String,
    pub base: Option<u64>, // the version it was typed over; None: there was no file
    /// The text it was typed over, to merge with what others wrote since.
    #[serde(default)]
    pub common: Option<String>,
    pub text: String,
}

impl Draft {
    /// `name` is of this start and session only: a draft of last time that
    /// could not be read must never be written over.
    pub fn save(&self, app_data: &Path, name: &str) -> io::Result<()> {
        let folder = app_data.join(DRAFTS);
        fs::create_dir_all(&folder)?;
        write_whole(&folder, name, self)
    }

    pub fn forget(app_data: &Path, name: &str) {
        let _ = fs::remove_file(app_data.join(DRAFTS).join(name));
    }

    /// Those left from last time for `root`, with their names. One that
    /// cannot be read stays where it is, for the next start.
    pub fn left(app_data: &Path, root: &str) -> Vec<(String, Self)> {
        let mut left = Vec::new();
        for entry in fs::read_dir(app_data.join(DRAFTS))
            .into_iter()
            .flatten()
            .flatten()
        {
            let name = entry.file_name().to_string_lossy().into_owned();
            let read = read_patiently(&entry.path());
            let draft = read.and_then(|bytes| Ok(serde_json::from_slice::<Self>(&bytes)?));
            match draft {
                Ok(draft) if draft.root == root => left.push((name, draft)),
                Ok(_) => {}
                Err(e) => log::warn!("a draft cannot be read now: {e}"),
            }
        }
        left
    }
}

/// Flushed before it gets its name: after a power cut the file is the old or
/// the new one, never half of one.
pub(super) fn write_whole(folder: &Path, name: &str, value: &impl Serialize) -> io::Result<()> {
    let temporary: PathBuf = folder.join(format!("{name}.tmp"));
    let mut file = fs::File::create(&temporary)?;
    file.write_all(&serde_json::to_vec(value)?)?;
    file.sync_all()?;
    drop(file);
    let path = folder.join(name);
    fs::rename(&temporary, &path)?;
    sync_folder(&path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_folder_in_use_is_first_and_remembers_its_note() {
        let data = tempfile::tempdir().unwrap();
        let mut config = Config::load(data.path());
        config.use_folder("a".into());
        config.folders[0].last_note = Some("x.md".into());
        config.use_folder("b".into());
        config.use_folder("a".into());
        config.save(data.path());
        let config = Config::load(data.path());
        assert_eq!(config.folders.len(), 2);
        assert_eq!(config.folders[0].last_note.as_deref(), Some("x.md"));
    }

    #[test]
    fn drafts_come_back_for_their_folder_only() {
        let data = tempfile::tempdir().unwrap();
        let draft = Draft {
            root: "/notes".into(),
            path: "a.md".into(),
            base: Some(7),
            common: None,
            text: "typed".into(),
        };
        draft.save(data.path(), "1.json").unwrap();
        assert_eq!(
            Draft::left(data.path(), "/notes"),
            [("1.json".to_string(), draft)]
        );
        assert!(Draft::left(data.path(), "/other").is_empty());
        Draft::forget(data.path(), "1.json");
        assert!(Draft::left(data.path(), "/notes").is_empty());
    }
}
