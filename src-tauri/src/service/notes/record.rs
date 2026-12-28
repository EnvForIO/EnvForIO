//! The record of a rename under way, in the app data folder: written before
//! it starts and removed when all links are updated. If EnvForIO ends in
//! between, `arrange::finish_move` goes on from it at the next start.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::config::write_whole;
use super::files::read_patiently;
use crate::domain::notes::text::version;

const RECORDS: &str = "note-moves";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MoveRecord {
    pub root: String,
    pub from: String,
    pub to: String,
    /// All paths before it: where a link led depends on them.
    pub notes: Vec<String>,
    pub files: Vec<String>,
    /// The notes to update, by their path before.
    pub to_update: Vec<String>,
}

impl MoveRecord {
    fn file(app_data: &Path, root: &str) -> PathBuf {
        let name = format!("{:016x}.json", version(root.as_bytes()));
        app_data.join(RECORDS).join(name)
    }

    /// On the disk before the rename is.
    pub fn save(&self, app_data: &Path) -> io::Result<()> {
        let path = Self::file(app_data, &self.root);
        fs::create_dir_all(app_data.join(RECORDS))?;
        let name = path.file_name().unwrap_or_default().to_string_lossy();
        write_whole(&app_data.join(RECORDS), &name, self)
    }

    pub fn left(app_data: &Path, root: &str) -> Option<Self> {
        let bytes = read_patiently(&Self::file(app_data, root)).ok()?;
        serde_json::from_slice(&bytes).ok()
    }

    pub fn forget(app_data: &Path, root: &str) {
        let _ = fs::remove_file(Self::file(app_data, root));
    }
}
