//! The to-dos of the notes that My Day shows. A to-do is a line of a note, not
//! a task: it has no id, only what it says and where that was read.

use serde::{Deserialize, Serialize};
use specta::Type;

/// A line of a note, to be found again when something is to be done with it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TodoPlace {
    pub path: String,
    /// The text it was read in. (A string: JavaScript's numbers are too short.)
    pub version: String,
    pub line: u32,     // in that text, from 0
    pub words: String, // as written, with the day
    pub is_done: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NoteTodo {
    pub place: TodoPlace,
    pub title: String, // as a reader sees it, without the day
    /// 'YYYY-MM-DD'. None only for one that lost its day while it was shown.
    pub day: Option<String>,
    pub is_due: bool,
    pub section: String, // the heading it is under, "" for none
}

/// Those whose day has come.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NoteTodos {
    /// For today, and those due before it.
    pub now: Vec<NoteTodo>,
    pub now_count: u32, // `now` has the first ones only
    /// Planned for a day before today and not done.
    pub earlier: Vec<NoteTodo>,
    pub earlier_count: u32,
    /// Ticked in EnvForIO today.
    pub done: Vec<NoteTodo>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "type")]
pub enum TodoChange {
    Tick,
    Untick,
    /// Another day, 'YYYY-MM-DD'.
    Move {
        day: String,
    },
    /// A task is made of it. The line stays, without its day.
    MakeTask,
}

/// What became of a change.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "type")]
pub enum TodoOutcome {
    Changed {
        undo: i64,
    },
    /// Nothing was changed: another program wrote other words there. `now` is
    /// what it says, and can be asked for again.
    Reworded {
        now: NoteTodo,
    },
    /// It was ticked, or not ticked any more, already.
    Already,
    /// The line is not in the note any more. Nothing was changed.
    Gone,
}

/// Where a to-do is, to open its note there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct TodoMark {
    pub path: String,
    /// The text up to it, to find the place; None when the line is gone.
    pub mark: Option<String>,
}
