//! What was chosen in the export dialog the last time: the format for all
//! notes, and for each note where its files went. Kept as one row of the
//! `settings` table, with the newest notes only.

use std::path::Path;

use rusqlite::Connection;
use serde::{Deserialize, Serialize};

use super::{ExportChoices, ExportFormat};
use crate::errors::AppResult;
use crate::service::settings::{get, put};

const KEY: &str = "note_export";
const MOST: usize = 200;

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    format: ExportFormat,
    only_text: bool,
    /// The note's file, and where it went without the extension. The last
    /// one is the newest.
    went: Vec<(String, String)>,
}

fn kept(conn: &Connection) -> AppResult<Kept> {
    let text = get(conn, KEY)?.unwrap_or_default();
    Ok(serde_json::from_str(&text).unwrap_or_default())
}

/// `note`: the file of the note; `documents`: where to begin.
pub fn load(conn: &Connection, note: &Path, documents: &Path) -> AppResult<ExportChoices> {
    let kept = kept(conn)?;
    let file = note.to_string_lossy();
    let own = kept.went.iter().find(|(from, _)| *from == file);
    let to = match own.filter(|(_, to)| Path::new(to).parent().is_some_and(Path::is_dir)) {
        Some((_, to)) => to.clone(),
        None => {
            // Where the last one went, under this note's name.
            let last = kept.went.last().map(|(_, to)| Path::new(to));
            let folder = last.and_then(Path::parent).filter(|folder| folder.is_dir());
            let name = note.file_stem().unwrap_or_default();
            let to = folder.unwrap_or(documents).join(name);
            to.to_string_lossy().into_owned()
        }
    };
    Ok(ExportChoices {
        format: kept.format,
        is_whole: !kept.only_text,
        to,
    })
}

pub fn save(conn: &Connection, note: &Path, choices: &ExportChoices) -> AppResult<()> {
    let mut kept = kept(conn)?;
    let note = note.to_string_lossy().into_owned();
    kept.format = choices.format;
    kept.only_text = !choices.is_whole;
    kept.went.retain(|(from, _)| *from != note);
    kept.went.push((note, choices.to.clone()));
    let old = kept.went.len().saturating_sub(MOST);
    kept.went.drain(..old);
    put(conn, KEY, &serde_json::to_string(&kept).unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn each_note_goes_where_it_went() {
        let conn = open_in_memory();
        let folder = tempfile::tempdir().unwrap();
        let (home, a) = (Path::new("/home"), Path::new("/n/A.md"));
        let first = load(&conn, a, home).unwrap();
        assert_eq!(first.to, home.join("A").to_string_lossy());
        assert!(first.is_whole);

        let to = folder.path().join("paper").to_string_lossy().into_owned();
        let chosen = ExportChoices {
            format: ExportFormat::Markdown,
            is_whole: false,
            to,
        };
        save(&conn, a, &chosen).unwrap();
        assert_eq!(load(&conn, a, home).unwrap(), chosen);
        // Another note begins in the same folder, under its own name.
        let other = load(&conn, Path::new("/n/B.md"), home).unwrap();
        assert_eq!(other.to, folder.path().join("B").to_string_lossy());
        assert_eq!(other.format, ExportFormat::Markdown);
        folder.close().unwrap();
        assert_eq!(
            load(&conn, a, home).unwrap().to,
            home.join("A").to_string_lossy()
        );
    }
}
