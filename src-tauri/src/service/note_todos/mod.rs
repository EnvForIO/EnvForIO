//! The to-dos of the notes in My Day: those with a day that has come. They are
//! read from what `service::notes` has in memory, so nothing is kept of them
//! anywhere else, and changing one changes the line in its note
//! (`notes::todo_line`).
//!
//! - `query.rs`    the ones for today, and those left over
//! - `mutation.rs` ticking, another day, making a task of one
//! - `undo.rs`     the same undo as for tasks
//!
//! Lock order: the database is never held while the notes are asked.

pub mod mutation;
pub mod query;
pub mod undo;

#[cfg(test)]
mod tests;
