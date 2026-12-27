//! A deleted row with everything that went with it, so it can come back.
//!
//! What that is, the schema says: rows that refer to it with ON DELETE
//! CASCADE are deleted too, and theirs in turn; those with SET NULL only
//! lose the reference. New tables are covered without a change here.
//!
//! Between the delete and the undo other things change, and SQLite hands
//! out ids again. So a row whose id is taken comes back under a new one,
//! and references to what is itself gone by now are dropped.

use std::collections::{HashMap, HashSet};

use rusqlite::types::Value;
use rusqlite::{params, params_from_iter, Connection};

use crate::errors::{AppError, AppResult};

/// A column that refers to another table's id.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Reference {
    table: String,
    column: String,
    to: String,
    cascade: bool, // deleted with the other row, else set to NULL
}

#[derive(Debug, Clone)]
struct Row {
    table: String,
    id: i64, // its rowid, which is `id` where there is such a column
    columns: Vec<String>,
    values: Vec<Value>,
}

#[derive(Debug, Clone)]
pub struct Removed {
    rows: Vec<Row>, // the deleted row itself first
    /// Rows that stay but referred to a deleted one: (reference, their
    /// rowid, the deleted row's id).
    links: Vec<(Reference, i64, i64)>,
}

fn references(conn: &Connection) -> AppResult<Vec<Reference>> {
    let mut stmt = conn.prepare(
        "SELECT m.name, f.\"from\", f.\"table\", f.on_delete = 'CASCADE'
           FROM sqlite_master m JOIN pragma_foreign_key_list(m.name) f
          WHERE m.type = 'table'",
    )?;
    let declared = stmt.query_map([], |r| {
        Ok(Reference {
            table: r.get(0)?,
            column: r.get(1)?,
            to: r.get(2)?,
            cascade: r.get(3)?,
        })
    })?;
    let mut all = declared.collect::<Result<Vec<_>, _>>()?;
    // These two are older than the tables they refer to, so the schema does
    // not declare them; service::projects keeps them right.
    for (column, to) in [("project_id", "projects"), ("module_id", "modules")] {
        all.push(Reference {
            table: "tasks".into(),
            column: column.into(),
            to: to.into(),
            cascade: false,
        });
    }
    Ok(all)
}

fn read(conn: &Connection, table: &str, id: i64) -> AppResult<Option<Row>> {
    let mut stmt = conn.prepare(&format!("SELECT * FROM {table} WHERE rowid = ?1"))?;
    let columns: Vec<String> = stmt.column_names().map(|c| c.to_string()).collect();
    let mut found = stmt.query(params![id])?;
    let Some(row) = found.next()? else {
        return Ok(None);
    };
    let values = (0..columns.len())
        .map(|i| row.get(i))
        .collect::<Result<_, _>>()?;
    Ok(Some(Row {
        table: table.into(),
        id,
        columns,
        values,
    }))
}

/// Reads the row `id` of `table` and all that deleting it takes along.
pub fn collect(conn: &Connection, table: &str, id: i64) -> AppResult<Removed> {
    let references = references(conn)?;
    let mut removed = Removed {
        rows: Vec::new(),
        links: Vec::new(),
    };
    let mut waiting = vec![(table.to_string(), id)];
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
                } else {
                    removed.links.push((reference.clone(), referring, id));
                }
            }
        }
    }
    Ok(removed)
}

impl Removed {
    /// Puts everything back, inside a transaction of the caller's. Says
    /// whether any row had to take a new id.
    pub fn restore(&self, tx: &Connection) -> AppResult<bool> {
        let references = references(tx)?;
        // Rows come in any order; what refers to what is checked at commit.
        tx.pragma_update(None, "defer_foreign_keys", "ON")?;
        let new_ids = self.new_ids(tx)?;
        let id_now = |table: &str, id: i64| *new_ids.get(&(table.to_string(), id)).unwrap_or(&id);

        for row in &self.rows {
            let mut values = row.values.clone();
            for (column, value) in row.columns.iter().zip(&mut values) {
                let Value::Integer(old) = *value else {
                    continue;
                };
                if column == "id" {
                    *value = Value::Integer(id_now(&row.table, old));
                } else if let Some(reference) = references
                    .iter()
                    .find(|r| r.table == row.table && r.column == *column)
                {
                    *value = Value::Integer(id_now(&reference.to, old));
                }
            }
            let sql = format!(
                "INSERT INTO {} ({}) VALUES ({})",
                row.table,
                row.columns.join(", "),
                vec!["?"; values.len()].join(", ")
            );
            tx.execute(&sql, params_from_iter(values)).map_err(|e| {
                match e.sqlite_error_code() {
                    // A paper added again has the DOI of the deleted one.
                    Some(rusqlite::ErrorCode::ConstraintViolation) => {
                        AppError::invalid("it has been added again since")
                    }
                    _ => e.into(),
                }
            })?;
        }
        for (reference, referring, id) in &self.links {
            let sql = format!(
                "UPDATE {0} SET {1} = ?1 WHERE rowid = ?2 AND {1} IS NULL",
                reference.table, reference.column
            );
            tx.execute(&sql, params![id_now(&reference.to, *id), referring])?;
        }
        self.drop_dangling(tx, &references)?;
        if let Some(root) = self.rows.first() {
            if read(tx, &root.table, id_now(&root.table, root.id))?.is_none() {
                return Err(AppError::invalid("what it belonged to is gone"));
            }
        }
        Ok(!new_ids.is_empty())
    }

    /// New ids for the rows whose own is taken by now.
    fn new_ids(&self, tx: &Connection) -> AppResult<HashMap<(String, i64), i64>> {
        let mut new_ids = HashMap::new();
        let mut last: HashMap<&str, i64> = HashMap::new();
        for row in self
            .rows
            .iter()
            .filter(|r| r.columns.contains(&"id".into()))
        {
            if read(tx, &row.table, row.id)?.is_none() {
                continue;
            }
            let last = match last.entry(&row.table) {
                std::collections::hash_map::Entry::Occupied(e) => e.into_mut(),
                std::collections::hash_map::Entry::Vacant(e) => {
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
