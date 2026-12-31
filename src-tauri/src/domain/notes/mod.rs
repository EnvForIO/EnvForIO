//! What notes mean, without touching a disk or a database: which names a
//! file may have, how a file's bytes become text and back, the links in a
//! text, where they lead, and what to rewrite when a note moves.
//!
//! Paths of notes are written with `/` and start at the notes folder:
//! `Reading/Attention.md`.

pub mod cites;
pub mod compare;
pub mod context;
pub mod daily;
pub mod equations;
pub mod expiry;
pub mod formulas;
pub mod heading_links;
pub mod headings;
pub mod holds;
pub mod last_words;
pub mod links;
pub mod merge;
pub mod moves;
pub mod name;
pub mod nearness;
pub mod number;
pub mod peek;
pub mod places;
pub mod properties;
pub mod search;
pub mod tags;
pub mod templates;
pub mod text;
pub mod todos;
pub mod unlinked;
pub mod week;
pub mod week_draft;

/// The folder of a path, "" at the top.
pub fn folder_of(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(folder, _)| folder)
}

/// The last part of a path.
pub fn file_name(path: &str) -> &str {
    path.rsplit_once('/').map_or(path, |(_, name)| name)
}

/// A note's name: its file name without `.md`.
pub fn note_name(path: &str) -> &str {
    let name = file_name(path);
    without_md(name).unwrap_or(name)
}

/// The path without `.md`, or None when it does not end in it.
pub fn without_md(path: &str) -> Option<&str> {
    let cut = path.len().checked_sub(3)?;
    (path.is_char_boundary(cut) && path[cut..].eq_ignore_ascii_case(".md")).then(|| &path[..cut])
}

/// `name` inside `folder`, which may be "".
pub fn join(folder: &str, name: &str) -> String {
    if folder.is_empty() {
        name.to_string()
    } else {
        format!("{folder}/{name}")
    }
}

/// Whether `path` is `folder` or inside it.
pub fn is_within(path: &str, folder: &str) -> bool {
    path.strip_prefix(folder)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with('/') || folder.is_empty())
}
