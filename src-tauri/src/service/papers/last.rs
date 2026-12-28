//! The paper whose reading notes the user stopped in.

use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use specta::Type;

use crate::domain::notes::last_words;
use crate::domain::use_times::WEEK;
use crate::errors::AppResult;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LastPaper {
    pub id: i64,
    pub zotero_key: Option<String>,
    pub title: String,
    pub at: i64,       // when they were written, Unix milliseconds
    pub words: String, // the last ones written
    pub mark: String,  // the notes before that place, to find it again
}

/// The notes written in last, if that was in the week before `began`; None
/// when others were written in since: the user has gone on already.
pub fn left(conn: &Connection, began: i64) -> AppResult<Option<LastPaper>> {
    let found = conn
        .query_row(
            "SELECT id, zotero_key, title, notes_at, notes, notes_last FROM papers
              WHERE notes_at IS NOT NULL ORDER BY notes_at DESC LIMIT 1",
            [],
            |r| {
                let paper = LastPaper {
                    id: r.get(0)?,
                    zotero_key: r.get(1)?,
                    title: r.get(2)?,
                    at: r.get(3)?,
                    words: String::new(),
                    mark: String::new(),
                };
                Ok((paper, r.get::<_, String>(4)?, r.get::<_, String>(5)?))
            },
        )
        .optional()?;
    let is_recent = |at: i64| at < began && at >= began - WEEK;
    Ok(found
        .filter(|(paper, ..)| is_recent(paper.at))
        .and_then(|(paper, notes, mark)| {
            let left = last_words::left(&notes, &mark)?;
            Some(LastPaper {
                words: left.words,
                mark: left.mark,
                ..paper
            })
        }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::domain::paper_ref::PaperMeta;
    use crate::service::papers::mutation::{insert, update, PaperUpdate};
    use rusqlite::params;

    #[test]
    fn the_notes_written_in_last_and_only_a_change_of_the_notes() {
        let conn = open_in_memory();
        let write = |title: &str, notes: &str, at: i64| {
            let meta = PaperMeta {
                title: title.into(),
                ..PaperMeta::default()
            };
            let paper = insert(&conn, &meta).unwrap();
            let page = PaperUpdate {
                title: title.into(),
                authors: Vec::new(),
                year: None,
                venue: String::new(),
                status: None,
                notes: notes.into(),
            };
            update(&conn, paper.id, &page).unwrap();
            let aged = "UPDATE papers SET notes_at = ?2 WHERE id = ?1 AND notes_at IS NOT NULL";
            conn.execute(aged, params![paper.id, at]).unwrap();
        };
        write("Teacher", "Compare with ours", 1_000);
        write("Seeds", "Same as in our seed 2", 2_000);
        write("Only added", "", 3_000);

        let found = left(&conn, 9_000).unwrap().unwrap();
        assert_eq!((found.title.as_str(), found.at), ("Seeds", 2_000));
        assert_eq!(found.words, "Same as in our seed 2");
        assert_eq!(left(&conn, 1_500).unwrap(), None); // gone on since
        assert_eq!(left(&conn, 2_001 + WEEK).unwrap(), None);
    }
}
