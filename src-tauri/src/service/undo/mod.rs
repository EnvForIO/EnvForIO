//! Undo for changes to tasks, projects and submissions, and for deleting
//! those, plans for a next venue, ideas and their parts, papers and modules.
//!
//! A change is remembered as what it changed (`edited`), a deletion as the
//! rows it took (`removed`). The list lives in memory and holds the last 50
//! changes. Undoing one gives its opposite, kept in a list beside it: that is
//! what Redo undoes.
//!
//! A change can have a line of a note in it (`LineEdit`): the to-dos of the
//! notes. Those are put back by `service::note_todos::undo`, as the notes must
//! not be asked while the database is held; here the change only keeps it.
//!
//! Notable rules:
//! - undo never deletes or overwrites what came after the change; where it
//!   would have to, it fails and says why
//! - a change leaves the list only once undoing it is saved. One that failed
//!   stays, and the next undo goes on with the change before it; when only
//!   failed ones are left, they get another try

pub mod edited;
mod refusals;
pub mod removed;
mod rows;

use rusqlite::types::Value;
use rusqlite::Connection;
use serde::Serialize;
use specta::Type;

use self::edited::Edited;
use self::refusals::check_plan;
use self::removed::{collect_all, delete_again, Removed};
use self::rows::{references, Key, NewIds, Reference, Row};
use crate::domain::notes::note_name;
use crate::domain::notes::todos::title_of;
use crate::errors::{AppError, AppResult, Said};
use crate::service::notes::LineEdit;
use crate::service::submissions::plan;
use crate::service::{ideas, timer};

const LIMIT: usize = 50;

#[derive(Debug, Clone)]
struct Change {
    id: i64,
    label: String,
    did: Vec<Did>,
    line: Option<LineEdit>, // of a note
    failed: bool,           // undoing it did not work
}

