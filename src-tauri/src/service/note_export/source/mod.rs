//! A note as the exporter reads it: its Markdown, in which everything a
//! Markdown parser does not know (formulas, [[links]], citations, LaTeX, bare
//! addresses) is a `Thing` with a sign in its place. So `_` in a formula
//! never becomes italics, and a `$` in code never a formula.
//!
//! In this order: blocks of formulas and LaTeX (`blocks.rs`), which only code
//! goes before; then what is within lines (`inline.rs`), outside of code,
//! HTML and addresses. The rules are those of the editor
//! (`note-editor/markdown/`). The note itself is never changed.

mod blocks;
mod cite;
mod formulas;
mod inline;
mod patch;

use std::ops::Range;

use pulldown_cmark::{Event, Options, Parser};

pub use self::cite::{Cited, Part};
pub use self::formulas::Named;
use self::patch::Patched;
use super::differences::{DifferenceKind, Differences};
use crate::domain::notes::equations;

pub fn options() -> Options {
    Options::ENABLE_TABLES
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_YAML_STYLE_METADATA_BLOCKS
}

#[derive(Debug, Clone, PartialEq)]
pub enum Thing {
    Formula {
        tex: String,
        is_block: bool,
        /// "eq:limit" of `{#eq:limit}`; only the first of that name has it.
        label: Option<String>,
    },
    /// `\eqref{eq:limit}` or `\ref{…}`, to an equation there is.
    Reference {
        command: &'static str,
        label: String,
    },
    /// `\newcommand{\R}{…}`: holds for all that comes after it.
    Definition(String),
    /// LaTeX that goes through as it is.
    Latex {
        tex: String,
        is_block: bool,
    },
    /// What is left of a link into the app.
    Words(String),
    /// `![[plot.png]]`
    Image {
        path: String,
        alt: String,
    },
    Cited(Cited),
    Address(String),
    /// One of the two `==` around marked text.
    Mark,
}

/// The two signs around the number of a thing, and the one for `==`, which
/// has to be punctuation to leave `==_a_==` in italics. None is in the note.
#[derive(Debug, Clone, Copy)]
struct Signs {
    open: char,
    close: char,
    mark: char,
}

impl Signs {
    fn not_in(text: &str) -> Self {
        // Private signs, but fonts with icons have some, too.
        let mut free = ('\u{e000}'..='\u{f8ff}').filter(|c| !text.contains(*c));
        let mut next = || free.next().unwrap_or('\u{fdd0}');
        let (open, close) = (next(), next());
        let marks = ['⹂', '⸿', '⸽', '⸾', '⸎', '⁜', '※'];
        let mark = marks.into_iter().find(|c| !text.contains(*c));
        Self {
            open,
            close,
            mark: mark.unwrap_or('⁂'),
        }
    }
}

pub struct Source {
    /// The Markdown to parse, with `options()`.
    pub text: String,
    /// The properties at the top, YAML.
    pub top: Option<String>,
    things: Vec<Thing>,
    signs: Signs,
    names: Vec<Named>,
    first: Patched,
    second: Patched,
}

