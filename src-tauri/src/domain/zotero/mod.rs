//! Zotero without the network: what an item and a collection are, and links
//! that open one in Zotero. Reading its JSON is in `parse`, which paper is
//! which item in `matching`.

mod matching;
mod parse;

pub use matching::{pair, Ids};
pub use parse::{collections, items, strip_control};

use super::paper_ref::PaperMeta;

#[derive(Debug, Clone, PartialEq)]
pub struct Item {
    pub key: String,
    pub meta: PaperMeta, // the title is empty when Zotero has none
    pub citation_key: Option<String>,
    pub pdf_key: Option<String>,
    pub added_at: String,
    pub collections: Vec<String>,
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

/// Shows an item in Zotero's window.
pub fn item_link(key: &str) -> Option<String> {
    is_key(key).then(|| format!("zotero://select/library/items/{key}"))
}

/// Opens an attachment in Zotero's reader.
pub fn pdf_link(attachment_key: &str) -> Option<String> {
    is_key(attachment_key).then(|| format!("zotero://open-pdf/library/items/{attachment_key}"))
}

#[cfg(test)]
mod tests;
