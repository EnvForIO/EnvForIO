//! Zotero without the network: what an item and a collection are, and links
//! that open one in Zotero. Reading its JSON is in `parse`, which paper is
//! which item in `matching`.

mod highlights;
mod matching;
mod parse;

pub use highlights::{highlights, owner, Highlight};
pub use matching::{pair, works, Ids};
pub use parse::{collections, groups, items, strip_control};

use serde::Serialize;
use specta::Type;

use super::paper_ref::PaperMeta;

#[derive(Debug, Clone, PartialEq)]
pub struct Item {
    pub key: String,
    pub meta: PaperMeta, // the title is empty when Zotero has none
    pub citation_key: Option<String>,
    pub pdf_key: Option<String>,
    pub added_at: String,
    pub collections: Vec<String>,
    pub file_type: Option<FileType>, // a file dropped in without details
}

/// A file Zotero can open in its reader.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum FileType {
    Pdf,
    Epub,
    Snapshot,
}

impl FileType {
    pub const ALL: [Self; 3] = [Self::Pdf, Self::Epub, Self::Snapshot];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Pdf => "Pdf",
            Self::Epub => "Epub",
            Self::Snapshot => "Snapshot",
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Collection {
    pub key: String,
    pub name: String,
    pub parent: Option<String>,
}

/// Zotero's keys are 8 capitals and digits. Checked before one goes into a link.
pub fn is_key(key: &str) -> bool {
    key.len() == 8
        && key
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
}

// ---------------------------------------------------------------------------
// Keys in groups. A key is unique only within a library, so everywhere in
// EnvForIO one from a group is "<group>/<key>"; a bare one is in My Library.

fn in_group(group: i64, key: &mut String) {
    *key = format!("{group}/{key}");
}

impl Item {
    pub fn put_in_group(&mut self, group: i64) {
        in_group(group, &mut self.key);
        self.pdf_key.iter_mut().for_each(|k| in_group(group, k));
        self.collections.iter_mut().for_each(|k| in_group(group, k));
    }
}

impl Collection {
    pub fn put_in_group(&mut self, group: i64) {
        in_group(group, &mut self.key);
        self.parent.iter_mut().for_each(|k| in_group(group, k));
    }
}

/// "library/items/ABCD2345" or "groups/123/items/ABCD2345".
fn path(key: &str) -> Option<String> {
    match key.split_once('/') {
        None => is_key(key).then(|| format!("library/items/{key}")),
        Some((group, key)) => {
            let is_group = !group.is_empty() && group.bytes().all(|b| b.is_ascii_digit());
            (is_group && is_key(key)).then(|| format!("groups/{group}/items/{key}"))
        }
    }
}

/// Shows an item in Zotero's window.
pub fn item_link(key: &str) -> Option<String> {
    Some(format!("zotero://select/{}", path(key)?))
}

/// Opens an attachment in Zotero's reader; not only a PDF, despite the name.
pub fn pdf_link(attachment_key: &str) -> Option<String> {
    Some(format!("zotero://open-pdf/{}", path(attachment_key)?))
}

/// Opens an attachment at a page (of the file, counted from 1) and at a
/// highlight there: https://www.zotero.org/support/kb/item_uri
/// A Zotero that does not know the part after the "?" opens the file.
pub fn place_link(
    attachment_key: &str,
    page: Option<u32>,
    annotation: Option<&str>,
) -> Option<String> {
    let annotation = annotation.filter(|key| is_key(key));
    let page = page.map(|n| format!("page={n}"));
    let annotation = annotation.map(|key| format!("annotation={key}"));
    let places: Vec<String> = page.into_iter().chain(annotation).collect();
    let link = pdf_link(attachment_key)?;
    Some(match places.is_empty() {
        true => link,
        false => format!("{link}?{}", places.join("&")),
    })
}

#[cfg(test)]
mod tests;
