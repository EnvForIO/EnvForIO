//! One change to several tasks picked in a list: to all of them, or to none
//! when one fails.

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use specta::Type;

use super::{mutation, query, schedule};
use crate::errors::AppResult;

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum TaskChange {
    /// The day to do them on; None takes them off the calendar.
    Plan {
        date: Option<String>,
    },
    /// None = out of any project.
    Project {
        project: Option<i64>,
    },
    Done {
        done: bool,
    },
    Important {
        important: bool,
    },
}

impl TaskChange {
    /// What undo calls it.
    pub fn label(&self, count: usize) -> String {
        let what = match self {
            TaskChange::Plan { .. } => "Plan",
            TaskChange::Project { .. } => "Move",
            TaskChange::Done { done: true } => "Complete",
            TaskChange::Done { done: false } => "Reopen",
            TaskChange::Important { .. } => "Star",
        };
        named(what, count)
    }
}

/// "Delete task", "Delete 4 tasks".
pub fn named(what: &str, count: usize) -> String {
    match count {
        1 => format!("{what} task"),
        _ => format!("{what} {count} tasks"),
    }
}

pub fn change(conn: &mut Connection, ids: &[i64], change: &TaskChange) -> AppResult<()> {
    let tx = conn.transaction()?;
    for &id in ids {
        match change {
            TaskChange::Plan { date } => schedule::schedule(&tx, id, date.clone())?,
            TaskChange::Project { project } => mutation::set_project(&tx, id, *project)?,
            TaskChange::Done { done } => mutation::set_done(&tx, id, *done)?,
            TaskChange::Important { important } => mutation::set_important(&tx, id, *important)?,
        };
    }
    tx.commit()?;
    Ok(())
}

/// Deletes them, inside a transaction of the caller's. A subtask picked
/// together with its task goes with it.
pub fn delete(conn: &Connection, ids: &[i64]) -> AppResult<()> {
    let mut tops = Vec::new();
    for &id in ids {
        let parent = query::get(conn, id)?.parent_id;
        if !parent.is_some_and(|parent| ids.contains(&parent)) {
            tops.push(id);
        }
    }
    tops.into_iter()
        .try_for_each(|id| mutation::delete(conn, id))
}
