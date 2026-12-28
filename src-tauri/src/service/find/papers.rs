//! Whose paper a sentence is of, from the copy of the Zotero library.

use std::ops::DerefMut;

use rusqlite::{params, Connection, OptionalExtension};

use crate::entity::found::{FoundGroup, FoundSentence, SentencePlace};
use crate::entity::job::JobIdea;
use crate::errors::AppResult;

/// What a paper is called and used for, from the copy of the library.
pub struct Papers<C> {
    db: C,
}

impl<C: DerefMut<Target = Connection>> Papers<C> {
    pub fn new(lock: &impl Fn() -> C) -> AppResult<Self> {
        Ok(Self { db: lock() })
    }

    /// Fills in the papers of what was found. One that is no longer in the
    /// library is left out.
    pub fn complete(&self, group: &mut FoundGroup) -> AppResult<()> {
        let mut kept = Vec::new();
        for mut found in std::mem::take(&mut group.best) {
            if let SentencePlace::Pdf { .. } = found.place {
                if !self.fill(&mut found)? {
                    group.total = group.total.saturating_sub(1);
                    continue;
                }
            }
            kept.push(found);
        }
        group.best = kept;
        Ok(())
    }

    fn fill(&self, found: &mut FoundSentence) -> AppResult<bool> {
        let key = found.title.clone();
        let mut stmt = self.db.prepare_cached(
            "SELECT title, authors, year, coalesce(work, key) FROM zotero_items WHERE key = ?1",
        )?;
        let row = stmt.query_row(params![key], |r| {
            Ok((r.get(0)?, r.get::<_, String>(1)?, r.get(2)?, r.get(3)?))
        });
        let Some((title, authors, year, work)) = row.optional()? else {
            return Ok(false);
        };
        let work: String = work;
        found.title = title;
        found.authors = authors.lines().map(str::to_string).collect();
        found.year = year;
        found.ideas = self
            .db
            .prepare_cached(
                "SELECT DISTINCT i.id, i.title FROM zotero_items z
                   JOIN papers p ON p.zotero_key = z.key
                   JOIN idea_papers ip ON ip.paper_id = p.id
                   JOIN ideas i ON i.id = ip.idea_id
                  WHERE z.work = ?1 ORDER BY i.title",
            )?
            .query_map(params![work], |r| {
                Ok(JobIdea {
                    id: r.get(0)?,
                    title: r.get(1)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        if !found.library.is_empty() {
            let sql = "SELECT name FROM zotero_libraries WHERE id = ?1";
            let name = self.db.query_row(sql, params![found.library], |r| r.get(0));
            found.library = name.optional()?.unwrap_or_default();
        }
        Ok(true)
    }
}
