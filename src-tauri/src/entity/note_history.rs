//! The versions of a note, as the Notes page shows them.

use serde::Serialize;
use specta::Type;

use crate::domain::notes::compare::Summary;
use crate::errors::Said;

/// How a version came about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum VersionBy {
    /// How the note was before the first change EnvForIO saw.
    First,
    EnvForIO,
    OtherProgram,
    /// EnvForIO and another program took turns, too quickly for a version each.
    Both,
    /// Found at a start: changed while EnvForIO was closed.
    WhileClosed,
    /// Found when versions were turned on again.
    WhileOff,
    /// The text that a restored version took the place of.
    BeforeRestore,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NoteVersion {
    pub id: i64,
    pub at: i64, // Unix ms
    pub by: VersionBy,
    /// Compared with the version before; None for the first.
    pub summary: Option<Summary>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NoteVersions {
    pub versions: Vec<NoteVersion>, // the newest first
    /// What the note has now, compared with the newest one.
    pub now: Summary,
    /// The newest version with just the text the note has now.
    pub same_as_now: Option<i64>,
    /// Why new versions are not kept at the moment.
    pub problem: Option<Said>,
    /// The user wants new versions.
    pub is_on: bool,
}

/// The texts of a version and of what it was compared with, see `CompareWith`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct VersionText {
    pub text: String,
    /// None for the first version, which has nothing before it.
    pub comparison: Option<crate::domain::notes::compare::Comparison>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize, Type)]
pub enum CompareWith {
    /// The version before it: what changed then.
    Before,
    /// The text of now: what restoring changes.
    Now,
}

/// A note that is gone and can be brought back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DeletedNote {
    pub id: i64,
    pub path: String,
    pub deleted_at: i64, // Unix ms
}

/// What the history takes on the disk, and whether it goes on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HistorySize {
    pub bytes: u64,
    pub versions: u32,
    pub notes: u32,
    pub is_on: bool,
    /// While turned off: how many go when it is turned on, as they are old.
    pub expiring: u32,
    /// Bytes of a damaged one that was moved aside.
    pub damaged: u64,
}

/// Told once, see `NoteHistory::take_trouble`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "type")]
pub enum HistoryTrouble {
    /// Versions cannot be kept. The notes themselves are saved.
    NotKept { why: Said },
    /// The file was damaged, so the history began anew.
    BeganAnew,
}
