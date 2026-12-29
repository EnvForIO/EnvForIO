//! What a change did to tasks (and to a project with its phases, or a
//! submission with its reviews): the columns it changed, the rows it added,
//! and what it took out of a submission: tasks, dates and steps.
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
/// The tables that a change can add rows to.
/// In this order they come back: a project before what is in it.
const GROWING: [&str; 7] = [
    "projects",
    "tasks",
    "submissions",
    "submission_events",
    "submission_dates",
    "submission_reviews",
    "review_points",
];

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
    last_ids: Vec<(&'static str, i64)>,
    whole: Vec<Removed>, // what the change may delete, with all that goes with each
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
    let last_id = |table| -> AppResult<i64> {
        let sql = format!("SELECT coalesce(max(id), 0) FROM {table}");
        Ok(conn.query_row(&sql, [], |r| r.get(0))?)
    };
    let last_ids = GROWING.iter().map(|t| Ok((*t, last_id(t)?)));
    // Only a change to a submission deletes anything on its way.
    let of_submission = others.iter().any(|(table, _)| *table == "submissions");
    let whole = of.iter().filter(|_| of_submission);
    let whole = whole.map(|id| ("tasks", *id));
    let deleted = ["submission_dates", "submission_events"];
    let dates = others.iter().filter(|(table, _)| deleted.contains(table));
    let whole = whole.chain(dates.copied());
    let whole = whole.map(|(table, id)| collect(conn, table, id));
    Ok(Before {
        whole: whole.collect::<AppResult<_>>()?,
        rows: tasks,
        last_ids: last_ids.collect::<AppResult<_>>()?,
    })
}

impl Before {
    /// What has changed since, and what is gone; None if nothing
    /// worth an undo.
    pub fn compare(self, conn: &Connection) -> AppResult<(Option<Edited>, Vec<Removed>)> {
        let mut gone: Vec<Removed> = Vec::new();
        for task in self.whole {
            let Some(root) = task.rows.first().map(Row::key) else {
                continue; // it was not there before either
            };
            if find(conn, &root)?.is_none() {
                gone.push(task);
            }
        }
        let is_in = |root: &Key, of: &Removed| of.rows.iter().skip(1).any(|r| r.key() == *root);
        let tops: Vec<Removed> = gone
            .iter()
            .filter(|task| !gone.iter().any(|of| is_in(&task.rows[0].key(), of)))
            .cloned()
            .collect();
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
        let mut added: Vec<Removed> = Vec::new();
        for (table, last_id) in self.last_ids {
            let sql = format!("SELECT id FROM {table} WHERE id > ?1 ORDER BY id");
            for id in ids(conn, &sql, last_id)? {
                // Its history came with a new submission, and goes with it.
                let is_part = |of: &Removed| of.rows.iter().any(|r| r.table == table && r.id == id);
                if !added.iter().any(is_part) {
                    added.push(collect(conn, table, id)?);
                }
            }
        }
        let nothing = edits.is_empty() && added.is_empty();
        Ok(((!nothing).then_some(Edited { edits, added }), tops))
    }
}

/// Is a row still as it was when added? Its place in a list and its last
/// change do not matter; a subtask, a timer session or an edit does.
fn as_added(then: &Removed, now: &Removed) -> bool {
    // The tasks of a project only refer to it, and would be left behind.
    let is_filled = then.rows[0].table == "projects" && now.count_links() > then.count_links();
    !is_filled
        && now.rows.len() == then.rows.len()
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
        // Of a submission, whatever else of it changed.
        for edit in self.edits.iter().filter(|e| e.row.table == "submissions") {
            if let Some(title) = find(conn, &edit.row)?.and_then(|row| row.title()) {
                return Ok(vec![title]);
            }
        }
        let mut titles: Vec<String> = Vec::new();
        for edit in &self.edits {
            let row = find(conn, &edit.row)?;
            let is_part = row.as_ref().is_some_and(|row| match row.get("parent_id") {
                Some(Value::Integer(parent)) => self.edits.iter().any(|e| e.row.id == *parent),
                _ => false,
            });
            // A project's phases are not what the change is called after.
            if !is_part && edit.row.table != "modules" {
                let title = row.and_then(|row| row.title());
                titles.extend(title.filter(|title| !titles.contains(title)));
            }
        }
        Ok(titles)
    }

    /// Undoes it, inside a transaction of the caller's. Returns what does it
    /// again: the opposite edits, and the tasks it had added. Both are empty
    /// when nothing is as the change left it.
    pub fn undo(&self, tx: &Connection) -> AppResult<(Edited, Vec<Removed>)> {
        let mut removed = Vec::new();
        for row in &self.added {
            let (table, id) = (row.rows[0].table.as_str(), row.rows[0].id);
            let what = if table == "tasks" { "the task" } else { "it" };
            if find(tx, &row.rows[0].key())?.is_none() {
                return Err(AppError::invalid(format!("{what} is already gone")));
            }
            // What was put into it since would go with it.
            let now = collect(tx, table, id)?;
            if !as_added(row, &now) {
                return Err(AppError::invalid(format!("{what} has been used since")));
            }
            removed.push(now);
        }
        let mut edits = Vec::new();
        for edit in &self.edits {
            edits.extend(edit.undo(tx)?);
        }
        // Once all are read, for they may refer to each other, and after the
        // edits: what pointed to another row before points there again.
        for row in removed.iter().map(|removed: &Removed| &removed.rows[0]) {
            let sql = format!("DELETE FROM {} WHERE id = ?1", row.table);
            tx.execute(&sql, params![row.id])?;
        }
        let added = Vec::new();
        Ok((Edited { edits, added }, removed))
    }

    pub fn renumber(&mut self, references: &[Reference], new_ids: &NewIds) {
        for edit in &mut self.edits {
            renumber(&mut edit.row.id, &edit.row.table, new_ids);
            let table = &edit.row.table;
            for (column, before, after) in &mut edit.columns {
                let refers = |r: &&Reference| r.table == *table && r.column == *column;
                let Some(to) = references.iter().find(refers).map(|r| &r.to) else {
                    continue;
                };
                for value in [before, after] {
                    if let Value::Integer(id) = value {
                        renumber(id, to, new_ids);
                    }
                }
            }
        }
        for row in &mut self.added {
            row.renumber(references, new_ids);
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
