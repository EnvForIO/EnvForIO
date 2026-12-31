//! Two versions of a note side by side: what was added and taken out, as
//! lines of the file and on the page, and in a few words.
//!
//! - `runs.rs`   where two lists differ
//! - `tokens.rs` a line as words and marks; counting words
//! - `units.rs`  a note as lines, tables, formulas and code
//! - `lines.rs`  the lines of the file
//! - `page.rs`   the page, and the summary; `table.rs` its tables

mod lines;
mod page;
pub mod runs;
mod table;
mod tokens;
mod units;

use serde::{Deserialize, Serialize};
use specta::Type;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum How {
    Same,
    Removed,
    Added,
}

/// A stretch of text, never cut in the middle of a mark such as `**bold**`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct Piece {
    pub how: How,
    pub text: String,
}

/// A line of the file; its pieces say which words of it are new.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct LineRow {
    pub how: How,
    pub pieces: Vec<Piece>,
}

/// The page, from top to bottom.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "type")]
pub enum PagePart {
    /// Markdown with the old and the new words in it.
    Text { pieces: Vec<Piece> },
    /// A formula, code or table that is new or gone as a whole.
    Block { how: How, text: String },
    /// A table with some cells changed. The first row is its head.
    Table {
        align: Vec<Align>,
        rows: Vec<Vec<Vec<Piece>>>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum Align {
    Start,
    Center,
    End,
}

/// What changed, counted.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", default)]
pub struct Summary {
    pub words_added: u32,
    pub words_removed: u32,
    pub cells: u32, // of tables, changed
    pub rows: u32,  // added or taken out
    pub columns_added: u32,
    pub columns_removed: u32,
    pub tables_added: u32,
    pub tables_removed: u32,
    pub formulas: u32, // on lines of their own: changed, added or taken out
    pub code: u32,     // blocks, the same
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct Comparison {
    pub summary: Summary,
    pub lines: Vec<LineRow>,
    pub page: Vec<PagePart>,
}

pub fn compare(old: &str, new: &str) -> Comparison {
    let (page, summary) = page::compare(old, new);
    Comparison {
        summary,
        page,
        lines: lines::compare(old, new),
    }
}

pub fn summary(old: &str, new: &str) -> Summary {
    page::compare(old, new).1
}

#[cfg(test)]
mod tests;
