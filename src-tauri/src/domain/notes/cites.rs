//! Citations in a note, in Pandoc's notation:
//! https://pandoc.org/MANUAL.html#citation-syntax
//!
//! ```text
//! [@a; see @b, p. 4]   both in one pair of brackets
//! [-@a]                without the names
//! @a [p. 4]            a part of the sentence
//! @eq:limit            a numbered equation, see `equations`
//! ```
//!
//! Three differences. A key that is only a day, `@2027-01-03`, is none. And
//! for text without spaces between words: a key that is not in brackets may
//! stand right behind a Chinese character, and ends before one. The editor
//! reads them with `note-editor/cite/syntax.ts`; both are tested with
//! `cite_cases.json`.

use std::ops::{Range, RangeInclusive};

use crate::domain::find::words::is_unspaced;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cite {
    pub whole: Range<usize>, // bytes in the text
    /// `[@a]`; else the names are a part of the sentence.
    pub is_bracketed: bool,
    pub parts: Vec<Part>, // one, when it is not in brackets
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Part {
    pub key: String,
    /// The bytes of `@key`.
    pub at: Range<usize>,
    pub before: String, // "see"
    pub after: String,  // "p. 4"
    pub is_year_only: bool,
}

const LONGEST: usize = 2000; // bytes between brackets

/// What pandoc-crossref counts: equations, and figures, tables, sections and
/// listings, which EnvForIO leaves alone. No paper has such a key.
pub fn is_label(key: &str) -> bool {
    let start = key.split_once(':').map_or("", |(start, _)| start);
    ["eq", "fig", "tbl", "sec", "lst"]
        .iter()
        .any(|kind| kind.eq_ignore_ascii_case(start))
}

/// The citations of `text`, in order; for a whole note use `links::cites`. `is_free` tells code and the like.
pub fn parse(text: &str, is_free: impl Fn(&Range<usize>) -> bool) -> Vec<Cite> {
    let mut found = Vec::new();
    let mut from = 0;
    while let Some(next) = text[from..].find(['[', '@']) {
        let at = from + next;
        let cite = match text.as_bytes()[at] {
            b'[' => bracketed(text, at),
            _ => in_text(text, at),
        };
        from = at + 1;
        let Some(cite) = cite else { continue };
        if cite.parts.iter().all(|part| is_free(&part.at)) {
            from = cite.whole.end;
            found.push(cite);
        }
    }
    found
}

fn before(text: &str, at: usize) -> Option<char> {
    text[..at].chars().next_back()
}

/// Whether an `@` at `at` begins a key: not that of an email address.
fn may_begin(text: &str, at: usize) -> bool {
    let is_apart = |c: Option<char>| {
        c.is_none_or(|c| is_unspaced(c) || !(c.is_alphanumeric() || "_@./\\".contains(c)))
    };
    match before(text, at) {
        Some('-') => is_apart(before(text, at - 1)),
        c => is_apart(c),
    }
}

/// Inside an address without <>: "https://a.b/?q=(@c".
fn is_in_address(text: &str, at: usize) -> bool {
    let word = text[..at].rsplit(char::is_whitespace).next();
    word.is_some_and(|word| word.contains("://"))
}

/// "2027-01-03": a day behind an `@`, as some write it in a to-do.
fn is_day(key: &str) -> bool {
    let parts: Vec<&str> = key.split('-').collect();
    let is_number = |part: &str, sizes: RangeInclusive<usize>| {
        sizes.contains(&part.len()) && part.bytes().all(|b| b.is_ascii_digit())
    };
    matches!(parts[..], [year, month, day]
        if is_number(year, 4..=4) && is_number(month, 1..=2) && is_number(day, 1..=2))
}

/// The key behind the `@` at `at`, and where it ends. A day is none.
fn key(text: &str, at: usize, ends_at_han: bool) -> Option<(String, usize)> {
    word(text, at, ends_at_han).filter(|(key, _)| !is_day(key))
}

fn word(text: &str, at: usize, ends_at_han: bool) -> Option<(String, usize)> {
    let rest = &text[at + 1..];
    if let Some(inner) = rest.strip_prefix('{') {
        let end = inner.find(['}', '{', '\n'])?;
        let is_key = end > 0 && inner[end..].starts_with('}');
        return is_key.then(|| (inner[..end].to_string(), at + 1 + end + 2));
    }
    let is_plain = |c: char| c.is_alphanumeric() || c == '_';
    let begins_plain = rest.chars().next().is_some_and(|c| !is_unspaced(c));
    let mut end = 0;
    let mut signs = rest.char_indices().peekable();
    while let Some((i, c)) = signs.next() {
        let next = signs.peek().map(|(_, c)| *c);
        if ends_at_han && begins_plain && is_unspaced(c) {
            break;
        }
        // One sign may stand between two letters: "a.b", not "a..b" or "a.".
        let is_inside = i > 0
            && ":.#$%&-+?<>~/".contains(c)
            && next.is_some_and(|n| is_plain(n) && !(ends_at_han && is_unspaced(n)));
        if !is_plain(c) && !is_inside {
            break;
        }
        end = i + c.len_utf8();
    }
    (end > 0).then(|| (rest[..end].to_string(), at + 1 + end))
}

fn in_text(text: &str, at: usize) -> Option<Cite> {
    if !may_begin(text, at) || is_in_address(text, at) {
        return None;
    }
    let (key, end) = key(text, at, true)?;
    let is_year_only = before(text, at) == Some('-');
    let start = at - usize::from(is_year_only);
    let place = place_behind(text, end);
    let (after, whole_end) = place.unwrap_or((String::new(), end));
    Some(Cite {
        whole: start..whole_end,
        is_bracketed: false,
        parts: vec![Part {
            key,
            at: at..end,
            before: String::new(),
            after,
            is_year_only,
        }],
    })
}

/// The "p. 4" of `@a [p. 4]`, and where its bracket ends.
fn place_behind(text: &str, end: usize) -> Option<(String, usize)> {
    let rest = &text[end..];
    let open = rest.strip_prefix(' ').unwrap_or(rest);
    let inner = open.strip_prefix('[')?;
    let close = inner.find(['[', ']', '\n', '@'])?;
    let said = inner[..close].trim();
    let is_link = inner[close + 1..].starts_with(['(', '[', ':']);
    let is_place = inner[close..].starts_with(']') && !said.is_empty() && !said.starts_with('^');
    let start = text.len() - inner.len();
    (is_place && !is_link).then(|| (said.to_string(), start + close + 1))
}

fn bracketed(text: &str, at: usize) -> Option<Cite> {
    if matches!(before(text, at), Some('[' | '\\' | '!')) {
        return None;
    }
    let inner = &text[at + 1..];
    let close = inner.find(['[', ']'])?;
    let is_link = inner[close + 1..].starts_with(['(', '[']);
    if !inner[close..].starts_with(']') || is_link || close > LONGEST {
        return None;
    }
    let inner = &inner[..close];
    if !inner.contains('@') || inner.contains("\n\n") {
        return None;
    }
    let mut parts = Vec::new();
    let mut start = at + 1;
    for piece in inner.split(';') {
        parts.push(part(text, start..start + piece.len())?);
        start += piece.len() + 1;
    }
    Some(Cite {
        whole: at..at + close + 2,
        is_bracketed: true,
        parts,
    })
}

/// "see @b, p. 4".
fn part(text: &str, range: Range<usize>) -> Option<Part> {
    let signs = text[range.clone()].match_indices('@');
    let mut places = signs.map(|(i, _)| range.start + i);
    let at = places.find(|at| may_begin(text, *at))?;
    let (key, end) = key(&text[..range.end], at, false)?;
    let is_year_only = before(text, at) == Some('-');
    let said = &text[range.start..at - usize::from(is_year_only)];
    let after = text[end..range.end].trim();
    Some(Part {
        key,
        at: at..end,
        before: said.trim().to_string(),
        after: after.strip_prefix(',').unwrap_or(after).trim().to_string(),
        is_year_only,
    })
}

#[cfg(test)]
mod tests {
    use serde::Deserialize;

    use crate::domain::notes::links;

    #[derive(Deserialize)]
    struct Case {
        text: String,
        cites: Vec<String>,
        keys: Vec<String>,
    }

    #[test]
    fn the_cases_the_editor_is_tested_with() {
        let cases: Vec<Case> = serde_json::from_str(include_str!("cite_cases.json")).unwrap();
        for Case { text, cites, keys } in cases {
            let found = links::cites(&text);
            let written: Vec<_> = found.iter().map(|c| &text[c.whole.clone()]).collect();
            assert_eq!(written, cites, "{text}");
            let all: Vec<_> = found.iter().flat_map(|c| &c.parts).collect();
            assert_eq!(
                all.iter().map(|p| &p.key).collect::<Vec<_>>(),
                keys.iter().collect::<Vec<_>>()
            );
        }
    }

    #[test]
    fn what_is_said_around_a_key() {
        let found = links::cites("[see @a, pp. 3-5; -@b p. 1]");
        let said = found[0].parts.iter();
        let said: Vec<_> = said
            .map(|p| (p.before.as_str(), p.after.as_str(), p.is_year_only))
            .collect();
        assert_eq!(said, [("see", "pp. 3-5", false), ("", "p. 1", true)]);
        assert_eq!(links::cites("@a2020 [p. 4]")[0].parts[0].after, "p. 4");
    }
}
