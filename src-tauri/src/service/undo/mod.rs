//! Undo for task changes, and for deleting tasks, ideas and their parts,
//! papers and modules.
//!
//! A change to tasks is remembered as what it changed (`edited`), a deletion
//! as the rows it took (`removed`). The list lives in memory and holds the
//! last 50 changes.
//!
//! Notable rules:
//! - undo never deletes or overwrites what came after the change; where it
//!   would have to, it fails and says why
//! - a change leaves the list only once undoing it is saved. One that failed
//!   stays, and the next undo goes on with the change before it; when only
//!   failed ones are left, they get another try

pub mod edited;
pub mod removed;
mod rows;

use rusqlite::Connection;

use self::edited::Edited;
use self::removed::{collect, Removed, Restored};
use self::rows::references;
use crate::errors::{AppError, AppResult};
use crate::service::timer;

const LIMIT: usize = 50;

#[derive(Debug, Clone)]
struct Change {
    id: i64,
    label: String,
    did: Did,
    failed: bool, // undoing it did not work
}

#[derive(Debug, Clone)]
enum Did {
    Edited(Edited),
    Removed(Removed),
}

#[derive(Debug, Default)]
pub struct UndoStack {
    changes: Vec<Change>, // oldest first
    last_id: i64,
}

// ---------------------------------------------------------------------------
// Recording

impl UndoStack {
    /// Runs `change`, which edits the tasks `ids` or adds new ones, and
    /// remembers what it did.
    pub fn change<T>(
        &mut self,
        conn: &mut Connection,
        label: &str,
        ids: &[i64],
        change: impl FnOnce(&mut Connection) -> AppResult<T>,
    ) -> AppResult<T> {
        let before = edited::before(conn, ids)?;
        let result = change(conn);
        // Also after an error: some changes are several writes, and what was
        // written before it can be undone.
        match before.compare(conn) {
            Ok(Some(edited)) => {
                self.push(label, Did::Edited(edited));
            }
            Ok(None) => {}
            Err(e) => log::error!("no undo for {label}: {e}"),
        }
        result
    }

    /// Runs `remove`, which deletes the row `id` of `table`, and remembers
    /// all that went with it. Returns the change's id.
    pub fn remove(
        &mut self,
        conn: &mut Connection,
        label: &str,
        table: &str,
        id: i64,
        remove: impl FnOnce(&Connection) -> AppResult<()>,
    ) -> AppResult<i64> {
        let tx = conn.transaction()?;
        let mut removed = collect(&tx, table, id)?;
        if removed.is_timed() {
            // Back later, a running timer would count the time in between,
            // or be the second one running.
            timer::stop(&tx)?;
            removed = collect(&tx, table, id)?;
        }
        remove(&tx)?;
        tx.commit()?;
        Ok(self.push(label, Did::Removed(removed)))
    }

    fn push(&mut self, label: &str, did: Did) -> i64 {
        self.last_id += 1; // also after `clear`: an old toast finds nothing
        self.changes.push(Change {
            id: self.last_id,
            label: label.into(),
            did,
            failed: false,
        });
        if self.changes.len() > LIMIT {
            self.changes.remove(0);
        }
        self.last_id
    }

    /// Forget everything: the rows it knows are not these any more.
    pub fn clear(&mut self) {
        self.changes.clear();
    }
}

// ---------------------------------------------------------------------------
// Undoing

impl UndoStack {
    /// The id of the most recent change.
    pub fn latest(&self) -> Option<i64> {
        self.changes.last().map(|c| c.id)
    }

    /// Undoes the most recent change; returns its label, None if there is none.
    pub fn undo(&mut self, conn: &mut Connection) -> AppResult<Option<String>> {
        if self.changes.iter().all(|c| c.failed) {
            for change in &mut self.changes {
                change.failed = false;
            }
        }
        let Some(i) = self.changes.iter().rposition(|c| !c.failed) else {
            return Ok(None);
        };
        let result = self.undo_at(conn, i);
        if result.is_err() {
            self.changes[i].failed = true;
        }
        result.map(Some)
    }

    /// Undoes the change `id`, whatever came after it.
    pub fn undo_one(&mut self, conn: &mut Connection, id: i64) -> AppResult<String> {
        let Some(i) = self.changes.iter().position(|c| c.id == id) else {
            return Err(AppError::invalid(
                "it is undone already, or too long ago to undo",
            ));
        };
        self.undo_at(conn, i)
    }

    fn undo_at(&mut self, conn: &mut Connection, i: usize) -> AppResult<String> {
        let label = self.changes[i].label.clone();
        let (restored, references) = self.put_back(conn, i).map_err(|e| match e {
            AppError::Invalid { message } => AppError::invalid(format!("{label} ({message})")),
            other => other,
        })?;
        self.changes.remove(i);
        let new_ids = &restored.new_ids;
        // Older changes know the rows by their old ids. Later ones do not
        // know them: they were gone by then.
        for older in &mut self.changes[..i] {
            match &mut older.did {
                Did::Edited(edited) => edited.renumber(&references, new_ids),
                Did::Removed(removed) => removed.renumber(&references, new_ids),
            }
        }
        if restored.without.is_empty() {
            return Ok(label);
        }
        let without = restored.without.join(" and ");
        Ok(format!(
            "{label} (without its {without}, another one has it now)"
        ))
    }

    fn put_back(
        &self,
        conn: &mut Connection,
        i: usize,
    ) -> AppResult<(Restored, Vec<rows::Reference>)> {
        let tx = conn.transaction()?;
        let restored = match &self.changes[i].did {
            Did::Edited(edited) => {
                edited.undo(&tx)?;
                Restored::default()
            }
            Did::Removed(removed) => {
                // One that failed may never come back: do without it.
                for later in self.changes[i + 1..].iter().filter(|c| !c.failed) {
                    if matches!(&later.did, Did::Removed(other) if removed.needs(other)) {
                        let first = &later.label;
                        return Err(AppError::invalid(format!(
                            "undo \"{first}\" first, they belong together"
                        )));
                    }
                }
                removed.restore(&tx)?
            }
        };
        let references = references(&tx)?;
        tx.commit()?;
        Ok((restored, references))
    }
}

#[cfg(test)]
mod tests;