/// A piece of the text of a parsed `Source`.
pub enum Piece<'a> {
    Text(&'a str),
    Thing(&'a Thing),
}

impl Source {
    pub fn read(note: &str, differences: &mut Differences) -> Self {
        let signs = Signs::not_in(note);
        let (found, names) = blocks::find(note, differences);
        let mut things = Vec::new();
        let mut take = |found: Vec<(Range<usize>, Found)>| {
            let mut parts = Vec::new();
            for (range, found) in found {
                let thing = match found {
                    Found::Text(text) => {
                        parts.push((range, text));
                        continue;
                    }
                    Found::Thing(Thing::Mark) => {
                        parts.push((range, signs.mark.into()));
                        continue;
                    }
                    Found::Thing(thing) => thing,
                };
                parts.push((
                    range,
                    format!("{}{}{}", signs.open, things.len(), signs.close),
                ));
                things.push(thing);
            }
            parts
        };
        let first = Patched::new(note, &take(found));
        let labels: Vec<_> = names.iter().map(|name| name.label.clone()).collect();
        let definitions = equations::definitions(note);
        for definition in &definitions {
            if let Some(name) = formulas::hides_numbers(definition) {
                let at = note.find(definition.as_str()).unwrap_or(0);
                let word = format!("\\{name}");
                let kind = DifferenceKind::HiddenNumbers;
                differences.add(kind, &word, at, at + definition.len());
            }
        }
        let known = inline::Known {
            labels: &labels,
            definitions: &definitions,
        };
        let found = inline::find(&first.text, &known, &mut |kind, word, range| {
            let (from, to) = (first.before(range.start), first.before(range.end));
            differences.add(kind, word, from, to);
        });
        let second = Patched::new(&first.text, &take(found));
        let mut source = Self {
            text: second.text.clone(),
            top: None,
            things,
            signs,
            names,
            first,
            second,
        };
        source.top = source.properties();
        source
    }

    fn properties(&self) -> Option<String> {
        let mut events = Parser::new_ext(&self.text, options());
        if !matches!(
            events.next(),
            Some(Event::Start(pulldown_cmark::Tag::MetadataBlock(_)))
        ) {
            return None;
        }
        match events.next() {
            Some(Event::Text(yaml)) => Some(yaml.into_string()),
            _ => None,
        }
    }

    /// The bytes of the note that became `range` of `text`.
    pub fn in_note(&self, range: &Range<usize>) -> Range<usize> {
        let at = |at| self.first.before(self.second.before(at));
        at(range.start)..at(range.end)
    }

    /// Text the parser gave, with its things.
    pub fn pieces<'a>(&'a self, text: &'a str) -> Vec<Piece<'a>> {
        let mut pieces = Vec::new();
        let mut rest = text;
        while let Some(at) = rest.find([self.signs.open, self.signs.mark]) {
            if at > 0 {
                pieces.push(Piece::Text(&rest[..at]));
            }
            let from = &rest[at..];
            if from.starts_with(self.signs.mark) {
                pieces.push(Piece::Thing(&Thing::Mark));
                rest = &from[self.signs.mark.len_utf8()..];
                continue;
            }
            let inner = &from[self.signs.open.len_utf8()..];
            let end = inner.find(self.signs.close).unwrap_or(inner.len());
            let thing = inner[..end].parse().ok();
            let thing = thing.and_then(|n: usize| self.things.get(n));
            pieces.extend(thing.map(Piece::Thing));
            rest = inner[end..]
                .strip_prefix(self.signs.close)
                .unwrap_or_default();
        }
        if !rest.is_empty() {
            pieces.push(Piece::Text(rest));
        }
        pieces
    }

    /// The same as plain words, for a caption or an address.
    pub fn plain(&self, text: &str) -> String {
        let words = |piece| match piece {
            Piece::Text(text) => text.to_string(),
            Piece::Thing(Thing::Formula { tex, .. }) => format!("${tex}$"),
            Piece::Thing(Thing::Latex { tex, .. }) => tex.clone(),
            Piece::Thing(Thing::Words(words) | Thing::Address(words)) => words.clone(),
            Piece::Thing(Thing::Image { alt, .. }) => alt.clone(),
            Piece::Thing(Thing::Cited(cited)) => cited.written.clone(),
            Piece::Thing(Thing::Reference { command, label }) => format!("\\{command}{{{label}}}"),
            Piece::Thing(Thing::Mark | Thing::Definition(_)) => String::new(),
        };
        self.pieces(text).into_iter().map(words).collect()
    }

    /// The names of the equations that have a number.
    pub fn equations(&self) -> &[Named] {
        &self.names
    }
}

/// What takes the place of a part of the note.
enum Found {
    Thing(Thing),
    Text(String),
}

/// Tells of a difference in the text that is being read.
type Tell<'a> = &'a mut dyn FnMut(DifferenceKind, &str, Range<usize>);

#[cfg(test)]
mod tests;
