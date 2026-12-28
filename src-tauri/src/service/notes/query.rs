//! Reading notes: the tree, search, who links here, what to link to.

use std::cmp::Reverse;

use super::{Notes, State};
use crate::domain::notes::context::sentence;
use crate::domain::notes::places::Places;
use crate::domain::notes::search::Query;
use crate::domain::notes::{file_name, folder_of, join, note_name, without_md};
use crate::entity::note::{
    LinkKind, LinkSuggestion, LinkTarget, LinkingNote, NoteHit, NoteHits, NoteTree,
};
use crate::errors::AppResult;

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

    /// Notes that have every word: first those with all in the name, then
    /// the others, last changed first.
    pub fn search(&self, search: &str) -> NoteHits {
        let state = self.state();
        let (Some(folder), Some(query)) = (&state.folder, Query::new(search)) else {
            return NoteHits {
                hits: Vec::new(),
                total: 0,
            };
        };
        let text = |entry: &'_ super::folder::Entry| entry.body.clone();
        let mut found: Vec<_> = folder
            .notes
            .iter()
            .map(|(path, entry)| (path, entry.stat.modified, text(entry)))
            .filter(|(path, _, body)| {
                let text = body.as_ref().map_or("", |b| b.text.as_str());
                query.matches(note_name(path), text)
            })
            .collect();
        found.sort_by_cached_key(|(path, modified, _)| {
            (!query.in_name(note_name(path)), Reverse(*modified))
        });
        NoteHits {
            total: u32::try_from(found.len()).unwrap_or(u32::MAX),
            hits: found
                .into_iter()
                .take(MOST_HITS)
                .map(|(path, _, body)| NoteHit {
                    path: path.clone(),
                    name: query.marked(note_name(path)),
                    line: body.map_or(Vec::new(), |b| query.line(&b.text)),
                })
                .collect(),
        }
    }

    /// The notes that link to the note at `path`, last changed first.
    pub fn linked_from(&self, path: &str) -> Vec<LinkingNote> {
        let state = self.state();
        let Some(folder) = &state.folder else {
            return Vec::new();
        };
        let places = folder.places();
        let name = note_name(path).to_lowercase();
        // Cheap, and wrong for hardly any link: most lead elsewhere.
        let maybe = |target: &str| {
            let last = file_name(target).to_lowercase();
            last == name || without_md(&last) == Some(name.as_str())
        };
        let mut linking = Vec::new();
        for (other, entry) in &folder.notes {
            let Some(body) = entry.body.as_ref().filter(|_| other != path) else {
                continue;
            };
            let sentences: Vec<_> = body
                .links
                .iter()
                .enumerate()
                .filter(|(_, link)| maybe(&link.target))
                .filter(|(_, link)| places.resolve(other, link) == Some(path))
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
        let start = search.trim().to_lowercase();
        let query = Query::new(search);
        let mut found: Vec<_> = folder
            .notes
            .iter()
            .filter(|(path, _)| *path != from)
            .filter(|(path, _)| {
                query
                    .as_ref()
                    .is_none_or(|q| q.in_name(without_md(path).unwrap_or(path)))
            })
            .map(|(path, entry)| {
                let name = note_name(path).to_lowercase();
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
            None => {
                let name = without_md(target).unwrap_or(target);
                let folder = match name.contains('/') {
                    true => "",
                    false => folder_of(from),
                };
                LinkTarget::Missing {
                    path: join(folder, &format!("{name}.md")),
                }
            }
        })
    }
}

impl State {
    fn is_note(&self, path: &str) -> bool {
        self.folder
            .as_ref()
            .is_some_and(|f| f.notes.contains_key(path))
    }
}
