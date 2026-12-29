//! Rows with everything that goes when they are deleted, so they can come back.
//!
//! What that is, the schema says: rows that refer to it with ON DELETE
//! CASCADE are deleted too, and theirs in turn; those with SET NULL only
//! lose the reference. New tables are covered without a change here.
//!
//! Between the delete and the undo other things change, and SQLite hands
//! out ids again. So a row whose id is taken comes back under a new one,
//! and references to what is itself gone by now are dropped.

use std::collections::hash_map::Entry;
use std::collections::{HashMap, HashSet};

use rusqlite::types::Value;
use rusqlite::{params, Connection};

use super::rows::{
    find, give_up_taken, insert, read, references, renumber, Key, NewIds, Reference, Row,
};
use crate::errors::{AppError, AppResult};
use crate::service::{submissions, timer};

/// How putting rows back went.
#[derive(Debug, Default)]
pub struct Restored {
    pub new_ids: NewIds,            // of the rows whose own id was taken
    pub without: Vec<&'static str>, // what another row has now: "DOI"
}

/// A row that stays but referred to a deleted one.
#[derive(Debug, Clone)]
struct Link {
    reference: Reference,
    row: Key,
    to: i64, // the deleted row's id
}

#[derive(Debug, Clone)]
pub struct Removed {
    pub rows: Vec<Row>, // of one deleted row, that row first
    roots: Vec<Key>,    // what was deleted by name
    outside: Vec<Key>,  // what they refer to that stays
    links: Vec<Link>,
}

/// Reads the row `id` of `table` and all that deleting it takes along.
pub fn collect(conn: &Connection, table: &str, id: i64) -> AppResult<Removed> {
    collect_all(conn, table, &[id])
}

pub fn collect_all(conn: &Connection, table: &str, ids: &[i64]) -> AppResult<Removed> {
    let references = references(conn)?;
    let mut removed = Removed {
        rows: Vec::new(),
        roots: Vec::new(),
        outside: Vec::new(),
        links: Vec::new(),
    };
    for id in ids {
        let root = read(conn, table, *id)?;
        removed.roots.extend(root.map(|row| row.key()));
    }
    let mut waiting: Vec<_> = ids.iter().map(|id| (table.to_string(), *id)).collect();
    let mut seen = HashSet::new();
    while let Some((table, id)) = waiting.pop() {
        if !seen.insert((table.clone(), id)) {
            continue; // a subtask goes with its idea and with its parent
        }
        removed.rows.extend(read(conn, &table, id)?);
        for reference in references.iter().filter(|r| r.to == table) {
            let sql = format!(
                "SELECT rowid FROM {} WHERE {} = ?1",
                reference.table, reference.column
            );
            let mut stmt = conn.prepare(&sql)?;
            for referring in stmt.query_map(params![id], |r| r.get(0))? {
                let referring = referring?;
                if reference.cascade {
                    waiting.push((reference.table.clone(), referring));
                } else if let Some(row) = read(conn, &reference.table, referring)? {
                    removed.links.push(Link {
                        reference: reference.clone(),
                        row: row.key(),
                        to: id,
                    });
                }
            }
        }
    }
    for row in &removed.rows {
        for reference in references.iter().filter(|r| r.table == row.table) {
            if let Some(Value::Integer(to)) = row.get(&reference.column) {
                if seen.insert((reference.to.clone(), *to)) {
                    let found = read(conn, &reference.to, *to)?;
                    removed.outside.extend(found.map(|r| r.key()));
                }
            }
        }
    }
    Ok(removed)
}

