//! Rows of any table as plain values, and what the schema says of how they
//! refer to each other.
//!
//! SQLite hands out the highest id again once its row is deleted, so an id
//! alone does not say which row is meant: a `Key` also holds a value the row
//! keeps for life.

use std::collections::HashMap;

use rusqlite::types::Value;
use rusqlite::{params, params_from_iter, Connection};

use crate::errors::{AppError, AppResult, Said};

/// (table, old id) -> new id, of rows that came back under another id.
pub type NewIds = HashMap<(String, i64), i64>;

/// A column that refers to another table's id.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reference {
    pub table: String,
    pub column: String,
    pub to: String,
    pub cascade: bool, // deleted with the other row, else set to NULL
}

#[derive(Debug, Clone, PartialEq)]
pub struct Row {
    pub table: String,
    pub id: i64, // its rowid, which is `id` where there is such a column
    pub columns: Vec<String>,
    pub values: Vec<Value>,
}

/// Which row is meant, also after others came and went.
#[derive(Debug, Clone, PartialEq)]
pub struct Key {
    pub table: String,
    pub id: i64,
    stamp: Option<Value>, // None: the table has no such column, the id has to do
}

impl Row {
    pub fn get(&self, column: &str) -> Option<&Value> {
        let i = self.columns.iter().position(|c| c == column)?;
        self.values.get(i)
    }

    /// What the user knows it by; its first line, where that is a text.
    pub fn title(&self) -> Option<String> {
        let named = ["title", "name", "label", "problem", "text"];
        named.iter().find_map(|column| match self.get(column) {
            Some(Value::Text(text)) => text.trim().lines().next().map(String::from),
            _ => None,
        })
    }

    /// The same in a sentence, also of a row without a name.
    pub fn called(&self) -> Said {
        match self.title() {
            Some(title) if !title.is_empty() => quoted(&title),
            _ => the(&self.table),
        }
    }

    /// The idea that a step of a paper's history holds.
    pub fn idea_of_step(&self) -> Option<i64> {
        match self.get("idea_id") {
            Some(Value::Integer(id)) if self.table == "submission_events" => Some(*id),
            _ => None,
        }
    }

    pub fn has_id(&self) -> bool {
        self.columns.iter().any(|c| c == "id")
    }

    pub fn key(&self) -> Key {
        // created_at has nanoseconds, and nothing changes it. A tag cannot
        // be renamed. NOTE: modules, submission_events,
        // submission_dates and review_points
        // have neither.
        let stamp = match self.table.as_str() {
            "tags" => "name",
            "feed_items" => "guid",
            "jobs" => "started_at",
            // When it was added, in ms; its `key` changes with its text.
            "submission_reviews" => "sort_order",
            _ => "created_at",
        };
        Key {
            table: self.table.clone(),
            id: self.id,
            stamp: self.get(stamp).cloned(),
        }
    }
}

/// What the user calls a row of this table.
/// The key of what a row of the table is called.
pub fn noun(table: &str) -> &'static str {
    match table {
        "tasks" => "error.noun.task",
        "projects" => "error.noun.project",
        "modules" => "error.noun.phase",
        "ideas" => "error.noun.idea",
        "idea_steps" | "submission_events" => "error.noun.step",
        "idea_links" => "error.noun.link",
        "idea_logs" => "error.noun.logEntry",
        "idea_problems" => "error.noun.question",
        "papers" => "error.noun.paper",
        "submissions" => "error.noun.submission",
        "submission_dates" => "error.noun.date",
        "submission_reviews" => "error.noun.review",
        "review_points" => "error.noun.point",
        "calendars" => "error.noun.calendar",
        "jobs" => "error.noun.run",
        _ => "error.noun.entry",
    }
}

/// "the task"
pub fn the(table: &str) -> Said {
    Said::new("error.undo.the").with_words("noun", noun(table))
}

/// By its name.
pub fn quoted(title: &str) -> Said {
    Said::new("error.undo.quoted").with("name", title)
}

pub fn renumber(id: &mut i64, table: &str, new_ids: &NewIds) {
    if let Some(new) = new_ids.get(&(table.to_string(), *id)) {
        *id = *new;
    }
}

pub fn references(conn: &Connection) -> AppResult<Vec<Reference>> {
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

/// Whatever row has this id now.
pub fn read(conn: &Connection, table: &str, id: i64) -> AppResult<Option<Row>> {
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

/// The row that is meant, or None if it is gone, even if another has its id.
pub fn find(conn: &Connection, key: &Key) -> AppResult<Option<Row>> {
    Ok(read(conn, &key.table, key.id)?.filter(|row| row.key() == *key))
}

/// What a paper is known by, no two may share. (column, its name for the user)
const IDENTIFIERS: [(&str, &str); 3] = [
    ("doi", "undone.doi"),
    ("arxiv_id", "undone.arxiv"),
    ("zotero_key", "undone.zotero"),
];

/// A deleted paper may have been added again since. Without what the new one
/// is known by, the old one can still come back, notes and all. Says what
/// had to go.
pub fn give_up_taken(tx: &Connection, row: &mut Row) -> AppResult<Vec<&'static str>> {
    let mut without = Vec::new();
    if row.table != "papers" {
        return Ok(without);
    }
    for (column, name) in IDENTIFIERS {
        let Some(i) = row.columns.iter().position(|c| c == column) else {
            continue;
        };
        let sql = format!("SELECT count(*) > 0 FROM papers WHERE {column} = ?1");
        if tx.query_row(&sql, params![row.values[i]], |r| r.get(0))? {
            row.values[i] = Value::Null;
            without.push(name);
        }
    }
    Ok(without)
}

pub fn insert(tx: &Connection, row: &Row) -> AppResult<()> {
    let sql = format!(
        "INSERT INTO {} ({}) VALUES ({})",
        row.table,
        row.columns.join(", "),
        vec!["?"; row.values.len()].join(", ")
    );
    match tx.execute(&sql, params_from_iter(&row.values)) {
        Ok(_) => Ok(()),
        Err(e) if e.sqlite_error_code() == Some(rusqlite::ErrorCode::ConstraintViolation) => {
            log::warn!("could not put back a row of {}: {e}", row.table);
            Err(AppError::refused("error.undo.noFit"))
        }
        Err(e) => Err(e.into()),
    }
}
