//! Notes made from templates, see `service::note_templates`.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::note::LinkTarget;

/// What a template can be filled from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum TemplateKind {
    Run,
    Paper,
    Idea,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NoteTemplate {
    pub path: String,
    pub name: String,
    pub kind: Option<TemplateKind>,
    /// The name of a note made now, where the template needs no title for it.
    pub note_name: Option<String>,
    /// One EnvForIO brings along, which is not in the folder yet.
    pub is_first: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NoteTemplates {
    pub folder: String,
    pub templates: Vec<NoteTemplate>,
}

/// A note as it is asked for.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TemplatedNote {
    pub template: String, // its path
    /// The title, or the whole name where the template needs none; "" for
    /// that of `about`.
    pub title: String,
    pub about: Option<LinkTarget>,
    /// Where it goes when the template does not say.
    pub folder: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NoteDraft {
    pub folder: String,
    /// None: it has no name yet.
    pub path: Option<String>,
    /// A note that is there already, and is opened instead.
    pub there: Option<String>,
    /// That one was written about the same thing.
    pub is_its: bool,
    pub text: String, // of the note there, or of the new one
}

/// A note that was made, or was there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WrittenNote {
    pub path: String,
    pub is_new: bool,
    pub template: String, // its name
    /// The text up to the first empty part of a new one.
    pub after: Option<String>,
    /// What the run showed was changed since, and is not in the note.
    pub has_news: bool,
}

/// Something to fill a template from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct TemplateChoice {
    pub target: LinkTarget,
    pub title: String,
    pub about: String, // a run's day, a paper's authors and year
}
