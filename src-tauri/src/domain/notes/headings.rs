//! The headings of a note, and which one a link means: `[[Note#Heading]]`,
//! or `[[Note#Method#Loss]]` for the Loss below Method.
//!
//! Notable rules:
//! - a heading can hold signs that a link cannot (`|`, `#`, `]`). As in
//!   Obsidian, those are left out of the link, and signs count for nothing
//!   when the heading is looked for. One that is the same to the letter goes
//!   first. Its words count as they are written and as one reads them:
//!   `## [Data](a.md) $x$` is "Data $x$"
//! - of two with the same words the first one is meant; the way to the other
//!   names one above it
//! - only lines that begin with `#` are headings: see `markdown/language.ts`
//!
//! The editor finds them by the same rules (`note-editor/headings/find.ts`);
//! both are tested with `heading_cases.json`.

use std::ops::Range;
use std::sync::LazyLock;

use pulldown_cmark::{Event, Options, Parser};
use regex::Regex;
use serde::{Deserialize, Serialize};
use specta::Type;

use super::equations;
use super::formulas;
use super::links::{touches, Areas};
use super::places::folded;

/// A heading by its words, as they are written in the note.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct Heading {
    pub level: u8,
    pub words: String,
}

/// The headings of a note with where each one's line is.
pub fn read(text: &str) -> Vec<(Heading, Range<usize>)> {
    // Most lines of most notes are none: no need for the parser then.
    if !text
        .lines()
        .any(|line| line.contains("# ") || line.ends_with('#'))
    {
        return Vec::new();
    }
    read_in(text, &Areas::of(text))
}

pub(super) fn read_in(text: &str, areas: &Areas) -> Vec<(Heading, Range<usize>)> {
    let hidden = match formulas::may_have(text) {
        true => equations::blocks(text, &areas.without_formulas),
        false => Vec::new(),
    };
    let mut found = Vec::new();
    for (level, range) in &areas.headings {
        let line = text[range.clone()].trim_end();
        let at = range.start..range.start + line.len();
        if hidden.iter().any(|(formula, _)| touches(formula, &at)) {
            continue;
        }
        let words = words(line);
        if !words.is_empty() {
            let words = words.to_string();
            let level = *level;
            found.push((Heading { level, words }, at));
        }
    }
    found
}

/// "Method" of `## Method ##`.
fn words(line: &str) -> &str {
    let words = line.trim_start_matches('#').trim();
    let open = words.trim_end_matches('#');
    match open.is_empty() || open.ends_with([' ', '\t']) {
        true => open.trim_end(),
        false => words, // "C#"
    }
}

/// From the line below the heading at `index` to the next one that is not
/// below it.
pub fn section<'a>(text: &'a str, all: &[(Heading, Range<usize>)], index: usize) -> &'a str {
    let (heading, at) = &all[index];
    let mut below = all[index + 1..].iter();
    let next = below.find(|(other, _)| other.level <= heading.level);
    let end = next.map_or(text.len(), |(_, next)| next.start);
    &text[at.end..end]
}

// ---------------------------------------------------------------------------
// Which one is meant

// Obsidian's, for the same purpose.
const SIGNS: &str = "!\"#$%&()*+,.:;<=>?@^`{|}~/[]\\";

/// What headings are compared by when signs count for nothing.
pub fn key(words: &str) -> String {
    let spaced: String = folded(words)
        .chars()
        .map(|c| if SIGNS.contains(c) { ' ' } else { c })
        .collect();
    spaced.split_whitespace().collect::<Vec<_>>().join(" ")
}

static WIKI: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"!?\[\[(?:[^\[\]|\n]*\|)?([^\[\]|\n]+)\]\]").unwrap());
static FOOTNOTE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\[\^[^\]\s]+\]").unwrap());
static MARKED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"==(\S|\S.*?\S)==").unwrap());

/// A heading as one reads it, without the signs of bold, links and code.
/// Formulas stay as they are written.
fn reads(words: &str) -> String {
    if !words.contains(['*', '_', '[', '`', '\\', '=', '~', '<', '&']) {
        return words.to_string();
    }
    let words = WIKI.replace_all(words, "$1");
    let words = FOOTNOTE.replace_all(&words, "");
    let words = MARKED.replace_all(&words, "$1");
    let line = format!("# {words}"); // or "1. Data" would be a list
    let options = Options::ENABLE_MATH | Options::ENABLE_STRIKETHROUGH;
    let mut out = String::new();
    for (event, range) in Parser::new_ext(&line, options).into_offset_iter() {
        match event {
            Event::Text(text) | Event::Code(text) => out.push_str(&text),
            Event::InlineMath(_) | Event::DisplayMath(_) | Event::InlineHtml(_) => {
                out.push_str(&line[range]);
            }
            _ => {}
        }
    }
    out.trim().to_string()
}

/// Whether a link that says `name`, a `key`, can mean it.
fn is_called(heading: &Heading, name: &str) -> bool {
    !name.is_empty() && (key(&heading.words) == name || key(&reads(&heading.words)) == name)
}

/// How GitHub writes a heading in an address: "the-loss".
pub(super) fn slug(words: &str) -> String {
    let kept = |c: &char| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_');
    let kept: String = words.trim().to_lowercase().chars().filter(kept).collect();
    kept.replace(' ', "-")
}

