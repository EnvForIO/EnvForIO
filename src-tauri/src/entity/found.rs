//! Sentences found by their words: what each says, where it stands, and how
//! to get there.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::job::JobIdea;
use crate::domain::notes::context::TextPart;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum SentenceKind {
    Highlight,
    /// What the user wrote on a highlight, or beside the text of a PDF.
    Comment,
    ReadingNotes,
    Note,
    Idea,
    Run,
    /// A point to answer a review with, its reply, or the submission's note.
    Submission,
    /// A paper's own text.
    Paper,
}

/// Where a sentence stands, to open it there. Fields of one word: the
/// bindings do not rename those of variants.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum SentencePlace {
    /// In Zotero's reader. Without a page it opens where it was left.
    Pdf {
        pdf: String,       // its key
        page: Option<u32>, // the file's, counted from 1
        annotation: Option<String>,
    },
    /// Reading notes; `after` is the text up to the sentence's end, to find
    /// the place again.
    Paper {
        id: i64,
        after: String,
    },
    Note {
        path: String,
        after: String,
    },
    Idea {
        id: i64,
        part: IdeaPart,
    },
    Run {
        id: i64,
        ended: bool,
    },
    /// The page of a submission.
    Submission {
        id: i64,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum IdeaPart {
    Description,
    Notes,
    Problems,
    Log,
    Papers,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundSentence {
    pub id: String, // the same for the same sentence, for a list on screen
    pub kind: SentenceKind,
    pub sentence: Vec<TextPart>,
    /// What stands around it in the same text; "" where nothing does.
    pub before: String,
    pub after: String,
    /// Of the paper, note or idea, or what the run was called.
    pub title: String,
    pub authors: Vec<String>,
    pub year: Option<i64>,
    /// As printed on the page, which only a highlight knows.
    pub page_label: Option<String>,
    /// The highlight's, the log entry's or the run's: RFC 3339 or a day.
    pub at: Option<String>,
    pub comment: String, // on a highlight
    pub library: String, // the group a highlight of somebody is in, else ""
    /// In the list of what the paper cites: not what it says itself.
    pub is_reference: bool,
    pub ideas: Vec<JobIdea>, // that use the paper
    pub place: SentencePlace,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundGroup {
    pub total: u32,
    pub best: Vec<FoundSentence>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundSentences {
    pub highlighted: FoundGroup,
    pub wrote: FoundGroup,
    pub papers: FoundGroup,
    /// No sentence has all the words: these have all but one.
    pub but_one: bool,
    /// When the texts of the papers were last read; None: not yet.
    pub papers_read_at: Option<String>,
}

/// How far a sync is with the texts of the papers; also in
/// `src/api/sentences.ts`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct TextsRead {
    pub done: u32,
    pub total: u32,
}
