//! Undo for task changes and for deleting ideas, papers and modules.
//!
//! Before a command changes tasks, the API layer snapshots each affected
//! task (its row, its subtasks and their timer sessions). Undo puts the snapshots back:
//! a task that did not exist before is deleted again, any other is restored
//! exactly. A deleted idea, paper or module comes back with all it held
//! (see `removed`). The stack lives in memory and holds the last 50 changes.

pub mod removed;

use rusqlite::types::Value;
use rusqlite::{params, params_from_iter, Connection};

use self::removed::Removed;
use crate::errors::AppResult;

const LIMIT: usize = 50;

/// A table's rows as (column names, values per row).
type Rows = (Vec<String>, Vec<Vec<Value>>);

#[derive(Debug, Clone)]
pub struct Snapshot {
    task: Rows,
    subtasks: Rows,
    sessions: Rows, // the task's and its subtasks'
}

#[derive(Debug, Clone)]
pub struct Change {
    pub label: String,
    before: Before,
}

#[derive(Debug, Clone)]
enum Before {
    /// Each affected task and how it was before (None = it did not exist).
    Tasks(Vec<(i64, Option<Snapshot>)>),
    Removed(Removed),
}

#[derive(Debug, Default)]
pub struct UndoStack(Vec<Change>);

fn rows(conn: &Connection, sql: &str, id: i64) -> AppResult<Rows> {
    let mut stmt = conn.prepare(sql)?;
    let columns: Vec<String> = stmt.column_names().map(|c| c.to_string()).collect();
    let n = columns.len();
    let values = stmt
        .query_map(params![id], |r| {
            (0..n).map(|i| r.get::<_, Value>(i)).collect()
        })?
        .collect::<Result<Vec<Vec<Value>>, _>>()?;
    Ok((columns, values))
}

/// How a task is right now, or None if it does not exist.
pub fn snapshot(conn: &Connection, id: i64) -> AppResult<Option<Snapshot>> {
    let task = rows(conn, "SELECT * FROM tasks WHERE id = ?1", id)?;
    if task.1.is_empty() {
        return Ok(None);
    }
    Ok(Some(Snapshot {
        task,
        subtasks: rows(conn, "SELECT * FROM tasks WHERE parent_id = ?1", id)?,
        sessions: rows(
            conn,
            "SELECT * FROM time_entries WHERE task_id = ?1
                OR task_id IN (SELECT id FROM tasks WHERE parent_id = ?1)",
            id,
        )?,
    }))
}

fn insert(conn: &Connection, table: &str, (columns, values): &Rows) -> AppResult<()> {
    let marks = vec!["?"; columns.len()].join(", ");
    let sql = format!(
        "INSERT INTO {table} ({}) VALUES ({marks})",
        columns.join(", ")
    );
    for row in values {
        conn.execute(&sql, params_from_iter(row.iter()))?;
    }
    Ok(())
}

impl UndoStack {
    /// Remember how `ids` are now, before `label` changes them.
    pub fn record(&mut self, conn: &Connection, label: &str, ids: &[i64]) -> AppResult<()> {
        let tasks = ids
            .iter()
            .map(|id| Ok((*id, snapshot(conn, *id)?)))
            .collect::<AppResult<Vec<_>>>()?;
        self.push(Change {
            label: label.into(),
            before: Before::Tasks(tasks),
        });
        Ok(())
    }

    /// Remember that `id` was just created (undo deletes it).
    pub fn record_created(&mut self, label: &str, id: i64) {
        self.push(Change {
            label: label.into(),
            before: Before::Tasks(vec![(id, None)]),
        });
    }

    /// Remember what `label` just deleted.
    pub fn record_removed(&mut self, label: &str, removed: Removed) {
        self.push(Change {
            label: label.into(),
            before: Before::Removed(removed),
        });
    }

    /// Add a created task to the most recent change (one action, several tasks).
    pub fn also_created(&mut self, id: i64) {
        if let Some(Change {
            before: Before::Tasks(tasks),
            ..
        }) = self.0.last_mut()
        {
            tasks.push((id, None));
        }
    }

    /// Forget the most recent change (it failed before changing anything).
    pub fn discard_last(&mut self) {
        self.0.pop();
    }

    /// Forget everything: the rows it knows are not these any more.
    pub fn clear(&mut self) {
        self.0.clear();
    }

    fn push(&mut self, change: Change) {
        self.0.push(change);
        if self.0.len() > LIMIT {
            self.0.remove(0);
        }
    }

    /// What the next undo would undo.
    pub fn peek(&self) -> Option<String> {
        self.0.last().map(|c| c.label.clone())
    }

    /// Undo the most recent change; returns its label, None if there is none.
    pub fn undo(&mut self, conn: &mut Connection) -> AppResult<Option<String>> {
        let Some(change) = self.0.pop() else {
            return Ok(None);
        };
        let tx = conn.transaction()?;
        let tasks = match &change.before {
            Before::Tasks(tasks) => tasks,
            Before::Removed(removed) => {
                let renumbered = removed.restore(&tx)?;
                tx.commit()?;
                if renumbered {
                    self.clear(); // older changes know the rows by their old ids
                }
                return Ok(Some(change.label));
            }
        };
        for (id, before) in tasks.iter().rev() {
            // Subtasks and timer sessions go with the row (ON DELETE CASCADE).
            tx.execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
            if let Some(s) = before {
                insert(&tx, "tasks", &s.task)?;
                insert(&tx, "tasks", &s.subtasks)?;
                insert(&tx, "time_entries", &s.sessions)?;
            }
        }
        tx.commit()?;
        Ok(Some(change.label))
    }
}

#[cfg(test)]
mod tests;