/// The headings that `written` names on the way to the one it means, which is
/// the last: `[the Method, its Loss]` for "Method#Loss".
pub fn way(all: &[Heading], written: &str) -> Option<Vec<usize>> {
    let exact = folded(written.trim());
    if exact.is_empty() {
        return None;
    }
    let is_exact = |h: &Heading| folded(&h.words) == exact || folded(&reads(&h.words)) == exact;
    let to_the_letter = all.iter().position(is_exact);
    let parts: Vec<&str> = written.split('#').map(str::trim).collect();
    let parts: Vec<&str> = parts.into_iter().filter(|part| !part.is_empty()).collect();
    let by_way = || (parts.len() > 1).then(|| below(all, &parts)).flatten();
    let same = || {
        let wanted = key(written);
        all.iter().position(|h| is_called(h, &wanted))
    };
    let alone = |index| vec![index];
    to_the_letter
        .map(alone)
        .or_else(by_way)
        .or_else(|| same().map(alone))
        .or_else(|| slug_of(all, written).map(alone))
        // One above it has another name by now: it is still the one meant if
        // no other has its words.
        .or_else(|| {
            let last = key(parts.last().filter(|_| parts.len() > 1)?);
            let mut ones = (0..all.len()).filter(|i| is_called(&all[*i], &last));
            ones.next().filter(|_| ones.next().is_none()).map(alone)
        })
}

fn slug_of(all: &[Heading], written: &str) -> Option<usize> {
    let wanted = written.trim().to_lowercase();
    all.iter().position(|h| slug(&h.words) == wanted)
}

fn below(all: &[Heading], parts: &[&str]) -> Option<Vec<usize>> {
    let keys: Vec<String> = parts.iter().map(|part| key(part)).collect();
    let (last, above) = keys.split_last()?;
    (0..all.len()).find_map(|index| {
        if !is_called(&all[index], last) {
            return None;
        }
        let mut way = Vec::new();
        for over in over(all, index) {
            if above
                .get(way.len())
                .is_some_and(|name| is_called(&all[over], name))
            {
                way.push(over);
            }
        }
        way.push(index);
        (way.len() == keys.len()).then_some(way)
    })
}

/// The headings a heading is below, the highest first.
fn over(all: &[Heading], index: usize) -> Vec<usize> {
    let mut over = Vec::new();
    let mut level = all[index].level;
    for other in (0..index).rev() {
        if all[other].level < level {
            level = all[other].level;
            over.push(other);
        }
    }
    over.reverse();
    over
}

pub fn find(all: &[Heading], written: &str) -> Option<usize> {
    way(all, written)?.last().copied()
}

// ---------------------------------------------------------------------------
// Writing a link

/// The words of a heading as one reads them, without what would end a link or
/// begin another part of it. "" when nothing is left.
pub fn linkable(words: &str) -> String {
    // One dollar or backtick could open a formula or code with another behind
    // the link.
    let is_odd = |sign: char| words.matches(sign).count() % 2 == 1;
    let (dollar, tick) = (is_odd('$'), is_odd('`'));
    let ends = |c: char| match c {
        '|' | '#' | '^' | '[' | ']' | '\\' | '\n' => true,
        '$' => dollar,
        '`' => tick,
        _ => false,
    };
    let spaced = reads(words).replace(ends, " ");
    spaced.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// What to write behind the `#` for the heading at `index`: its words, with
/// those above it where that takes them. None when nothing leads there.
pub fn link_to(all: &[Heading], index: usize) -> Option<String> {
    let mut written = linkable(&all[index].words);
    if written.is_empty() {
        return None;
    }
    let mut above = over(all, index);
    loop {
        if find(all, &written) == Some(index) {
            return Some(written);
        }
        let more = linkable(&all[above.pop()?].words);
        if !more.is_empty() {
            written = format!("{more}#{written}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Deserialize)]
    struct Case {
        text: String,
        headings: Vec<String>,               // "## Words"
        found: Vec<(String, Option<usize>)>, // what a link has, which one it means
        links: Vec<Option<String>>,          // how each one is linked to
    }

    #[test]
    fn the_cases_the_editor_is_tested_with() {
        let cases: Vec<Case> = serde_json::from_str(include_str!("heading_cases.json")).unwrap();
        for case in cases {
            let read = read(&case.text);
            let all: Vec<Heading> = read.iter().map(|(h, _)| h.clone()).collect();
            let written = |h: &Heading| format!("{} {}", "#".repeat(h.level.into()), h.words);
            let shown: Vec<String> = all.iter().map(written).collect();
            assert_eq!(shown, case.headings, "{}", case.text);
            for (link, index) in &case.found {
                assert_eq!(find(&all, link), *index, "{link} in {}", case.text);
            }
            let links: Vec<_> = (0..all.len()).map(|i| link_to(&all, i)).collect();
            assert_eq!(links, case.links, "{}", case.text);
        }
    }

    #[test]
    fn a_section_ends_where_the_next_begins() {
        let text = "# A\none\n## B\ntwo\n## C\n\nthree";
        let all = read(text);
        assert_eq!(section(text, &all, 0), "\none\n## B\ntwo\n## C\n\nthree");
        assert_eq!(section(text, &all, 1), "\ntwo\n");
        assert_eq!(section(text, &all, 2), "\n\nthree");
    }
}
