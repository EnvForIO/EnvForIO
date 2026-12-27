//! Other user names that are also the user ("root" in a container, a
//! shared lab account), so their GPU programs count as the user's jobs.
//! One setting for all machines, one name per line.

use rusqlite::{params, Connection, OptionalExtension};

use crate::errors::{AppError, AppResult};

const KEY: &str = "monitor_my_names";

pub fn list(conn: &Connection) -> AppResult<Vec<String>> {
    let saved: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            params![KEY],
            |r| r.get(0),
        )
        .optional()?;
    Ok(saved
        .unwrap_or_default()
        .lines()
        .map(str::to_string)
        .collect())
}

/// Says whether `name` is the user (`on`) or not.
pub fn set(conn: &Connection, name: &str, on: bool) -> AppResult<Vec<String>> {
    let name = name.trim();
    if name.is_empty() || name.contains('\n') {
        return Err(AppError::invalid("a user name is one word"));
    }
    let mut names = list(conn)?;
    names.retain(|n| n != name);
    if on {
        names.push(name.to_string());
    }
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        params![KEY, names.join("\n")],
    )?;
    // A name taken back would otherwise look like its jobs had ended.
    super::jobs::forget_all(conn)?;
    Ok(names)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn names_are_added_once_and_taken_back() {
        let conn = open_in_memory();
        assert!(list(&conn).unwrap().is_empty());
        set(&conn, "root", true).unwrap();
        set(&conn, "lab", true).unwrap();
        assert_eq!(set(&conn, "root", true).unwrap(), vec!["lab", "root"]);
        assert_eq!(set(&conn, "lab", false).unwrap(), vec!["root"]);
        assert_eq!(list(&conn).unwrap(), vec!["root"]);
        assert!(set(&conn, " ", true).is_err());
    }
}
