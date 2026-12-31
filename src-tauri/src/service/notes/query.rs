//! Reading notes: the tree, search, who links here, what to link to.

use std::cmp::Reverse;

use chrono::{DateTime, Local};

use super::{refs, Notes, State};
use crate::domain::notes::context::sentence;
use crate::domain::notes::links::Link;
use crate::domain::notes::peek::{beginning, definitions};
use crate::domain::notes::places::{folded, Places};
use crate::domain::notes::search::Query;
use crate::domain::notes::templates::is_template;
use crate::domain::notes::{file_name, folder_of, join, note_name, without_md};
use crate::entity::note::{
    LinkKind, LinkSuggestion, LinkTarget, LinkingNote, NoteHit, NoteHits, NotePeek, NoteTree,
};
use crate::errors::{AppError, AppResult};

const MOST_HITS: usize = 50;
const MOST_SUGGESTED: usize = 8;

impl Notes {
    pub fn tree(&self) -> NoteTree {
        let state = self.state();
        let folder = state.folder.as_ref();
        NoteTree {
            folders: folder.map_or(Vec::new(), |f| f.folders.iter().cloned().collect()),
            notes: folder.map_or(Vec::new(), |f| f.notes.keys().cloned().collect()),
        }
    }

    /// The beginning of a note, or of the part under a heading. From memory:
    /// it opens nothing to edit and reads no file.
    pub fn peek(&self, path: &str, heading: Option<&str>) -> AppResult<NotePeek> {
        let state = self.state();
        let entry = state
            .open_folder()?
            .notes
            .get(path)
            .ok_or_else(|| AppError::refused("error.notes.gone").with("path", path))?;
        let body = entry
            .body
            .as_ref()
            .ok_or_else(|| AppError::refused("error.notes.unreadable"))?;
        let changed = entry.stat.modified.map(DateTime::<Local>::from);
        // A heading just typed is not in the file yet.
        let typed = heading.and_then(|_| self.desk.unsaved_at(path));
        let whole = typed.as_ref().unwrap_or(&body.text);
        let (text, heading) = beginning(whole, heading);
        Ok(NotePeek {
            definitions: definitions(whole, &text),
            text,
            heading,
            changed_on: changed.map(|at| at.format("%Y-%m-%d").to_string()),
        })
    }

    /// The path and the text of each note whose text, as a reader sees it, is
    /// `wanted`, last changed first.
    pub fn texts_with(&self, wanted: impl Fn(&str) -> bool) -> Vec<(String, String)> {
        let mut notes: Vec<_> = {
            let state = self.state();
            let folder = state.folder.iter().flat_map(|f| &f.notes);
            folder
                .filter(|(path, _)| !is_template(path))
                .filter_map(|(path, entry)| {
                    Some((entry.stat.modified, path.clone(), entry.body.clone()?))
                })
                .collect()
        };
        notes.retain(|(_, _, body)| wanted(body.readable()));
        notes.sort_by_key(|(modified, _, _)| Reverse(*modified));
        let texts = notes.into_iter();
        texts
            .map(|(_, path, body)| (path, body.text.clone()))
            .collect()
    }

    /// Notes that have every word and every `#tag`: first those with all words
    /// in the name, then the others, last changed first.
    pub fn search(&self, search: &str) -> NoteHits {
        let state = self.state();
        // What is shown of a note may have a tag in it, too.
        let (Some(folder), Some(shown)) = (&state.folder, Query::new(search)) else {
            return NoteHits {
                hits: Vec::new(),
                total: 0,
            };
        };
        let asked = state.asked(search);
        let query = Query::new(&asked.words);
        let text = |entry: &'_ super::folder::Entry| entry.body.clone();
        let mut found: Vec<_> = folder
            .notes
            .iter()
            .map(|(path, entry)| (path, entry.stat.modified, text(entry)))
            .filter(|(path, _, body)| {
                let tags = body.as_ref().map_or(&[][..], |b| &b.tags);
                !asked.has_tags() || (asked.is_in(tags) && !is_template(path))
            })
            .filter(|(path, _, body)| {
                let text = body.as_ref().map_or("", |b| b.readable());
                query
                    .as_ref()
                    .is_none_or(|q| q.matches(note_name(path), text))
            })
            .collect();
        let in_name = |path: &str| query.as_ref().is_some_and(|q| q.in_name(note_name(path)));
        found.sort_by_cached_key(|(path, modified, _)| (!in_name(path), Reverse(*modified)));
        NoteHits {
            total: u32::try_from(found.len()).unwrap_or(u32::MAX),
            hits: found
                .into_iter()
                .take(MOST_HITS)
                .map(|(path, _, body)| NoteHit {
                    path: path.clone(),
                    name: shown.marked(note_name(path)),
                    line: body.map_or(Vec::new(), |b| shown.line(b.readable())),
                })
                .collect(),
        }
    }

