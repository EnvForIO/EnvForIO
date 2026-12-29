//! The rules of a paper's way through a venue.
//!
//! - `steps.rs`    what each step does to where a submission is
//! - `replay.rs`   the same worked out again from the steps left
//! - `dates.rs`    the day to finish on, when to look again, when to remind
//! - `venue.rs`    what a venue's name tells; its table is `venue_table.rs`
//! - `reading.rs`  reviewers in a pasted text; `scores.rs` their scores

pub mod dates;
pub mod reading;
pub mod replay;
mod scores;
pub mod steps;
pub mod venue;
mod venue_table;