/// Deletes rows that an undo had put back, with all that goes with them. All
/// `parts` are read before the first goes: they may refer to each other.
pub fn delete_again(tx: &Connection, parts: &[&[Key]]) -> AppResult<Vec<Removed>> {
    let mut found: Vec<(&str, Vec<i64>)> = Vec::new();
    for roots in parts {
        let mut ids = Vec::new();
        for key in *roots {
            ids.extend(find(tx, key)?.map(|row| row.id));
        }
        if let Some(key) = roots.first().filter(|_| !ids.is_empty()) {
            found.push((&key.table, ids));
        }
    }
    if found.is_empty() {
        return Err(AppError::invalid("it is already gone"));
    }
    let collect = || -> AppResult<Vec<Removed>> {
        let all = found.iter();
        all.map(|(table, ids)| collect_all(tx, table, ids))
            .collect()
    };
    let mut removed = collect()?;
    if removed.iter().any(Removed::is_timed) {
        timer::stop(tx)?; // see `UndoStack::remove_parts`
        removed = collect()?;
    }
    let references = references(tx)?;
    let gone = || removed.iter().flat_map(|part| &part.rows);
    for task in gone().filter(|row| row.table == "tasks") {
        submissions::tasks::settle(tx, "id = ?1", task.id)?;
    }
    // Also what goes along: a to-do that stays was in a phase of the project.
    for row in gone().filter(|row| row.has_id()) {
        for r in references
            .iter()
            .filter(|r| r.to == row.table && !r.cascade)
        {
            // The schema does not do this for every table, see `references`.
            let sql = format!(
                "UPDATE {0} SET {1} = NULL WHERE {1} = ?1",
                r.table, r.column
            );
            tx.execute(&sql, params![row.id])?;
        }
    }
    for (table, ids) in &found {
        for id in ids {
            tx.execute(&format!("DELETE FROM {table} WHERE id = ?1"), params![id])?;
        }
    }
    Ok(removed)
}

impl Removed {
    /// What was deleted by name.
    pub fn titles(&self) -> Vec<String> {
        let is_root = |row: &&Row| self.roots.contains(&row.key());
        self.rows
            .iter()
            .filter(is_root)
            .filter_map(Row::title)
            .collect()
    }

    /// How many rows outside refer to these.
    pub fn count_links(&self) -> usize {
        self.links.len()
    }

    /// Those rows once they are back.
    pub fn roots_as(&self, new_ids: &NewIds) -> Vec<Key> {
        let mut roots = self.roots.clone();
        for key in &mut roots {
            renumber(&mut key.id, &key.table, new_ids);
        }
        roots
    }

    /// Is one of these rows a running timer?
    pub fn is_timed(&self) -> bool {
        self.rows
            .iter()
            .any(|r| r.table == "time_entries" && r.get("ended_at") == Some(&Value::Null))
    }

    /// Would putting this back now lose a connection to a row in `other`,
    /// which is deleted as well?
    pub fn needs(&self, other: &Removed) -> bool {
        let deleted = |key: &Key| other.rows.iter().any(|r| r.key() == *key);
        self.outside.iter().any(deleted) || self.links.iter().any(|l| deleted(&l.row))
    }

    /// Follows rows that came back under new ids.
    pub fn renumber(&mut self, references: &[Reference], new_ids: &NewIds) {
        for row in &mut self.rows {
            if row.has_id() {
                renumber(&mut row.id, &row.table, new_ids);
            }
            for (column, value) in row.columns.iter().zip(&mut row.values) {
                let Value::Integer(id) = value else {
                    continue;
                };
                if column == "id" {
                    renumber(id, &row.table, new_ids);
                } else if let Some(r) = references
                    .iter()
                    .find(|r| r.table == row.table && r.column == *column)
                {
                    renumber(id, &r.to, new_ids);
                }
            }
        }
        for key in self.outside.iter_mut().chain(&mut self.roots) {
            renumber(&mut key.id, &key.table, new_ids);
        }
        for link in &mut self.links {
            renumber(&mut link.row.id, &link.row.table, new_ids);
            renumber(&mut link.to, &link.reference.to, new_ids);
        }
    }

