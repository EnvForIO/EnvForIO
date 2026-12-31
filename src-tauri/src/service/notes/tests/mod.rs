//! The notes service on real folders in the temp directory.

mod arrange;
mod editing;
mod graph;
mod hammer;
mod harm;
mod left;
mod links;
mod random;
mod schedules;
mod several;
mod speed;
mod tagged;
mod todo_line;
mod unaware;

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;
use std::time::Duration;

use super::*;

/// A notes folder and an app data folder, gone when dropped.
pub struct Bench {
    folder: tempfile::TempDir,
    pub data: tempfile::TempDir,
    pub notes: Notes,
}

fn delete(path: &Path) -> Result<(), String> {
    let removed = match path.is_dir() {
        true => fs::remove_dir_all(path),
        false => fs::remove_file(path),
    };
    removed.map_err(|e| e.to_string())
}

impl Bench {
    pub fn new(files: &[(&str, &str)]) -> Self {
        let bench = Self::closed(files);
        bench
            .notes
            .use_folder(&bench.root().to_string_lossy())
            .unwrap();
        bench.notes.look();
        bench
    }

    /// Without a folder in use.
    pub fn closed(files: &[(&str, &str)]) -> Self {
        let data = tempfile::tempdir().unwrap();
        let bench = Self {
            folder: tempfile::tempdir().unwrap(),
            notes: Notes::new(data.path().into(), delete, |_| {}),
            data,
        };
        for (path, text) in files {
            bench.put(path, text.as_bytes());
        }
        bench
    }

    /// As after the program ended without a chance to do anything.
    pub fn crash(&mut self) {
        self.notes = Notes::new(self.data.path().into(), delete, |_| {});
        self.notes.look();
    }

    pub fn shown(&self) -> String {
        files::shown(&self.root().canonicalize().unwrap())
    }

    pub fn root(&self) -> &Path {
        self.folder.path()
    }

    /// Writes a file as another program would.
    pub fn put(&self, path: &str, bytes: &[u8]) {
        let full = self.root().join(path);
        fs::create_dir_all(full.parent().unwrap()).unwrap();
        fs::write(full, bytes).unwrap();
    }

    pub fn read(&self, path: &str) -> String {
        fs::read_to_string(self.root().join(path)).unwrap()
    }

    /// Opens a note, types and lets the typing rest.
    pub fn type_in(&self, path: &str, text: &str) -> u32 {
        let open = self.notes.open(path).unwrap();
        self.notes.edit(open.session, text.into()).unwrap();
        self.rest();
        open.session
    }

    /// Looks for what other programs did.
    pub fn look(&self) {
        self.notes.look();
    }

    pub fn rest(&self) {
        self.notes
            .save_due(Instant::now() + Duration::from_secs(60));
    }

    /// Every file, hidden ones too.
    pub fn files(&self) -> BTreeMap<String, Vec<u8>> {
        let mut files = BTreeMap::new();
        let mut waiting = vec![self.root().to_path_buf()];
        while let Some(folder) = waiting.pop() {
            for entry in fs::read_dir(folder).unwrap() {
                let path = entry.unwrap().path();
                if path.is_dir() {
                    waiting.push(path);
                    continue;
                }
                let name = path.strip_prefix(self.root()).unwrap();
                let name = name.to_string_lossy().replace('\\', "/");
                files.insert(name, fs::read(&path).unwrap());
            }
        }
        files
    }
}