#[derive(Debug, Clone)]
enum Did {
    Edited(Edited),
    Removed(Removed),
    /// Rows put back by an undo, and what the user knows them by.
    Restored(Vec<Key>, Vec<String>),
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
    pub note: Option<Said>,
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
        self.remove_moving(conn, label, parts, (&[], &[]), remove)
    }

    /// `remove_parts`, which also changes these tasks and rows of other tables,
    /// that stay.
    pub fn remove_moving(
        &mut self,
        conn: &mut Connection,
        label: &str,
        parts: &[(&str, &[i64])],
        (tasks, rows): (&[i64], &[(&str, i64)]),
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
        let before = edited::before(&tx, tasks, rows)?;
        remove(&tx)?;
        let (edited, _) = before.compare(&tx)?;
        tx.commit()?;
        let removed = removed.into_iter().map(Did::Removed);
        Ok(self.push(label, removed.chain(edited.map(Did::Edited)).collect()))
    }

    /// A line of a note was changed, and nothing else.
    pub fn line_changed(&mut self, label: &str, line: LineEdit) -> i64 {
        self.push(label, Vec::new());
        self.with_line(line)
    }

    /// The last change also changed this line. Returns its id.
    pub fn with_line(&mut self, line: LineEdit) -> i64 {
        if let Some(change) = self.changes.last_mut() {
            change.line = Some(line);
        }
        self.last_id
    }

    fn push(&mut self, label: &str, did: Vec<Did>) -> i64 {
        self.last_id += 1; // also after `clear`: an old toast finds nothing
        self.changes.push(Change {
            id: self.last_id,
            label: label.into(),
            did,
            line: None,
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

    /// The change to undo next; None if there is none.
    pub fn next(&mut self) -> Option<i64> {
        if self.changes.iter().all(|c| c.failed) {
            for change in &mut self.changes {
                change.failed = false;
            }
        }
        let next = self.changes.iter().rfind(|c| !c.failed);
        next.map(|change| change.id)
    }

    /// Undoing it did not work: the next one is the one before it.
    pub fn failed(&mut self, id: i64) {
        if let Some(change) = self.changes.iter_mut().find(|c| c.id == id) {
            change.failed = true;
        }
    }

    /// Undoes the most recent change; None if there is none.
    #[cfg(test)]
    pub fn undo(&mut self, conn: &mut Connection) -> AppResult<Option<Undone>> {
        let Some(id) = self.next() else {
            return Ok(None);
        };
        let result = self.undo_one(conn, id);
        if result.is_err() {
            self.failed(id);
        }
        result.map(Some)
    }

    /// The line of a note that the change has, if any.
    pub fn line_of(&self, id: i64) -> Option<LineEdit> {
        let mut known = self.changes.iter().chain(&self.undone);
        known.find(|c| c.id == id)?.line.clone()
    }

    #[cfg(test)]
    pub fn undo_one(&mut self, conn: &mut Connection, id: i64) -> AppResult<Undone> {
        self.undo_with_line(conn, id, None)
    }

    /// Undoes the change `id`, whatever came after it, or one that was undone
    /// (`Undone::back`), which does it again. `line`: what put its line back.
    pub fn undo_with_line(
        &mut self,
        conn: &mut Connection,
        id: i64,
        line: Option<LineEdit>,
    ) -> AppResult<Undone> {
        let known = self.changes.iter().chain(&self.undone);
        let Some(change) = known.into_iter().find(|c| c.id == id).cloned() else {
            return Err(AppError::refused("error.undo.tooLate"));
        };
        let is_redo = self.undone.iter().any(|c| c.id == id);
        let label = change.label.clone();
        let done = self.put_back(conn, &change).map_err(|e| match e {
            AppError::Refused { said } => {
                let of = Said::new("error.undo.of").with_words("why", said);
                refusals::naming(of, "what", &label).into()
            }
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
            line: line.clone(),
            failed: false,
        });
        if list.len() > LIMIT {
            list.remove(0);
        }
        let without = done.without.iter().map(|name| Said::from(*name));
        let without = without.reduce(|all, name| {
            Said::new("undone.and")
                .with_words("one", all)
                .with_words("other", name)
        });
        let mut note = without.map(|what| Said::new("undone.without").with_words("what", what));
        let mut titles = done.titles;
        if let Some(line) = line {
            match titles.is_empty() {
                true => titles.push(title_of(&line.now.words)),
                // The task is told, so the line has to be, too.
                false => {
                    note = Some(Said::new("undone.line").with("note", note_name(&line.path)));
                }
            }
        }
        Ok(Undone {
            what: label,
            outcome: done.outcome,
            titles,
            note,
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
            Did::Restored(roots, _) => Some(roots.as_slice()),
            _ => None,
        });
        check_plan(&tx, change)?;
        let ideas = ideas_of_plans(&tx, change)?;
        // Told by the paper that comes back or goes, not by what follows it.
        let of_paper = change.did.iter().any(|did| match did {
            Did::Removed(removed) => {
                let mut roots = removed.rows.iter().take(1);
                roots.any(|row| row.table == "submissions")
            }
            Did::Restored(roots, _) => roots.iter().any(|key| key.table == "submissions"),
            Did::Edited(_) => false,
        });
        // A step has no name: it is told by its paper's.
        let paper = paper_of_step(&tx, change)?;
        let mut came_back = Vec::new(); // titles
        let mut restored: Vec<&[Key]> = restored.collect(); // deleted together
                                                            // Rows come back before the edits that refer to them, and go after the
                                                            // edits that let go of them.
        let mut did: Vec<&Did> = change.did.iter().collect();
        did.sort_by_key(|did| match did {
            Did::Removed(_) => 0,
            Did::Edited(_) => 1,
            Did::Restored(..) => 2,
        });
        for did in did {
            match did {
                Did::Edited(edited) => {
                    // It may refer to rows that came back under other ids.
                    let mut edited = edited.clone();
                    let references = references(&tx)?;
                    edited.renumber(&references, &done.new_ids);
                    self.check_there(&tx, &mut edited, &references)?;
                    let (back, removed) = edited.undo(&tx)?;
                    let is_alone = change.did.len() == 1;
                    if back.is_empty() && removed.is_empty() && is_alone {
                        return Err(AppError::refused("error.undo.changed"));
                    }
                    if of_paper {
                        // Its idea only went along.
                    } else if !back.is_empty() {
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
                    self.check_conference(&tx, removed)?;
                    // The parts put back before it may have other ids now.
                    let mut removed = removed.clone();
                    removed.renumber(&references(&tx)?, &done.new_ids);
                    let restored = removed.restore(&tx)?;
                    done.opposite.push(Did::Restored(
                        removed.roots_as(&restored.new_ids),
                        removed.titles(),
                    ));
                    came_back.extend(removed.titles());
                    done.new_ids.extend(restored.new_ids);
                    done.without.extend(restored.without);
                }
                Did::Restored(..) if restored.is_empty() => {} // with the first
                Did::Restored(_, titles) => {
                    // Among edits, they are only a part of the change.
                    let is_whole = done.titles.is_empty();
                    for removed in delete_again(&tx, &std::mem::take(&mut restored), titles)? {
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
        if let Some(paper) = paper {
            done.titles = vec![paper];
        }
        for (idea, was_held, was_in) in ideas {
            // One that is gone came back under another id, or not at all.
            if rows::read(&tx, "ideas", idea)?.is_none() {
                continue;
            }
            match was_held {
                Some(was_held) => plan::settle(&tx, idea, was_held)?,
                // Back with its project, though its plan was undone meanwhile.
                None if !plan::is_where_held(&tx, idea)? => {
                    ideas::mutation::move_to(&tx, idea, was_in)?;
                }
                None => {}
            }
        }
        done.references = references(&tx)?;
        tx.commit()?;
        Ok(done)
    }
}

/// An idea; whether a plan holds it now, None for one that only its project's
/// deletion took out of that; and the project it is in now.
type OfPlan = (i64, Option<bool>, Option<i64>);

/// The ideas that undoing the change can move, or whose plans it changes.
fn ideas_of_plans(tx: &Connection, change: &Change) -> AppResult<Vec<OfPlan>> {
    let mut ideas = Vec::new();
    let mut of_projects = Vec::new();
    for did in &change.did {
        match did {
            Did::Edited(edited) => ideas.extend(edited.ideas()),
            Did::Removed(removed) => {
                ideas.extend(removed.rows.iter().filter_map(Row::idea_of_step));
                of_projects.extend(removed.held_ideas());
            }
            Did::Restored(roots, _) => {
                // Steps, or papers with theirs.
                for key in roots {
                    for row in removed::collect(tx, &key.table, key.id)?.rows {
                        ideas.extend(row.idea_of_step());
                    }
                }
            }
        }
    }
    ideas.sort_unstable();
    ideas.dedup();
    of_projects.retain(|idea| !ideas.contains(idea));
    let mut found = Vec::new();
    for idea in ideas {
        let is_held = plan::is_held(tx, idea)?;
        found.push((idea, Some(is_held), plan::project_of(tx, idea)?));
    }
    for idea in of_projects {
        found.push((idea, None, plan::project_of(tx, idea)?));
    }
    Ok(found)
}

/// The paper whose history a change took a step out of, or put one back into.
fn paper_of_step(tx: &Connection, change: &Change) -> AppResult<Option<String>> {
    for did in &change.did {
        let key = match did {
            Did::Removed(removed) => removed.rows.first().map(Row::key),
            Did::Restored(roots, _) => roots.first().cloned(),
            Did::Edited(_) => None,
        };
        let Some(key) = key.filter(|key| key.table == "submission_events") else {
            continue;
        };
        let of = match did {
            Did::Removed(removed) => removed.rows[0].get("submission_id").cloned(),
            _ => rows::find(tx, &key)?.and_then(|row| row.get("submission_id").cloned()),
        };
        if let Some(Value::Integer(id)) = of {
            return Ok(rows::read(tx, "submissions", id)?.and_then(|row| row.title()));
        }
    }
    Ok(None)
}

impl Change {
    fn renumber(&mut self, references: &[Reference], new_ids: &NewIds) {
        for did in &mut self.did {
            match did {
                Did::Edited(edited) => edited.renumber(references, new_ids),
                Did::Removed(removed) => removed.renumber(references, new_ids),
                Did::Restored(roots, _) => {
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