    /// The notes that link to the note at `path`, last changed first.
    pub fn linked_from(&self, path: &str) -> Vec<LinkingNote> {
        let name = folded(note_name(path));
        // Cheap, and wrong for hardly any link: most lead elsewhere.
        let maybe = |target: &str| {
            let last = folded(file_name(target));
            last == name || without_md(&last) == Some(name.as_str())
        };
        self.linking(|places, other, link| {
            other != path && maybe(&link.target) && places.resolve(other, link) == Some(path)
        })
    }

    /// The notes with a reference (see `refs`) that `leads` to one thing,
    /// last changed first.
    pub fn referring(&self, leads: impl Fn(&str) -> bool) -> Vec<LinkingNote> {
        self.linking(|_, _, link| leads(&refs::reference_of(link)))
    }

    fn linking(&self, leads: impl Fn(&Places, &str, &Link) -> bool) -> Vec<LinkingNote> {
        let state = self.state();
        let Some(folder) = &state.folder else {
            return Vec::new();
        };
        let places = folder.places();
        let mut linking = Vec::new();
        for (other, entry) in folder.notes.iter().filter(|(path, _)| !is_template(path)) {
            let Some(body) = &entry.body else {
                continue;
            };
            let sentences: Vec<_> = body
                .links
                .iter()
                .enumerate()
                .filter(|(_, link)| leads(places, other, link))
                .map(|(i, _)| sentence(&body.text, &body.links, i))
                .collect();
            if !sentences.is_empty() {
                let note = LinkingNote {
                    path: other.clone(),
                    sentences,
                };
                linking.push((Reverse(entry.stat.modified), note));
            }
        }
        linking.sort_by_key(|(modified, _)| *modified);
        linking.into_iter().map(|(_, note)| note).collect()
    }

    /// Notes to link to from the note `from`: with `search` in the name, or
    /// the last changed ones when it is empty.
    pub fn suggest(&self, from: &str, search: &str) -> Vec<LinkSuggestion> {
        let state = self.state();
        let Some(folder) = &state.folder else {
            return Vec::new();
        };
        let start = folded(search.trim());
        let query = Query::new(search);
        let mut found: Vec<_> = folder
            .notes
            .iter()
            .filter(|(path, _)| *path != from && !is_template(path))
            .filter(|(path, _)| {
                query
                    .as_ref()
                    .is_none_or(|q| q.in_name(without_md(path).unwrap_or(path)))
            })
            .map(|(path, entry)| {
                let name = folded(note_name(path));
                (
                    !name.starts_with(&start),
                    Reverse(entry.stat.modified),
                    path,
                )
            })
            .collect();
        found.sort();
        let suggestion = |path: &String| {
            let insert = folder.places().wiki_to(from, path);
            LinkSuggestion {
                // With its folder where the name alone is not enough.
                label: insert.clone(),
                about: String::new(),
                insert,
                kind: LinkKind::Note,
            }
        };
        let first = found.into_iter().take(MOST_SUGGESTED);
        first.map(|(_, _, path)| suggestion(path)).collect()
    }

    /// Where a link to a file leads, given as it is written in `from`.
    pub fn follow(&self, from: &str, target: &str) -> AppResult<LinkTarget> {
        let state = self.state();
        let places: &Places = state.open_folder()?.places();
        let target = target.split(['#', '^']).next().unwrap_or(target).trim();
        if target.is_empty() {
            return Ok(LinkTarget::Note { path: from.into() }); // a heading in it
        }
        let found = places
            .wiki(from, target)
            .or_else(|| places.written(from, target));
        Ok(match found {
            Some(path) if state.is_note(path) => LinkTarget::Note { path: path.into() },
            Some(path) => LinkTarget::File { path: path.into() },
            None => LinkTarget::Missing {
                path: missing(from, target),
            },
        })
    }
}

/// Where the note that `target` names in the note `from` would be made.
pub(super) fn missing(from: &str, target: &str) -> String {
    let name = without_md(target).unwrap_or(target);
    let folder = match name.contains('/') {
        true => "",
        false => folder_of(from),
    };
    join(folder, &format!("{name}.md"))
}

impl State {
    pub(super) fn is_note(&self, path: &str) -> bool {
        self.folder
            .as_ref()
            .is_some_and(|f| f.notes.contains_key(path))
    }
}