    /// Puts everything back, inside a transaction of the caller's.
    pub fn restore(&self, tx: &Connection) -> AppResult<Restored> {
        let references = references(tx)?;
        // Rows come in any order; what refers to what is checked at commit.
        tx.pragma_update(None, "defer_foreign_keys", "ON")?;
        let new_ids = self.new_ids(tx)?;
        let mut back = self.clone();
        back.renumber(&references, &new_ids);

        let mut without = Vec::new();
        let mut gone = HashSet::new();
        for key in &self.outside {
            if find(tx, key)?.is_none() {
                gone.insert((key.table.as_str(), key.id));
            }
        }
        // `self` has the ids that `gone` speaks of, `back` those to write.
        for (old, row) in self.rows.iter().zip(&mut back.rows) {
            let mut keep = true;
            for reference in references.iter().filter(|r| r.table == row.table) {
                let Some(i) = row.columns.iter().position(|c| *c == reference.column) else {
                    continue;
                };
                let lost = matches!(old.values[i], Value::Integer(to)
                    if gone.contains(&(reference.to.as_str(), to)));
                if lost && reference.cascade {
                    keep = false;
                } else if lost {
                    row.values[i] = Value::Null;
                }
            }
            if keep {
                without.extend(give_up_taken(tx, row)?);
                insert(tx, row)?;
            }
        }
        for link in &back.links {
            if find(tx, &link.row)?.is_some() {
                let sql = format!(
                    "UPDATE {0} SET {1} = ?1 WHERE rowid = ?2 AND {1} IS NULL",
                    link.reference.table, link.reference.column
                );
                tx.execute(&sql, params![link.to, link.row.id])?;
            }
        }
        follow_projects(tx, &back.rows)?;
        self.drop_dangling(tx, &references)?;
        for root in &back.roots {
            if find(tx, root)?.is_none() {
                return Err(AppError::invalid("what it belonged to is gone"));
            }
        }
        Ok(Restored { new_ids, without })
    }

    /// New ids for the rows whose own is taken by now.
    fn new_ids(&self, tx: &Connection) -> AppResult<NewIds> {
        let mut new_ids = NewIds::new();
        let mut last: HashMap<&str, i64> = HashMap::new();
        for row in self.rows.iter().filter(|r| r.has_id()) {
            if read(tx, &row.table, row.id)?.is_none() {
                continue;
            }
            let last = match last.entry(&row.table) {
                Entry::Occupied(e) => e.into_mut(),
                Entry::Vacant(e) => {
                    let sql = format!("SELECT coalesce(max(id), 0) FROM {}", row.table);
                    let used: i64 = tx.query_row(&sql, [], |r| r.get(0))?;
                    let ours = self.rows.iter().filter(|r| r.table == row.table);
                    e.insert(ours.map(|r| r.id).max().unwrap_or(0).max(used))
                }
            };
            *last += 1;
            new_ids.insert((row.table.clone(), row.id), *last);
        }
        Ok(new_ids)
    }

    /// References to rows deleted in the meantime (a tag, a project).
    fn drop_dangling(&self, tx: &Connection, references: &[Reference]) -> AppResult<()> {
        let tables: HashSet<&str> = self.rows.iter().map(|r| r.table.as_str()).collect();
        for r in references {
            if !tables.contains(r.table.as_str()) {
                continue;
            }
            let (table, column, to) = (&r.table, &r.column, &r.to);
            let gone = format!("{column} IS NOT NULL AND {column} NOT IN (SELECT id FROM {to})");
            let sql = if r.cascade {
                format!("DELETE FROM {table} WHERE {gone}")
            } else {
                format!("UPDATE {table} SET {column} = NULL WHERE {gone}")
            };
            tx.execute(&sql, [])?;
        }
        // A task moved to another project meanwhile does not follow its module back.
        tx.execute(
            "UPDATE tasks SET module_id = NULL WHERE module_id IS NOT NULL
               AND project_id IS NOT (SELECT project_id FROM modules WHERE id = module_id)",
            [],
        )?;
        Ok(())
    }
}

/// An idea's to-dos are in the idea's project and subtasks in their
/// parent's, which may have moved meanwhile. `drop_dangling` then clears a
/// module of the old project.
fn follow_projects(tx: &Connection, rows: &[Row]) -> AppResult<()> {
    for (table, column) in [("ideas", "idea_id"), ("tasks", "parent_id")] {
        let sql = format!(
            "UPDATE tasks SET project_id =
                 (SELECT above.project_id FROM {table} above WHERE above.id = tasks.{column})
             WHERE id = ?1 AND {column} IS NOT NULL"
        );
        for row in rows.iter().filter(|r| r.table == "tasks") {
            tx.execute(&sql, params![row.id])?;
        }
    }
    Ok(())
}
