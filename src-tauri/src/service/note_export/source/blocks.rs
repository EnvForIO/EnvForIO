//! Formulas and LaTeX that are blocks of their own:
//!
//! ```text
//! $$
//! a_i \le B
//! $$ {#eq:limit}
//!
//! \begin{align} ... \end{align}
//! ```
//!
//! They may have empty lines in them, which ends a block for a Markdown
//! parser, so they are found line by line, before it.

use std::ops::Range;
use std::sync::LazyLock;

use pulldown_cmark::{CodeBlockKind, Event, Parser, Tag};
use regex::Regex;

use super::{options, Found, Thing};
use crate::domain::notes::equations::numbered;
use crate::service::note_export::differences::{DifferenceKind, Differences};
use crate::service::note_export::tex;

/// The marks of quotes and lists before the first word of a line.
static PREFIX: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[ \t]*(?:(?:>|[-*+][ \t]|\d{1,9}[.)][ \t])[ \t]*)*").unwrap());
/// The end of a formula, with its name, which `equations` reads.
static CLOSE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(.*?)\$\$(?:[ \t]*\{#eq:[^\s{}]+[^{}\n]*\})?\s*$").unwrap());

pub fn find(note: &str, differences: &mut Differences) -> Vec<(Range<usize>, Found)> {
    let areas = Areas::of(note);
    let mut found: Vec<(Range<usize>, Found)> = Vec::new();
    let equations = numbered(note);
    let mut at = 0;
    while at < note.len() {
        let end = line_end(note, at);
        if let Some(area) = areas.skipped.iter().find(|area| area.contains(&at)) {
            at = match note[..area.end].ends_with('\n') {
                true => area.end,
                false => line_end(note, area.end),
            };
            continue;
        }
        let line = &note[at..end];
        let prefix = PREFIX.find(line).map_or("", |m| m.as_str());
        let start = at + prefix.len();
        at = end;
        if note[start..].starts_with("$$") {
            let Some(block) = formula(note, start, prefix) else {
                if !note[start + 2..end].contains("$$") {
                    differences.add(DifferenceKind::BadFormulas, "", start, end);
                }
                continue;
            };
            if !tex::is_whole(&block.tex) || block.tex.contains('$') && !is_inner(&block.tex) {
                differences.add(DifferenceKind::BadFormulas, "", start, block.end);
                continue;
            }
            if block.tex.is_empty() {
                at = line_end(note, block.end);
                found.push((start..block.end, Found::Text(String::new())));
                continue;
            }
            let known = equations.iter().find(|e| e.whole.contains(&start));
            let label = known.map(|equation| equation.label.clone());
            at = line_end(note, block.end);
            let thing = Thing::Formula {
                tex: block.tex,
                is_block: true,
                label,
            };
            found.push((start..block.end, Found::Thing(thing)));
        } else if note[start..].starts_with("\\begin{") {
            // Only when nothing else is on its last line.
            let whole = tex::raw_environment(&note[start..]).map(|length| start + length);
            let Some(last) = whole.filter(|last| {
                let after = &note[*last..line_end(note, *last)];
                after.trim().is_empty() && !prefix.contains('>')
            }) else {
                continue;
            };
            at = line_end(note, last);
            let thing = Thing::Latex {
                tex: note[start..last].to_string(),
                is_block: true,
            };
            found.push((start..last, Found::Thing(thing)));
        }
    }
    // In the editor a line of --- under a text is a line, not a heading.
    for underline in areas.underlines {
        if found.iter().any(|(range, _)| range.contains(&underline)) {
            continue;
        }
        let line = note[underline..line_end(note, underline)].trim_end();
        let new = match line.len() > 2 && line.starts_with('-') {
            true => "***".to_string(),
            false => format!("\\{line}"),
        };
        found.push((underline..underline + line.len(), Found::Text(new)));
    }
    for table in areas.tables {
        for (at, new) in more_columns(note, &table) {
            if !found.iter().any(|(range, _)| range.contains(&at)) {
                found.push((at..at, Found::Text(new)));
            }
        }
    }
    found.sort_by_key(|(range, _)| (range.start, range.end));
    found
}

/// After the line that `at` is in.
fn line_end(text: &str, at: usize) -> usize {
    text[at..].find('\n').map_or(text.len(), |n| at + n + 1)
}

/// `$` only within the words of a formula, as in `\text{if $x$}`.
fn is_inner(tex: &str) -> bool {
    let mut depth = 0;
    let mut signs = tex.chars();
    while let Some(c) = signs.next() {
        match c {
            '\\' => drop(signs.next()),
            '{' => depth += 1,
            '}' => depth -= 1,
            '$' if depth == 0 => return false,
            _ => {}
        }
    }
    true
}

struct Block {
    tex: String,
    end: usize,
}

/// The formula that begins with the `$$` at `start`. None when it is part of
/// a line of text, or never ends.
fn formula(note: &str, start: usize, prefix: &str) -> Option<Block> {
    let quotes = prefix.matches('>').count();
    let mut lines: Vec<String> = Vec::new();
    let mut at = start + 2;
    loop {
        let end = line_end(note, at);
        let mut line = note[at..end].trim_end_matches(['\n', '\r']);
        let is_first = lines.is_empty();
        if !is_first {
            for _ in 0..quotes {
                line = line.trim_start().strip_prefix('>')?;
            }
            line = line.trim_start();
        }
        if let Some(close) = CLOSE.captures(line) {
            let last = close.get(1).map_or("", |m| m.as_str());
            if is_first && last.trim().is_empty() {
                return None; // $$$$
            }
            lines.push(last.trim_end().to_string());
            let written = note[at..end].trim_end().len();
            return Some(Block {
                tex: joined(&lines),
                end: at + written,
            });
        }
        if is_first && line.contains("$$") || end == note.len() {
            return None;
        }
        lines.push(line.trim_end().to_string());
        at = end;
    }
}

/// Without empty lines, which LaTeX does not allow in a formula.
fn joined(lines: &[String]) -> String {
    let text = match lines {
        [one] => one.clone(), // its last word would be in a comment, too
        lines => tex::without_comments(&lines.join("\n")),
    };
    let lines = text.lines().map(str::trim_end);
    let lines: Vec<_> = lines.filter(|line| !line.is_empty()).collect();
    tex::as_signs(lines.join("\n").trim())
}

/// A row can have more cells than the head, and the editor shows them; a
/// parser drops them. So the head and the line under it get as many.
fn more_columns(note: &str, table: &Range<usize>) -> Vec<(usize, String)> {
    let mut rows = Vec::new(); // where each ends, its cells, whether a bar ends it
    let mut at = table.start;
    for line in note[table.clone()].split_inclusive('\n') {
        let end = at + line.trim_end().len();
        // The marks of a quote; before the first row they are not in it.
        let line = line.trim_start_matches([' ', '\t', '>']).trim_end();
        let (cells, closes) = cells(line);
        rows.push((end, cells, closes));
        at = end + (note[end..].find('\n').map_or(0, |n| n + 1));
    }
    let [head, under, rest @ ..] = &rows[..] else {
        return Vec::new();
    };
    let most = rest.iter().map(|(_, cells, _)| *cells).max().unwrap_or(0);
    let missing = most.saturating_sub(head.1);
    if missing == 0 {
        return Vec::new();
    }
    let more = |(end, _, closes): &(usize, usize, bool), cell: &str| {
        let bar = if *closes { "" } else { "|" };
        (*end, format!("{bar}{}", cell.repeat(missing)))
    };
    vec![more(head, " |"), more(under, "-|")]
}

/// How many cells a row has, and whether a bar ends it: a bar with a
/// backslash before it is a sign, also in code (GitHub's rule).
fn cells(row: &str) -> (usize, bool) {
    let mut bars = 0;
    let mut closes = false;
    let mut signs = row.chars();
    while let Some(c) = signs.next() {
        closes = c == '|';
        bars += usize::from(closes);
        if c == '\\' {
            signs.next();
        }
    }
    let opens = usize::from(row.starts_with('|'));
    (
        bars + 1 - opens - usize::from(closes && bars > opens),
        closes,
    )
}

#[derive(Default)]
struct Areas {
    /// Code, HTML and the properties.
    skipped: Vec<Range<usize>>,
    tables: Vec<Range<usize>>,
    /// Where the --- or === under a text begins.
    underlines: Vec<usize>,
}

impl Areas {
    fn of(note: &str) -> Self {
        let mut areas = Self::default();
        for (event, range) in Parser::new_ext(note, options()).into_offset_iter() {
            match event {
                Event::Start(
                    Tag::CodeBlock(CodeBlockKind::Fenced(_))
                    | Tag::CodeBlock(CodeBlockKind::Indented)
                    | Tag::HtmlBlock
                    | Tag::MetadataBlock(_),
                ) => areas.skipped.push(range),
                Event::Start(Tag::Table(_)) => areas.tables.push(range),
                Event::Start(Tag::Heading { .. })
                    if !note[range.clone()].trim_start().starts_with('#') =>
                {
                    let text = note[range.clone()].trim_end();
                    let line = text.rfind('\n').map_or(0, |n| n + 1);
                    let marks = text[line..].find(['-', '=']);
                    areas
                        .underlines
                        .extend(marks.map(|n| range.start + line + n));
                }
                _ => {}
            }
        }
        areas
    }
}
