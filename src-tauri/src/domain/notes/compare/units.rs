//! A note as units that are compared as a whole: its lines, and the blocks
//! that make no sense line by line.

use std::sync::LazyLock;

use regex::Regex;

use crate::domain::notes::formulas::lines::{self, Kind as Formula, Opener};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Kind {
    Line,
    Table,
    Formula,
    Code,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Unit<'a> {
    pub kind: Kind,
    pub text: &'a str, // without its last line end
}

impl Unit<'_> {
    pub fn is_blank(&self) -> bool {
        self.text.trim().is_empty()
    }
}

/// The |---|:---:| line below the head of a table.
static DELIMITER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^\s*(?:>\s?)*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$").expect("a pattern")
});

pub fn units(text: &str) -> Vec<Unit<'_>> {
    let mut lines = Vec::new(); // where each begins and ends
    let mut at = 0;
    for line in text.split('\n') {
        lines.push((at, at + line.len()));
        at += line.len() + 1;
    }
    let line = |i: usize| lines.get(i).map(|&(from, to)| &text[from..to]);
    let mut units = Vec::new();
    let mut i = 0;
    while let Some(first) = line(i) {
        let (kind, count) = block(first, |n| line(i + n));
        units.push(Unit {
            kind,
            text: &text[lines[i].0..lines[i + count - 1].1],
        });
        i += count;
    }
    units
}

/// What begins with the line `first`, and how many lines it takes.
fn block<'a>(first: &str, line: impl Fn(usize) -> Option<&'a str>) -> (Kind, usize) {
    let start = first.trim_start();
    for fence in ["```", "~~~"] {
        // `a` ``` b ``` is code within a line.
        if start.starts_with(fence) && !start[3..].contains('`') {
            let mut count = 1;
            while let Some(next) = line(count) {
                count += 1;
                if next.trim().starts_with(fence)
                    && next.trim().len() == next.trim().matches(&fence[..1]).count()
                {
                    break;
                }
            }
            return (Kind::Code, count);
        }
    }
    if let Some(rest) = start.strip_prefix("$$") {
        if rest.trim_end().ends_with("$$") {
            return (Kind::Formula, 1);
        }
        let mut count = 1;
        while let Some(next) = line(count).filter(|next| !next.trim().is_empty()) {
            count += 1;
            if next.trim_end().ends_with("$$") {
                return (Kind::Formula, count);
            }
        }
    }
    if let Some(count) = lines::opener(start).and_then(|opener| formula(&opener, start, &line)) {
        return (Kind::Formula, count);
    }
    let is_delimiter = |next: &str| next.contains('|') && DELIMITER.is_match(next);
    if first.contains('|') && line(1).is_some_and(is_delimiter) {
        let mut count = 2;
        while line(count).is_some_and(|next| next.contains('|')) {
            count += 1;
        }
        return (Kind::Table, count);
    }
    (Kind::Line, 1)
}

/// How many lines a formula of LaTeX takes. None when it does not end, or has
/// words before it on its only line.
fn formula<'a>(
    opener: &Opener,
    first: &str,
    line: impl Fn(usize) -> Option<&'a str>,
) -> Option<usize> {
    let close = match &opener.kind {
        Formula::Environment(name) => format!("\\end{{{name}}}"),
        Formula::Brackets => "\\]".to_string(),
        _ => return None,
    };
    if opener.is_all {
        return (opener.before == 0).then_some(1);
    }
    debug_assert!(lines::sign_at(&first[opener.before + opener.size..], &close).is_none());
    let mut count = 1;
    while let Some(next) = line(count) {
        count += 1;
        let may_be_blank = opener.before == 0 && opener.kind != Formula::Brackets;
        if next.trim().is_empty() && !may_be_blank
            || lines::begins_again(&opener.kind, next.trim_start())
        {
            return None;
        }
        if lines::sign_at(next, &close).is_some() {
            return Some(count);
        }
    }
    None
}
