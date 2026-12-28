//! Finding sentences by their words, in what the user wrote and in the texts
//! of their papers. Exact words with their usual endings, nothing cleverer:
//! what is shown as found stands in the text.
//!
//! - `words.rs`     a text as words to compare
//! - `forms.rs`     the endings searched with a word
//! - `query.rs`     what was typed, and how well a sentence answers it
//! - `sentences.rs` where a sentence ends
//! - `pdf.rs`       the text of a PDF, line by line, as sentences with pages

pub mod forms;
pub mod pdf;
pub mod query;
pub mod sentences;
pub mod words;
