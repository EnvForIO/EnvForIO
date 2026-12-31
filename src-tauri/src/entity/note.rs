//! What the Notes page is told. Notes are files, not a table: paths start
//! at the notes folder and are written with `/`.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::errors::AppError;

use crate::domain::notes::context::TextPart;
use crate::domain::notes::headings::Heading;
use crate::domain::notes::unlinked::MentionPlace;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NotesFolder {
    pub path: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NotesState {
    /// The folder in use; None until one was chosen.
    pub folder: Option<NotesFolder>,
    /// Why it cannot be read now, e.g. its drive is not connected.
    pub problem: Option<AppError>,
    /// The texts are being read the first time: search is not complete yet.
    pub reading: bool,
    /// The note that was in use last.
    pub last_note: Option<String>,
    /// Those that were open side by side, with that one.
    pub open_notes: Vec<String>,
    /// Other folders used before.
    pub recent: Vec<NotesFolder>,
    pub notices: Vec<NotesNotice>,
}

/// Something that happened to the user's files and that they must know.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum NotesNotice {
    /// Another program had changed the place in the note at `path` that the
    /// user was writing in. The user's text is in the note `copy`.
    YourVersion { path: String, copy: String },
    /// Another program wrote to a note in the moment it was saved. Its text
    /// is in the note at `path`.
    OtherVersion { path: String },
    /// A rename that was cut short is finished, but not in these notes.
    NotRelinked { name: String, notes: Vec<String> },
}

/// All folders and notes, sorted by path.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct NoteTree {
    pub folders: Vec<String>,
    pub notes: Vec<String>,
}

/// The note the user was writing in last.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LastNote {
    pub path: String,
    pub at: i64,       // when it was changed, Unix milliseconds
    pub words: String, // the last ones written
    pub mark: String,  // the text before that place, to find it again
}

/// A note opened to edit. `session` stands for this text in all that
/// follows; another one for the same path means the text is another too.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct OpenNote {
    pub session: u32,
    pub path: String,
    pub text: String,
}

/// The beginning of a note, for the card on a link to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NotePeek {
    pub text: String,
    /// The heading it is from; None: from the top, there is no such heading.
    pub heading: Option<String>,
    /// What the formulas in it need from above: `\newcommand{\R}{…}`.
    pub definitions: String,
    /// The day it was last changed, 'YYYY-MM-DD'.
    pub changed_on: Option<String>,
}

/// Offered after `[[Note#`; `insert` goes behind the `#`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct HeadingSuggestion {
    pub words: String,
    pub level: u8,
    /// The heading above it, where the note has two with these words.
    pub above: String,
    pub insert: String,
}

/// The headings of a note before and after the user changed the words of some.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
pub struct HeadingChange {
    pub before: Vec<Heading>,
    pub after: Vec<Heading>,
    /// For each of `before` its place in `after`; None when it is gone.
    pub now: Vec<Option<u32>>,
}

/// Links that lead to a heading by the words it had.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub struct HeadingLinks {
    pub links: u32,
    pub headings: u32, // they lead to
}

/// After the links to headings were updated.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct UpdatedLinks {
    pub links: u32,
    /// Notes that may still have a link to the old words.
    pub not_relinked: Vec<String>,
}

/// A sentence that names a note without a link to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct UnlinkedMention {
    pub sentence: Vec<TextPart>,
    pub place: MentionPlace,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct UnlinkedNote {
    pub path: String,
    pub mentions: Vec<UnlinkedMention>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct UnlinkedNotes {
    pub notes: Vec<UnlinkedNote>, // last changed first
    pub has_more: bool,
}

/// A mention that was made a link, to take that back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct LinkedMention {
    pub path: String,
    pub place: MentionPlace, // as it is with the link
    pub before: String,      // the line without it
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum NoteSaving {
    Saved,
    Waiting,
    /// Tried again every few seconds; the text is kept meanwhile.
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NoteStatus {
    /// Another one than before after a rename, or when the file had changed
    /// and the text went to a note of its own.
    pub path: String,
    pub saving: NoteSaving,
    /// The file has something new, by another program or a rename: open the
    /// note again to show it.
    pub is_outdated: bool,
    pub problem: Option<AppError>,
}

/// After a rename or move.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MovedNote {
    pub path: String,
    /// Notes whose links were updated.
    pub relinked: u32,
    /// Notes that may still have a link to the old name: they could not be
    /// read or written, or it is not certain that it is a link.
    pub not_relinked: Vec<String>,
}

/// What deleting a folder takes along.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct FolderCount {
    pub notes: u32,
    pub others: u32, // files EnvForIO does not list
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NoteHit {
    pub path: String,
    pub name: Vec<TextPart>,
    /// The line that matches best; empty when only the name does.
    pub line: Vec<TextPart>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct NoteHits {
    pub hits: Vec<NoteHit>, // the first ones
    pub total: u32,
}

/// A note that links to another one, with the sentence of each link.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct LinkingNote {
    pub path: String,
    pub sentences: Vec<Vec<TextPart>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum MentionIn {
    Idea,
    Paper,
    Task,
}

/// The notes on an idea, paper or task that link to something.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Mention {
    pub place: MentionIn,
    pub id: i64,
    pub project_id: Option<i64>, // of a task
    pub title: String,
    pub sentences: Vec<Vec<TextPart>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum LinkKind {
    Note,
    Paper,
    Idea,
    Project,
    Run,
}

/// Offered after `[[`; `insert` goes between the brackets.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct LinkSuggestion {
    pub label: String,
    /// What tells it from others with the same label; often empty.
    pub about: String,
    pub insert: String,
    pub kind: LinkKind,
}

/// A dot of the graph: a note, or something that notes link to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct GraphNode {
    pub id: String,
    pub name: String,
    pub target: LinkTarget,
}

/// The notes and what they link to; see `service::notes::graph`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct NotesGraph {
    pub nodes: Vec<GraphNode>, // the notes first, by path
    /// From a note to what it links to, as places in `nodes`.
    pub links: Vec<[u32; 2]>,
}

/// Where a link in a note leads.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "type")]
pub enum LinkTarget {
    Note {
        path: String,
    },
    File {
        path: String,
    },
    Idea {
        id: i64,
    },
    Project {
        id: i64,
    },
    Paper {
        id: i64,
    },
    Run {
        id: i64,
    },
    /// In Zotero, not kept in EnvForIO yet.
    ZoteroItem {
        key: String,
    },
    /// No such note yet; `path` is where it would be.
    Missing {
        path: String,
    },
    /// An idea, paper, project or run that is gone.
    Gone,
}
