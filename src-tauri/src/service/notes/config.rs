//! Which notes folders were used, and what was typed but is not in its file
//! yet. Both are small files in the app data folder, not in the database:
//! restoring a backup must not bring back an old one of either.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::domain::notes::text::version;

const CONFIG: &str = "notes.json";
const DRAFTS: &str = "note-drafts";
const REMEMBERED: usize = 8;

/// A notes folder used before.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Used {
    pub path: String,
    pub last_note: Option<String>,
}

/// The folders used, the current one first.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Config {
    pub folders: Vec<Used>,
}

impl Config {
    pub fn load(app_data: &Path) -> Self {
        let read = fs::read(app_data.join(CONFIG)).ok();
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
            },
        };
        self.folders.insert(0, used);
        self.folders.truncate(REMEMBERED);
    }

    /// Remembers the note, to open it again next time.
    pub fn note_opened(&mut self, path: &str, app_data: &Path) {
        let Some(used) = self.folders.first_mut() else {
            return;
        };
        if used.last_note.as_deref() != Some(path) {
            used.last_note = Some(path.to_string());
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
    fn file(root: &str, path: &str) -> String {
        format!(
            "{:016x}.json",
            version(format!("{root}\n{path}").as_bytes())
        )
    }

    pub fn save(&self, app_data: &Path) -> std::io::Result<()> {
        let folder = app_data.join(DRAFTS);
        fs::create_dir_all(&folder)?;
        write_whole(&folder, &Self::file(&self.root, &self.path), self)
    }

    pub fn forget(app_data: &Path, root: &str, path: &str) {
        let _ = fs::remove_file(app_data.join(DRAFTS).join(Self::file(root, path)));
    }

    /// Those left from last time for `root`. One that cannot be read stays
    /// where it is.
    pub fn left(app_data: &Path, root: &str) -> Vec<Self> {
        let entries = fs::read_dir(app_data.join(DRAFTS)).into_iter().flatten();
        entries
            .flatten()
            .filter_map(|entry| fs::read(entry.path()).ok())
            .filter_map(|bytes| serde_json::from_slice::<Self>(&bytes).ok())
            .filter(|draft| draft.root == root)
            .collect()
    }
}

fn write_whole(folder: &Path, name: &str, value: &impl Serialize) -> std::io::Result<()> {
    let temporary: PathBuf = folder.join(format!("{name}.tmp"));
    fs::write(&temporary, serde_json::to_vec(value)?)?;
    fs::rename(&temporary, folder.join(name))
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
        draft.save(data.path()).unwrap();
        assert_eq!(
            Draft::left(data.path(), "/notes"),
            std::slice::from_ref(&draft)
        );
        assert!(Draft::left(data.path(), "/other").is_empty());
        Draft::forget(data.path(), "/notes", "a.md");
        assert!(Draft::left(data.path(), "/notes").is_empty());
    }
}
