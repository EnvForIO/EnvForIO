//! Links in the notes that are kept in the database, on ideas, papers and
//! tasks. Those in the notes folder are in `query.rs`.

use rusqlite::Connection;

use super::refs;
use crate::domain::notes::context::sentence;
use crate::domain::notes::links::find;
use crate::entity::note::{Mention, MentionIn};
use crate::errors::AppResult;

/// The notes with a reference (see `refs`) that `leads` to one thing: those
/// on ideas, then papers, then tasks, last changed first.
pub fn list(conn: &Connection, leads: impl Fn(&str) -> bool) -> AppResult<Vec<Mention>> {
    let mut mentions = Vec::new();
    for (place, sql) in [
        (
            MentionIn::Idea,
            "SELECT id, NULL, title, notes FROM ideas WHERE (instr(notes, '[[') > 0 OR instr(notes, '@') > 0)",
        ),
        (
            MentionIn::Paper,
            "SELECT id, NULL, title, notes FROM papers WHERE (instr(notes, '[[') > 0 OR instr(notes, '@') > 0)",
        ),
        (
            MentionIn::Task,
            "SELECT id, project_id, title, note FROM tasks WHERE (instr(note, '[[') > 0 OR instr(note, '@') > 0)",
        ),
    ] {
        let mut stmt = conn.prepare_cached(&format!("{sql} ORDER BY updated_at DESC, id DESC"))?;
        let mut rows = stmt.query([])?;
        while let Some(r) = rows.next()? {
            let text: String = r.get(3)?;
            let links = find(&text).links;
            let hits = links.iter().enumerate().filter(|(_, l)| leads(&refs::reference_of(l)));
            let sentences: Vec<_> = hits.map(|(i, _)| sentence(&text, &links, i)).collect();
            if !sentences.is_empty() {
                mentions.push(Mention {
                    place,
                    id: r.get(0)?,
                    project_id: r.get(1)?,
                    title: r.get(2)?,
                    sentences,
                });
            }
        }
    }
    Ok(mentions)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn every_kind_of_note_is_looked_through() {
        let conn = open_in_memory();
        conn.execute_batch(
            "INSERT INTO ideas (id, title, notes, created_at, updated_at) VALUES
                 (1, 'Small organs', 'First. It gives [[run:a-1|72.9]] now. More.', 'c', 'u'),
                 (2, 'Other', 'It gives [[run:a-2|70.1]] and `[[run:a-1|x]]`.', 'c', 'u');
             INSERT INTO papers (id, title, notes, created_at, updated_at) VALUES
                 (3, 'Teachers', 'Below [[run:a-1|ours]]', 'c', 'u');
             INSERT INTO tasks (id, title, note, created_at, updated_at) VALUES
                 (4, 'Redo', '[[run:a-1|ours]] with seed 2', 'c', 'u');",
        )
        .unwrap();
        let found = list(&conn, |target| target == "run:a-1").unwrap();
        let places: Vec<_> = found.iter().map(|m| (m.place, m.id)).collect();
        assert_eq!(
            places,
            [
                (MentionIn::Idea, 1),
                (MentionIn::Paper, 3),
                (MentionIn::Task, 4)
            ]
        );
        let said: String = found[0].sentences[0]
            .iter()
            .map(|p| p.text.as_str())
            .collect();
        assert_eq!(said, "It gives 72.9 now.");
    }
}
