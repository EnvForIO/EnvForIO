//! What a change did to tasks (and to a project with its phases): the columns
//! it changed and the tasks it added.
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
    row: Key,
    columns: Vec<(String, Value, Value)>, // name, before, after
}

#[derive(Debug, Clone)]
pub struct Edited {
    edits: Vec<Edit>,
    added: Vec<Removed>, // as they were right after
}

/// The rows a change is about to touch.
pub struct Before {
    rows: Vec<Row>,
    last_id: i64,
}

fn ids(conn: &Connection, sql: &str, id: i64) -> AppResult<Vec<i64>> {
    let mut stmt = conn.prepare(sql)?;
    let ids = stmt.query_map(params![id], |r| r.get(0))?;
    Ok(ids.collect::<Result<_, _>>()?)
}

/// Reads tasks `of` and their subtasks, which finishing a task changes too,
/// and rows of other tables: (table, id).
pub fn before(conn: &Connection, of: &[i64], others: &[(&str, i64)]) -> AppResult<Before> {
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
    for (table, id) in others {
        tasks.extend(read(conn, table, *id)?);
    }
    let last_id = conn.query_row("SELECT coalesce(max(id), 0) FROM tasks", [], |r| r.get(0))?;
    Ok(Before {
        rows: tasks,
        last_id,
    })
}

impl Before {
    /// What has changed since; None if nothing worth an undo.
    pub fn compare(self, conn: &Connection) -> AppResult<Option<Edited>> {
        let mut edits = Vec::new();
        for old in self.rows {
            let Some(new) = find(conn, &old.key())? else {
                continue;
            };
            let row = old.key();
            let columns: Vec<_> = old
                .columns
                .into_iter()
                .zip(old.values.into_iter().zip(new.values))
                .filter(|(name, (old, new))| old != new && name != TIMED)
                .map(|(name, (old, new))| (name, old, new))
                .collect();
            if columns.iter().any(|(name, _, _)| name != TOUCHED) {
                edits.push(Edit { row, columns });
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
    pub fn is_empty(&self) -> bool {
        self.edits.is_empty() && self.added.is_empty()
    }

    /// The tasks it changed by name, not the subtasks that only went along.
    pub fn titles(&self, conn: &Connection) -> AppResult<Vec<String>> {
        let mut titles = Vec::new();
        for edit in &self.edits {
            let row = find(conn, &edit.row)?;
            let is_part = row.as_ref().is_some_and(|row| match row.get("parent_id") {
                Some(Value::Integer(parent)) => self.edits.iter().any(|e| e.row.id == *parent),
                _ => false,
            });
            // A project's phases are not what the change is called after.
            if !is_part && edit.row.table != "modules" {
                titles.extend(row.and_then(|row| row.title()));
            }
        }
        Ok(titles)
    }

    /// Undoes it, inside a transaction of the caller's. Returns what does it
    /// again: the opposite edits, and the tasks it had added.
    pub fn undo(&self, tx: &Connection) -> AppResult<(Edited, Vec<Removed>)> {
        let mut removed = Vec::new();
        for task in &self.added {
            let id = task.rows[0].id;
            if find(tx, &task.rows[0].key())?.is_none() {
                return Err(AppError::invalid("the task is already gone"));
            }
            // What was put into it since would go with it.
            let now = collect(tx, "tasks", id)?;
            if !as_added(task, &now) {
                return Err(AppError::invalid("the task has been used since"));
            }
            removed.push(now);
            tx.execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
        }
        let mut edits = Vec::new();
        for edit in &self.edits {
            edits.extend(edit.undo(tx)?);
        }
        if edits.is_empty() && !self.edits.is_empty() {
            return Err(AppError::invalid("it has been changed or deleted since"));
        }
        let added = Vec::new();
        Ok((Edited { edits, added }, removed))
    }

    pub fn renumber(&mut self, references: &[Reference], new_ids: &NewIds) {
        for edit in &mut self.edits {
            renumber(&mut edit.row.id, &edit.row.table, new_ids);
        }
        for task in &mut self.added {
            task.renumber(references, new_ids);
        }
    }
}

impl Edit {
    /// Returns the opposite edit; None if there was nothing left to put back.
    fn undo(&self, tx: &Connection) -> AppResult<Option<Edit>> {
        let Some(now) = find(tx, &self.row)? else {
            return Ok(None);
        };
        let back: Vec<_> = self
            .columns
            .iter()
            .filter(|(name, _, after)| now.get(name) == Some(after))
            .collect();
        if back.iter().all(|(name, _, _)| name == TOUCHED) {
            return Ok(None);
        }
        let set: Vec<String> = back
            .iter()
            .map(|(name, _, _)| format!("{name} = ?"))
            .collect();
        let (table, set) = (&self.row.table, set.join(", "));
        let sql = format!("UPDATE {table} SET {set} WHERE id = {}", now.id);
        tx.execute(&sql, params_from_iter(back.iter().map(|(_, old, _)| old)))?;
        let opposite =
            |(name, old, new): &(String, Value, Value)| (name.clone(), new.clone(), old.clone());
        Ok(Some(Edit {
            row: self.row.clone(),
            columns: back.into_iter().map(opposite).collect(),
        }))
    }
}
