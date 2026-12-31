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
//! parser, so they are found line by line, before it: formulas by
//! `domain::notes::formulas`, as in the editor.

use std::ops::Range;
use std::sync::LazyLock;

use pulldown_cmark::{CodeBlockKind, Event, Parser, Tag};
use regex::Regex;

use super::formulas::{self, Named};
use super::{options, Found, Thing};
use crate::domain::notes::equations::{self, Formula};
use crate::domain::notes::formulas::Kind;
use crate::domain::notes::properties;
use crate::service::note_export::differences::{DifferenceKind, Differences};
use crate::service::note_export::tex;

/// The marks of quotes and lists before the first word of a line.
static PREFIX: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[ \t]*(?:(?:>|[-*+][ \t]|\d{1,9}[.)][ \t])[ \t]*)*").unwrap());
/// Also gives the names of the equations there are.
pub fn find(note: &str, differences: &mut Differences) -> (Vec<(Range<usize>, Found)>, Vec<Named>) {
    let mut areas = Areas::of(&properties::for_parser(note));
    areas.skipped.extend(properties::at_top(note));
    let mut found: Vec<(Range<usize>, Found)> = Vec::new();
    let mut names: Vec<Named> = Vec::new();
    let all = equations::read(note);
    let mut formulas = all.iter().peekable();
    let mut at = 0;
    while at < note.len() {
        let end = line_end(note, at);
        while formulas.next_if(|f| f.block.whole.start < at).is_some() {}
        // `\\begin{theorem}` with an equation on the same line goes first.
        let begins = &note[at..end];
        let begins = begins[PREFIX.find(begins).map_or(0, |m| m.end())..].trim_end();
        let is_around = begins.starts_with("\\begin{") && !formulas::is_own(begins);
        let is_here = |f: &&Formula| f.block.whole.start < end && !is_around;
        if let Some(formula) = formulas.next_if(is_here) {
            let whole = formula.block.whole.clone();
            at = line_end(note, whole.end);
            let Some(written) = formulas::written(formula) else {
                let kind = match formula.block.kind {
                    Kind::Dollars | Kind::Brackets => DifferenceKind::BadFormulas,
                    _ => DifferenceKind::BadLatex,
                };
                differences.add(kind, "", whole.start, whole.end);
                continue;
            };
            names.extend(formulas::names(formula));
            // Indented by four spaces it would be code for the parser.
            let is_code = areas.skipped.iter().any(|area| area.contains(&whole.start));
            let start = if is_code {
                formula.block.line
            } else {
                whole.start
            };
            let mut written = written.into_iter().rev();
            let last = written.next().unwrap_or(Found::Text(String::new()));
            found.extend(written.rev().map(|thing| (start..start, thing)));
            found.push((start..whole.end, last));
            continue;
        }
        if let Some(area) = areas.skipped.iter().find(|area| area.contains(&at)) {
            // Line by line: a formula can begin in indented code.
            at = match note[..area.end].ends_with('\n') {
                true => area.end.min(end),
                false => line_end(note, area.end).min(end),
            };
            continue;
        }
        let line = &note[at..end];
        let prefix = PREFIX.find(line).map_or("", |m| m.as_str());
        let start = at + prefix.len();
        at = end;
        if note[start..].starts_with("$$") {
            // Never closed, or a part of a line of text.
            if !note[start + 2..end].contains("$$") {
                differences.add(DifferenceKind::BadFormulas, "", start, end);
            }
        } else if formulas::is_own(&note[start..]) {
            // Never closed, or only named: the editor shows it as it is.
            differences.add(DifferenceKind::BadLatex, "", start, end);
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
            // `\begin{theorem}` with equations in it.
            let inside = all
                .iter()
                .filter(|f| (start..last).contains(&f.block.whole.start));
            names.extend(
                inside
                    .flat_map(formulas::names)
                    .filter(|name| name.is_latex),
            );
            let thing = Thing::Latex {
                tex: note[start..last].to_string(),
                is_block: true,
            };
            found.push((start..last, Found::Thing(thing)));
        }
    }
    if let Some(top) = properties::at_top(note) {
        let plain = properties::plain(&note[top.clone()]);
        for _ in note[top.clone()].lines() {
            differences.add(DifferenceKind::Properties, "", 0, top.end);
        }
        found.push((top, Found::Text(plain)));
    }
    // Dashes are a line, and never the beginning of more properties.
    for rule in properties::rules(note) {
        let is_code = areas.skipped.iter().any(|area| area.contains(&rule.start));
        if !is_code && !found.iter().any(|(range, _)| range.contains(&rule.start)) {
            found.push((rule, Found::Text("***".to_string())));
        }
    }
    // So is what is under a text, not a heading.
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
    (found, names)
}

/// After the line that `at` is in.
fn line_end(text: &str, at: usize) -> usize {
    text[at..].find('\n').map_or(text.len(), |n| at + n + 1)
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
                    | Tag::HtmlBlock,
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
