//! Tags and properties over all notes: which there are, for what is offered
//! while typing, and which notes a search for `#tag` is about. From memory;
//! templates count nowhere, what is in them is said of notes to come.

use std::cmp::Reverse;
use std::collections::{HashMap, HashSet};

use super::folder::Body;
use super::{Notes, State};
use crate::domain::notes::places::folded;
use crate::domain::notes::properties::PropertyKind;
use crate::domain::notes::tags::Tag;
use crate::domain::notes::templates::is_template;
use crate::entity::note_tag::{PropertyUse, TagUse};

const MOST_VALUES: usize = 40; // offered for one property
const LONGEST_VALUE: usize = 80; // characters; more is a text of its own

/// How often something was written in which way.
#[derive(Default)]
struct Written<'a>(HashMap<&'a str, u32>);

impl<'a> Written<'a> {
    fn add(&mut self, said: &'a str) {
        *self.0.entry(said).or_default() += 1;
    }

    /// The most usual way.
    fn usual(&self) -> String {
        let ways = self.0.iter();
        let usual = ways.max_by_key(|(way, count)| (**count, Reverse(**way)));
        usual.map_or(String::new(), |(way, _)| way.to_string())
    }

    /// All of them, the most used first.
    fn all(&self) -> Vec<String> {
        let mut all: Vec<_> = self.0.iter().collect();
        all.sort_by_key(|(way, count)| (Reverse(**count), **way));
        all.into_iter().map(|(way, _)| way.to_string()).collect()
    }
}

/// What a search asks for beside its words.
pub(super) struct Asked {
    keys: Vec<(String, bool)>, // of a tag; whether it is whole
    pub words: String,         // the rest
}

impl Asked {
    pub fn has_tags(&self) -> bool {
        !self.keys.is_empty()
    }

    pub fn is_in(&self, tags: &[Tag]) -> bool {
        self.keys.iter().all(|(key, is_whole)| {
            tags.iter().any(|tag| match is_whole {
                true => tag.is_in(key),
                false => tag.key.starts_with(key.as_str()),
            })
        })
    }
}

impl State {
    fn own_bodies(&self) -> impl Iterator<Item = &Body> {
        let notes = self.folder.iter().flat_map(|folder| &folder.notes);
        let own = notes.filter(|(path, _)| !is_template(path));
        own.filter_map(|(_, entry)| entry.body.as_deref())
    }

    /// The tags in a search, `#loss teacher`. One that no note has is still
    /// being typed when others begin so, and else a word like any other.
    pub(super) fn asked(&self, search: &str) -> Asked {
        let mut asked = Asked {
            keys: Vec::new(),
            words: String::new(),
        };
        for word in search.split_whitespace() {
            let tag = word.starts_with('#').then(|| Tag::new(word)).flatten();
            let in_use =
                |is: &dyn Fn(&Tag) -> bool| self.own_bodies().any(|b| b.tags.iter().any(is));
            match tag {
                Some(tag) if in_use(&|other| other.is_in(&tag.key)) => {
                    asked.keys.push((tag.key, true));
                }
                Some(tag) if in_use(&|other| other.key.starts_with(&tag.key)) => {
                    asked.keys.push((tag.key, false));
                }
                _ => {
                    asked.words.push_str(word);
                    asked.words.push(' ');
                }
            }
        }
        asked
    }
}

impl Notes {
    /// Every tag in use, those of most notes first. A note with `#a/b` counts
    /// for `#a` too, as a search for that finds it.
    pub fn tags(&self) -> Vec<TagUse> {
        let state = self.state();
        let mut found: HashMap<&str, (Written, u32)> = HashMap::new();
        let mut notes: HashMap<&str, u32> = HashMap::new();
        for body in state.own_bodies() {
            let mut keys = HashSet::new();
            for tag in &body.tags {
                found.entry(&tag.key).or_default().0.add(&tag.name);
                let above = tag.key.match_indices('/').map(|(at, _)| &tag.key[..at]);
                keys.extend(above.chain([tag.key.as_str()]));
            }
            keys.into_iter()
                .for_each(|key| *notes.entry(key).or_default() += 1);
        }
        for (key, (_, count)) in &mut found {
            *count = notes[key];
        }
        let mut tags: Vec<_> = found.into_iter().collect();
        tags.sort_by_key(|(key, (_, count))| (Reverse(*count), *key));
        let tags = tags.into_iter();
        tags.map(|(_, (written, count))| TagUse {
            name: written.usual(),
            count,
        })
        .collect()
    }

    /// The names of properties in use, those of most notes first, each with
    /// its values, the most used first.
    pub fn properties(&self) -> Vec<PropertyUse> {
        #[derive(Default)]
        struct Use<'a> {
            names: Written<'a>,
            kinds: HashMap<PropertyKind, u32>,
            values: Written<'a>,
            count: u32,
        }
        let state = self.state();
        let mut found: HashMap<String, Use> = HashMap::new();
        for property in state.own_bodies().flat_map(|body| &body.properties) {
            let used = found.entry(folded(&property.name)).or_default();
            used.names.add(&property.name);
            used.count += 1;
            let Some(kind) = property.kind else { continue };
            *used.kinds.entry(kind).or_default() += 1;
            // A day or a number is hardly ever the same again.
            if matches!(kind, PropertyKind::Text | PropertyKind::List) {
                let values = property.values.iter();
                let short = values.filter(|v| !v.is_empty() && v.chars().count() <= LONGEST_VALUE);
                short.for_each(|value| used.values.add(value));
            }
        }
        let mut used: Vec<_> = found.into_iter().collect();
        used.sort_by(|(a, x), (b, y)| y.count.cmp(&x.count).then_with(|| a.cmp(b)));
        let used = used.into_iter();
        used.map(|(_, used)| {
            let kind = used
                .kinds
                .iter()
                .max_by_key(|(kind, count)| (**count, **kind));
            let mut values = used.values.all();
            values.truncate(MOST_VALUES);
            PropertyUse {
                name: used.names.usual(),
                kind: kind.map(|(kind, _)| *kind),
                values,
            }
        })
        .collect()
    }
}
