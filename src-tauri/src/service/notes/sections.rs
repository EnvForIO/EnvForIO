//! Links to a part of a note, `[[Note#Heading]]`: which headings there are to
//! link to, and the links after the words of some were changed.
//!
//! The words of a heading change with every letter typed, so nothing here is
//! done by itself: the window asks how many links there are when the user has
//! left the heading, and updates them when the user says so.

use std::collections::BTreeSet;

use super::arrange::known;
use super::relink::Update;
use super::{Notes, State};
use crate::domain::notes::heading_links::{count, retitle, Retitled};
use crate::domain::notes::headings::{key, link_to, read, Heading};
use crate::domain::notes::links::Link;
use crate::domain::notes::note_name;
use crate::domain::notes::places::{folded, Places};
use crate::entity::note::{HeadingChange, HeadingLinks, HeadingSuggestion, UpdatedLinks};
use crate::errors::{AppError, AppResult};

const MOST_SUGGESTED: usize = 50;

fn changed() -> AppError {
    AppError::refused("error.links.headingChanged")
}

/// What the window tells, when it fits together.
fn change_of(change: &HeadingChange) -> AppResult<Retitled<'_>> {
    let place = |now: &Option<u32>| {
        let index = now.map(|now| usize::try_from(now).unwrap_or(usize::MAX));
        let is_there = index.is_none_or(|index| index < change.after.len());
        is_there.then_some(index)
    };
    let now: Option<Vec<_>> = change.now.iter().map(place).collect();
    let now = now.filter(|now| now.len() == change.before.len());
    Ok(Retitled {
        before: &change.before,
        after: &change.after,
        now: now.ok_or_else(changed)?,
    })
}

/// The same change up to `now`, the headings the note has by the time the
/// user has answered. None when one with other words is not there any more.
fn up_to<'a>(change: &Retitled<'a>, now: &'a [Heading]) -> Option<Retitled<'a>> {
    let same = |all: &[Heading], heading: &Heading| -> Vec<usize> {
        (0..all.len()).filter(|i| all[*i] == *heading).collect()
    };
    let place = |is: usize| {
        let heading = &change.after[is];
        let (then, now) = (same(change.after, heading), same(now, heading));
        let nth = then.iter().position(|index| *index == is)?;
        // One more or less: who knows which one it is.
        (then.len() == now.len()).then(|| now[nth])
    };
    let mut places = Vec::new();
    for (heading, is) in change.before.iter().zip(&change.now) {
        let found = is.and_then(place);
        let is_changed = is.is_some_and(|is| change.after[is].words != heading.words);
        if is_changed && found.is_none() {
            return None;
        }
        places.push(found);
    }
    Some(Retitled {
        before: change.before,
        after: now,
        now: places,
    })
}

/// Whether `link` in the note `from` leads to the note at `path`.
fn leads(places: &Places, from: &str, link: &Link, path: &str) -> bool {
    match link.at.is_empty() {
        true => from == path,
        false => places.resolve(from, link) == Some(path),
    }
}

impl Notes {
    /// The headings to offer for `[[Name#part` in the note `from`, given
    /// without the brackets. None when the name is none of a note.
    pub fn suggest_headings(&self, from: &str, search: &str) -> Option<Vec<HeadingSuggestion>> {
        let (name, part) = search.split_once('#')?;
        let (path, text) = {
            let state = self.state();
            let folder = state.folder.as_ref()?;
            let path = match name.trim() {
                "" => from,
                name => folder.places().wiki(from, name)?,
            };
            let entry = folder.notes.get(path)?;
            let text = self.desk.unsaved_at(path);
            let text = text.or_else(|| Some(entry.body.as_ref()?.text.clone()))?;
            (path.to_string(), text)
        };
        let all: Vec<Heading> = read(&text)
            .into_iter()
            .map(|(heading, _)| heading)
            .collect();
        let wanted = key(part);
        let offer = |index: usize| {
            let heading = &all[index];
            let insert = link_to(&all, index)?;
            // The name of the note once more: that is a link to the note.
            let is_title = index == 0 && folded(&heading.words) == folded(note_name(&path));
            let above = insert.rsplit_once('#').map_or("", |(above, _)| above);
            let is_wanted = key(&heading.words).contains(&wanted) || key(&insert).contains(&wanted);
            (is_wanted && !is_title).then(|| HeadingSuggestion {
                words: heading.words.clone(),
                level: heading.level,
                above: above.to_string(),
                insert: insert.clone(),
            })
        };
        Some(
            (0..all.len())
                .filter_map(offer)
                .take(MOST_SUGGESTED)
                .collect(),
        )
    }

    /// How many links led to the headings and do not any more.
    pub fn heading_links(&self, path: &str, change: &HeadingChange) -> AppResult<HeadingLinks> {
        let change = change_of(change)?;
        let state = self.state();
        let folder = state.open_folder()?;
        let places = folder.places();
        let mut headings = BTreeSet::new();
        let mut links = 0;
        for (other, entry) in &folder.notes {
            let Some(body) = &entry.body else { continue };
            let leads = |link: &Link| leads(places, other, link, path);
            links += count(&change, &body.text, &body.links, leads, &mut headings);
        }
        let number = |count: usize| u32::try_from(count).unwrap_or(u32::MAX);
        Ok(HeadingLinks {
            links: number(links),
            headings: number(headings.len()),
        })
    }

    /// Makes them lead there again, in the way a rename of a note does.
    pub fn update_heading_links(
        &self,
        path: &str,
        change: &HeadingChange,
    ) -> AppResult<UpdatedLinks> {
        let change = change_of(change)?;
        self.arrange(|state| state.retitle(path, &change, &self.desk))
    }
}

impl State {
    fn retitle(
        &mut self,
        path: &str,
        change: &Retitled,
        desk: &super::Desk,
    ) -> AppResult<UpdatedLinks> {
        let folder = self.open_folder()?;
        known(folder, path)?;
        // Time has passed since the question: the headings must still be there.
        let body = folder.notes.get(path).and_then(|entry| entry.body.as_ref());
        let text = body.map_or("", |body| body.text.as_str());
        let now: Vec<Heading> = read(text).into_iter().map(|(heading, _)| heading).collect();
        let change = &up_to(change, &now).ok_or_else(changed)?;
        let places = folder.places();
        let (mut updates, mut links, mut not_relinked) = (Vec::new(), 0, Vec::new());
        for (other, entry) in &folder.notes {
            let Some(body) = &entry.body else { continue };
            let found = body.found();
            let made = retitle(change, &body.text, &found, |link| {
                leads(places, other, link, path)
            });
            if made.is_unsure {
                not_relinked.push(other.clone());
            }
            if let Some(text) = made.text {
                links += made.swaps.len();
                updates.push(Update {
                    path: other.clone(),
                    before: body.version,
                    text,
                    swaps: made.swaps,
                });
            }
        }
        not_relinked.extend(self.update_links(updates, desk).1);
        not_relinked.sort();
        not_relinked.dedup();
        Ok(UpdatedLinks {
            links: u32::try_from(links).unwrap_or(u32::MAX),
            not_relinked,
        })
    }
}
