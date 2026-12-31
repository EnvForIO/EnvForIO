//! Notes that name another one without a link to it, and making those words a
//! link. Which words count is in `domain::notes::unlinked`.
//!
//! Looking for a name goes through every text, so it is done without holding
//! up the notes, and only until there are enough to show. Making a link
//! changes one place in a note that may be open here or in another program:
//! that place is looked for again in the file as it is by then.

use std::cmp::Reverse;
use std::sync::Arc;

use super::arrange::known;
use super::{Body, News, Notes};
use crate::domain::notes::context::sentence;
use crate::domain::notes::links::{Kind, Link};
use crate::domain::notes::places::Places;
use crate::domain::notes::templates::is_template;
use crate::domain::notes::unlinked::{mentions, with_link, MentionPlace, Name};
use crate::domain::notes::{note_name, without_md};
use crate::entity::note::{LinkedMention, UnlinkedMention, UnlinkedNote, UnlinkedNotes};
use crate::errors::{AppError, AppResult};

fn changed() -> AppError {
    AppError::refused("error.links.mentionChanged")
}

/// What to write in the note `from` for a link to `path`, if that works.
fn insert(places: &Places, from: &str, path: &str) -> Option<String> {
    let insert = places.wiki_to(from, path);
    (places.wiki(from, &insert) == Some(path)).then_some(insert)
}

impl Notes {
    /// Sentences that name the note at `path` without a link, `most` of them,
    /// those of the note changed last first.
    pub fn unlinked(&self, path: &str, most: usize) -> UnlinkedNotes {
        let mut result = UnlinkedNotes {
            notes: Vec::new(),
            has_more: false,
        };
        let name = without_md(path).and_then(|_| Name::of(note_name(path)));
        let Some(name) = name.filter(|_| !is_template(path)) else {
            return result;
        };
        let (places, mut others): (Arc<Places>, Vec<(_, String, Arc<Body>)>) = {
            let state = self.state();
            let Some(folder) = &state.folder else {
                return result;
            };
            let others = folder.notes.iter().filter(|(other, _)| *other != path);
            let others = others.filter_map(|(other, entry)| {
                let body = entry.body.clone()?;
                Some((entry.stat.modified, other.clone(), body))
            });
            (folder.places().clone(), others.collect())
        };
        others.retain(|(_, _, body)| name.may_be_in(&body.text));
        others.retain(|(_, other, _)| !is_template(other));
        others.sort_by_key(|(modified, _, _)| Reverse(*modified));
        let longer = name.longer(places.names());
        let mut count = 0;
        for (_, other, body) in &others {
            let Some(insert) = insert(&places, other, path) else {
                continue;
            };
            let text = &body.text;
            let leads = |link: &Link| places.resolve(other, link) == Some(path);
            let found = mentions(text, &body.links, &body.unsure, &name, &longer, leads);
            let mut in_note = Vec::new();
            for at in found {
                if with_link(text, &at, &insert).is_none() {
                    continue;
                }
                if count == most {
                    result.has_more = true;
                    break;
                }
                count += 1;
                // As if it was a link already, to be shown like those.
                let mut links = body.links.clone();
                let index = links.partition_point(|link| link.at.start < at.start);
                let link = Link {
                    kind: Kind::Wiki,
                    target: insert.clone(),
                    label: at.clone(),
                    heading: None,
                    whole: at.clone(),
                    at: at.start..at.start,
                };
                links.insert(index, link);
                in_note.push(UnlinkedMention {
                    sentence: sentence(text, &links, index),
                    place: MentionPlace::of(text, &at),
                });
            }
            if !in_note.is_empty() {
                result.notes.push(UnlinkedNote {
                    path: other.clone(),
                    mentions: in_note,
                });
            }
            if result.has_more {
                break;
            }
        }
        result
    }

    /// Makes the words at `place` in the note `other` a link to `path`.
    pub fn link_mention(
        &self,
        other: &str,
        place: &MentionPlace,
        path: &str,
    ) -> AppResult<LinkedMention> {
        let name = Name::of(note_name(path)).ok_or_else(changed)?;
        let made = std::cell::RefCell::new(None);
        self.change(other, |places, text| {
            let insert = insert(places, other, path).ok_or_else(changed)?;
            let found = crate::domain::notes::links::find(text);
            let leads = |link: &Link| places.resolve(other, link) == Some(path);
            let longer = name.longer(places.names());
            let all = mentions(text, &found.links, &found.unsure, &name, &longer, leads);
            let is_same = |at: &&std::ops::Range<usize>| {
                let now = MentionPlace::of(text, at);
                now.line == place.line && now.at == place.at
            };
            let same: Vec<_> = all.iter().filter(is_same).collect();
            let nth = same
                .iter()
                .find(|at| MentionPlace::of(text, at).nth == place.nth);
            let at = nth.or(same.last()).copied().ok_or_else(changed)?;
            let new = with_link(text, at, &insert).ok_or_else(changed)?;
            *made.borrow_mut() = Some(LinkedMention {
                path: other.to_string(),
                place: MentionPlace::of(&new, &(at.start..at.start)),
                before: place.line.clone(),
            });
            Ok(new)
        })?;
        made.into_inner().ok_or_else(changed)
    }

    /// Takes that back, if the line is as it was then.
    pub fn unlink_mention(&self, linked: &LinkedMention) -> AppResult<()> {
        self.change(&linked.path, |_, text| {
            let line = linked.place.line_in(text).ok_or_else(changed)?;
            let (before, after) = (&text[..line.start], &text[line.end..]);
            Ok(format!("{before}{}{after}", linked.before))
        })
    }

    fn change(
        &self,
        path: &str,
        change: impl Fn(&Places, &str) -> AppResult<String>,
    ) -> AppResult<()> {
        let mut state = self.state();
        let folder = state.open_folder()?;
        known(folder, path)?;
        let places = folder.places().clone();
        let result = state.change(path, &self.desk, |text| change(&places, text));
        state.remember(&self.app_data);
        drop(state);
        (self.tell)(News::Saved);
        result
    }
}
