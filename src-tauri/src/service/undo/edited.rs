//! What a change did to tasks: the columns it changed and the tasks it added.
//!
//! Undo puts back only those columns, and only where they still hold what
//! the change wrote. All else stays: later subtasks, timer sessions, and
//! what was changed since in a way undo does not record. The timer is not
//! part of it either: undoing "Complete task" reopens the task, but the
//! time it recorded was worked.

use rusqlite::types::Value;
use rusqlite::{params, params_from_iter, Connection};

use super::removed::{collect, Removed};
use super::rows::{find, read, renumber, Key, NewIds, Reference, Row};
use crate::errors::{AppError, AppResult};

/// Set by every write, so a difference here is no change of its own.
const TOUCHED: &str = "updated_at";
/// The timer's, see above.
const TIMED: &str = "actual_minutes";

#[derive(Debug, Clone)]
struct Edit {
    task: Key,
    columns: Vec<(String, Value, Value)>, // name, before, after
}

#[derive(Debug, Clone)]
pub struct Edited {
    edits: Vec<Edit>,
    added: Vec<Removed>, // as they were right after
}

/// The tasks a change is about to touch.
pub struct Before {
    tasks: Vec<Row>,
    last_id: i64,
}

fn ids(conn: &Connection, sql: &str, id: i64) -> AppResult<Vec<i64>> {
    let mut stmt = conn.prepare(sql)?;
    let ids = stmt.query_map(params![id], |r| r.get(0))?;
    Ok(ids.collect::<Result<_, _>>()?)
}

/// Reads tasks `of` and their subtasks, which finishing a task changes too.
pub fn before(conn: &Connection, of: &[i64]) -> AppResult<Before> {
    let mut tasks: Vec<Row> = Vec::new();
    for id in of {
        for id in ids(
            conn,
            "SELECT id FROM tasks WHERE id = ?1 OR parent_id = ?1",
            *id,
        )? {
            if !tasks.iter().any(|t| t.id == id) {
                tasks.extend(read(conn, "tasks", id)?);
            }
        }
    }
    let last_id = conn.query_row("SELECT coalesce(max(id), 0) FROM tasks", [], |r| r.get(0))?;
    Ok(Before { tasks, last_id })
}

impl Before {
    /// What has changed since; None if nothing worth an undo.
    pub fn compare(self, conn: &Connection) -> AppResult<Option<Edited>> {
        let mut edits = Vec::new();
        for old in self.tasks {
            let Some(new) = find(conn, &old.key())? else {
                continue;
            };
            let task = old.key();
            let columns: Vec<_> = old
                .columns
                .into_iter()
                .zip(old.values.into_iter().zip(new.values))
                .filter(|(name, (old, new))| old != new && name != TIMED)
                .map(|(name, (old, new))| (name, old, new))
                .collect();
            if columns.iter().any(|(name, _, _)| name != TOUCHED) {
                edits.push(Edit { task, columns });
            }
        }
        // New ids are always higher than those in use.
        let mut added = Vec::new();
        for id in ids(conn, "SELECT id FROM tasks WHERE id > ?1", self.last_id)? {
            added.push(collect(conn, "tasks", id)?);
        }
        let nothing = edits.is_empty() && added.is_empty();
        Ok((!nothing).then_some(Edited { edits, added }))
    }
}

/// Is a task still as it was when added? Its place in a list and its last
/// change do not matter; a subtask, a timer session or an edit does.
fn as_added(then: &Removed, now: &Removed) -> bool {
    now.rows.len() == then.rows.len()
        && then.rows[0]
            .columns
            .iter()
            .all(|c| c == TOUCHED || c == "sort_order" || then.rows[0].get(c) == now.rows[0].get(c))
}

impl Edited {
    /// Undoes it, inside a transaction of the caller's.
    pub fn undo(&self, tx: &Connection) -> AppResult<()> {
        for task in &self.added {
            let id = task.rows[0].id;
            if find(tx, &task.rows[0].key())?.is_none() {
                return Err(AppError::invalid("the task is already gone"));
            }
            // There is no redo: what was put into it since would be lost.
            if !as_added(task, &collect(tx, "tasks", id)?) {
                return Err(AppError::invalid("the task has been used since"));
            }
            tx.execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
        }
        let mut undone = self.edits.is_empty();
        for edit in &self.edits {
            undone |= edit.undo(tx)?;
        }
        if undone {
            Ok(())
        } else {
            Err(AppError::invalid("it has been changed or deleted since"))
        }
    }

    pub fn renumber(&mut self, references: &[Reference], new_ids: &NewIds) {
        for edit in &mut self.edits {
            renumber(&mut edit.task.id, "tasks", new_ids);
        }
        for task in &mut self.added {
            task.renumber(references, new_ids);
        }
    }
}

impl Edit {
    /// Says whether there was still something to put back.
    fn undo(&self, tx: &Connection) -> AppResult<bool> {
        let Some(now) = find(tx, &self.task)? else {
            return Ok(false);
        };
        let back: Vec<_> = self
            .columns
            .iter()
            .filter(|(name, _, after)| now.get(name) == Some(after))
            .collect();
        if back.iter().all(|(name, _, _)| name == TOUCHED) {
            return Ok(false);
        }
        let set: Vec<String> = back
            .iter()
            .map(|(name, _, _)| format!("{name} = ?"))
            .collect();
        let sql = format!("UPDATE tasks SET {} WHERE id = {}", set.join(", "), now.id);
        tx.execute(&sql, params_from_iter(back.iter().map(|(_, old, _)| old)))?;
        Ok(true)
    }
}
