//! Undo for changes to tasks, projects and submissions, and for deleting
//! those, plans for a next venue, ideas and their parts, papers and modules.
//!
//! A change is remembered as what it changed (`edited`), a deletion as the
//! rows it took (`removed`). The list lives in memory and holds the last 50
//! changes. Undoing one gives its opposite, kept in a list beside it: that is
//! what Redo undoes.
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
use serde::Serialize;
use specta::Type;

use self::edited::Edited;
use self::removed::{collect_all, delete_again, Removed};
use self::rows::{references, Key, NewIds, Reference};
use crate::errors::{AppError, AppResult};
use crate::service::timer;

const LIMIT: usize = 50;

#[derive(Debug, Clone)]
struct Change {
    id: i64,
    label: String,
    did: Vec<Did>,
    failed: bool, // undoing it did not work
}

#[derive(Debug, Clone)]
enum Did {
    Edited(Edited),
    Removed(Removed),
    Restored(Vec<Key>), // rows put back by an undo
}

/// What became of what the change was about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum UndoOutcome {
    Changed,
    Gone, // added by the change, or deleted again
    Back,
}

/// What an undo did, for its message.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Undone {
    pub what: String, // the change's label: "Delete task"
    pub outcome: UndoOutcome,
    pub titles: Vec<String>, // what it was about
    pub note: Option<String>,
    pub is_redo: bool,
    pub undid: i64, // the change that was undone: a message that offers it can go
    pub back: i64,  // the change to undo for the opposite: Redo, or Undo after that
}

#[derive(Debug, Default)]
pub struct UndoStack {
    changes: Vec<Change>, // oldest first
    undone: Vec<Change>,  // the opposites of those undone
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
        self.change_rows(conn, label, ids, &[], change)
    }

    /// `change`, which also edits these rows of other tables: (table, id).
    pub fn change_rows<T>(
        &mut self,
        conn: &mut Connection,
        label: &str,
        ids: &[i64],
        rows: &[(&str, i64)],
        change: impl FnOnce(&mut Connection) -> AppResult<T>,
    ) -> AppResult<T> {
        let before = edited::before(conn, ids, rows)?;
        let result = change(conn);
        // Also after an error: some changes are several writes, and what was
        // written before it can be undone.
        match before.compare(conn) {
            Ok((edited, gone)) => {
                let gone = gone.into_iter().map(Did::Removed);
                let did: Vec<Did> = gone.chain(edited.map(Did::Edited)).collect();
                if !did.is_empty() {
                    self.push(label, did);
                }
            }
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
        self.remove_all(conn, label, table, &[id], remove)
    }

    /// The same for several rows of one table: one undo brings all back.
    pub fn remove_all(
        &mut self,
        conn: &mut Connection,
        label: &str,
        table: &str,
        ids: &[i64],
        remove: impl FnOnce(&Connection) -> AppResult<()>,
    ) -> AppResult<i64> {
        self.remove_parts(conn, label, &[(table, ids)], remove)
    }

    /// The same for rows of several tables. None may go with another's.
    pub fn remove_parts(
        &mut self,
        conn: &mut Connection,
        label: &str,
        parts: &[(&str, &[i64])],
        remove: impl FnOnce(&Connection) -> AppResult<()>,
    ) -> AppResult<i64> {
        let tx = conn.transaction()?;
        let collect = || -> AppResult<Vec<Removed>> {
            let parts = parts.iter().filter(|(_, ids)| !ids.is_empty());
            parts
                .map(|(table, ids)| collect_all(&tx, table, ids))
                .collect()
        };
        let mut removed = collect()?;
        if removed.iter().any(Removed::is_timed) {
            // Back later, a running timer would count the time in between,
            // or be the second one running.
            timer::stop(&tx)?;
            removed = collect()?;
        }
        remove(&tx)?;
        tx.commit()?;
        Ok(self.push(label, removed.into_iter().map(Did::Removed).collect()))
    }

    fn push(&mut self, label: &str, did: Vec<Did>) -> i64 {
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
        self.undone.clear();
    }
}

// ---------------------------------------------------------------------------
// Undoing

/// What putting a change back did, before it is told.
struct PutBack {
    opposite: Vec<Did>,
    outcome: UndoOutcome,
    titles: Vec<String>,
    new_ids: NewIds,
    without: Vec<&'static str>,
    references: Vec<Reference>,
}

impl UndoStack {
    /// The id of the most recent change.
    pub fn latest(&self) -> Option<i64> {
        self.changes.last().map(|c| c.id)
    }

    /// Undoes the most recent change; None if there is none.
    pub fn undo(&mut self, conn: &mut Connection) -> AppResult<Option<Undone>> {
        if self.changes.iter().all(|c| c.failed) {
            for change in &mut self.changes {
                change.failed = false;
            }
        }
        let Some(i) = self.changes.iter().rposition(|c| !c.failed) else {
            return Ok(None);
        };
        let id = self.changes[i].id;
        let result = self.undo_one(conn, id);
        if result.is_err() {
            self.changes[i].failed = true;
        }
        result.map(Some)
    }

    /// Undoes the change `id`, whatever came after it, or one that was undone
    /// (`Undone::back`), which does it again.
    pub fn undo_one(&mut self, conn: &mut Connection, id: i64) -> AppResult<Undone> {
        let known = self.changes.iter().chain(&self.undone);
        let Some(change) = known.into_iter().find(|c| c.id == id).cloned() else {
            return Err(AppError::invalid("it is already undone, or too long ago"));
        };
        let is_redo = self.undone.iter().any(|c| c.id == id);
        let label = change.label.clone();
        let done = self.put_back(conn, &change).map_err(|e| match e {
            AppError::Invalid { message } => AppError::invalid(format!("{label} ({message})")),
            other => other,
        })?;
        self.changes.retain(|c| c.id != id);
        self.undone.retain(|c| c.id != id);
        // Older changes know the rows by their old ids. Later ones do not
        // know them: they were gone by then.
        for older in self.changes.iter_mut().chain(&mut self.undone) {
            if older.id < id {
                older.renumber(&done.references, &done.new_ids);
            }
        }
        self.last_id += 1;
        let list = if is_redo {
            &mut self.changes
        } else {
            &mut self.undone
        };
        list.push(Change {
            id: self.last_id,
            label: label.clone(),
            did: done.opposite,
            failed: false,
        });
        if list.len() > LIMIT {
            list.remove(0);
        }
        let without = done.without.join(" and ");
        Ok(Undone {
            what: label,
            outcome: done.outcome,
            titles: done.titles,
            note: (!without.is_empty())
                .then(|| format!("Without its {without}, another one has it now.")),
            is_redo,
            undid: id,
            back: self.last_id,
        })
    }

    fn put_back(&self, conn: &mut Connection, change: &Change) -> AppResult<PutBack> {
        let tx = conn.transaction()?;
        let mut done = PutBack {
            opposite: Vec::new(),
            outcome: UndoOutcome::Changed,
            titles: Vec::new(),
            new_ids: NewIds::new(),
            without: Vec::new(),
            references: Vec::new(),
        };
        let restored = change.did.iter().filter_map(|did| match did {
            Did::Restored(roots) => Some(roots.as_slice()),
            _ => None,
        });
        let mut came_back = Vec::new(); // titles
        let mut restored: Vec<&[Key]> = restored.collect(); // deleted together
                                                            // Rows come back before the edits that refer to them, and go after the
                                                            // edits that let go of them.
        let mut did: Vec<&Did> = change.did.iter().collect();
        did.sort_by_key(|did| match did {
            Did::Removed(_) => 0,
            Did::Edited(_) => 1,
            Did::Restored(_) => 2,
        });
        for did in did {
            match did {
                Did::Edited(edited) => {
                    // It may refer to rows that came back under other ids.
                    let mut edited = edited.clone();
                    edited.renumber(&references(&tx)?, &done.new_ids);
                    let (back, removed) = edited.undo(&tx)?;
                    let is_alone = change.did.len() == 1;
                    if back.is_empty() && removed.is_empty() && is_alone {
                        return Err(AppError::invalid("it has been changed or deleted since"));
                    }
                    if !back.is_empty() {
                        done.titles.extend(back.titles(&tx)?);
                    } else if !removed.is_empty() {
                        done.outcome = UndoOutcome::Gone;
                        done.titles.extend(removed.iter().flat_map(Removed::titles));
                    }
                    done.opposite.extend(removed.into_iter().map(Did::Removed));
                    if !back.is_empty() {
                        done.opposite.push(Did::Edited(back));
                    }
                }
                Did::Removed(removed) => {
                    self.check_order(change, removed)?;
                    // The parts put back before it may have other ids now.
                    let mut removed = removed.clone();
                    removed.renumber(&references(&tx)?, &done.new_ids);
                    let restored = removed.restore(&tx)?;
                    done.opposite
                        .push(Did::Restored(removed.roots_as(&restored.new_ids)));
                    came_back.extend(removed.titles());
                    done.new_ids.extend(restored.new_ids);
                    done.without.extend(restored.without);
                }
                Did::Restored(_) if restored.is_empty() => {} // with the first
                Did::Restored(_) => {
                    // Among edits, they are only a part of the change.
                    let is_whole = done.titles.is_empty();
                    for removed in delete_again(&tx, &std::mem::take(&mut restored))? {
                        if is_whole {
                            done.outcome = UndoOutcome::Gone;
                            done.titles.extend(removed.titles());
                        }
                        done.opposite.push(Did::Removed(removed));
                    }
                }
            }
        }
        // Among edits, they are only a part of the change.
        if done.titles.is_empty() && !came_back.is_empty() {
            done.outcome = UndoOutcome::Back;
            done.titles = came_back;
        }
        done.references = references(&tx)?;
        tx.commit()?;
        Ok(done)
    }

    /// Not before a later deletion of something it is connected to.
    fn check_order(&self, change: &Change, removed: &Removed) -> AppResult<()> {
        // One that failed may never come back: do without it.
        for later in self
            .changes
            .iter()
            .filter(|c| c.id > change.id && !c.failed)
        {
            let needs = |did: &Did| matches!(did, Did::Removed(other) if removed.needs(other));
            if later.did.iter().any(needs) {
                let first = &later.label;
                return Err(AppError::invalid(format!(
                    "undo \"{first}\" first, they belong together"
                )));
            }
        }
        Ok(())
    }
}

impl Change {
    fn renumber(&mut self, references: &[Reference], new_ids: &NewIds) {
        for did in &mut self.did {
            match did {
                Did::Edited(edited) => edited.renumber(references, new_ids),
                Did::Removed(removed) => removed.renumber(references, new_ids),
                Did::Restored(roots) => {
                    for key in roots {
                        rows::renumber(&mut key.id, &key.table, new_ids);
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests;
