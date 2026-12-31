//! Reads a formula as LaTeX does, as far as its numbers go: its rows, and in
//! each the `\label`, the `\tag` and whether it can have a number. The editor
//! does the same in `note-editor/math/scan.ts`.
//!
//! `numbers.rs` counts them.

use std::ops::Range;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Row {
    /// The name, and the bytes of all of `\label{…}`.
    pub label: Option<(String, Range<usize>)>,
    pub tag: Option<String>,
    /// `\tag*`: without brackets around it.
    pub is_bare: bool,
    pub has_nonumber: bool,
    /// Where its `\\` is, or where the last row ends.
    pub end: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Part {
    pub name: String, // "align" of `\begin{align*}`, "" for no environment
    pub has_star: bool,
    pub rows: Vec<Row>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Scan {
    /// LaTeX's own environment, not `$$` or `\[`.
    pub is_own: bool,
    pub is_group: bool, // subequations
    pub label: Option<(String, Range<usize>)>,
    pub parts: Vec<Part>,
}

pub const ENVIRONMENTS: &[&str] = &[
    "equation", "align", "gather", "alignat", "flalign", "multline", "eqnarray",
];
const ONE_NUMBER: &[&str] = &["equation", "multline"];

fn letters(text: &str) -> &str {
    let end = text.find(|c: char| !c.is_ascii_alphabetic());
    &text[..end.unwrap_or(text.len())]
}

/// `{a}` or ` {a}`, without another bracket in it: the words and the end.
fn plain_group(text: &str) -> Option<(&str, usize)> {
    let start = text.len() - text.trim_start().len();
    let inner = text[start..].strip_prefix('{')?;
    let end = inner.find(['{', '}', '\n'])?;
    inner[end..]
        .starts_with('}')
        .then(|| (&inner[..end], start + end + 2))
}

/// A group with any brackets in it.
fn group(text: &str) -> Option<(&str, usize)> {
    let start = text.len() - text.trim_start().len();
    if !text[start..].starts_with('{') {
        return None;
    }
    let mut depth = 0;
    let mut signs = text[start..].char_indices();
    while let Some((at, c)) = signs.next() {
        match c {
            '\\' => drop(signs.next()),
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 {
                    return Some((&text[start + 1..start + at], start + at + 1));
                }
            }
            _ => {}
        }
    }
    None
}

fn is_name(name: &str) -> bool {
    let name = name.strip_suffix('*').unwrap_or(name);
    !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphabetic())
}

/// `text[range]`; with `has_rows` a `\\` outside of every bracket and
/// environment ends one.
fn read_rows(text: &str, range: Range<usize>, has_rows: bool) -> Vec<Row> {
    let text = &text[..range.end];
    let mut rows = Vec::new();
    let mut row = Row::default();
    let mut is_empty = true; // the row so far
    let mut depth = 0_usize;
    let mut at = range.start;
    while let Some(c) = text[at..].chars().next() {
        match c {
            '%' => {
                at = text[at..].find('\n').map_or(text.len(), |n| at + n);
                continue;
            }
            '{' => depth += 1,
            '}' => depth = depth.saturating_sub(1),
            _ => {}
        }
        if c != '\\' {
            is_empty &= c.is_whitespace();
            at += c.len_utf8();
            continue;
        }
        let name = letters(&text[at + 1..]);
        let behind = at + 1 + name.len();
        let rest = &text[behind..];
        match name {
            "" if rest.starts_with('\\') => {
                let start = at;
                at += 2;
                at += usize::from(text[at..].starts_with('*'));
                if text[at..].starts_with('[') {
                    let end = text[at..].find([']', '\n']).map(|n| at + n);
                    at = end
                        .filter(|n| text[*n..].starts_with(']'))
                        .map_or(at, |n| n + 1);
                }
                if has_rows && depth == 0 {
                    row.end = start;
                    rows.push(std::mem::take(&mut row));
                    is_empty = true;
                } else {
                    is_empty = false;
                }
                continue;
            }
            "" => {
                is_empty = false;
                at = behind + rest.chars().next().map_or(0, char::len_utf8);
                continue;
            }
            "nonumber" | "notag" => {
                row.has_nonumber = true;
                at = behind;
                continue;
            }
            "label" => {
                if let Some((label, length)) = plain_group(rest) {
                    let label = label.trim();
                    at = behind + length;
                    if row.label.is_none() && !label.is_empty() {
                        row.label = Some((label.to_string(), behind - 6..at));
                    }
                    continue;
                }
            }
            "tag" => {
                let is_bare = rest.starts_with('*');
                if let Some((tag, length)) = group(&rest[usize::from(is_bare)..]) {
                    if row.tag.is_none() {
                        row.tag = Some(tag.trim().to_string());
                        row.is_bare = is_bare;
                    }
                    at = behind + usize::from(is_bare) + length;
                    continue;
                }
            }
            "intertext" | "shortintertext" if has_rows && depth == 0 && is_empty => {
                if let Some((_, length)) = group(rest) {
                    at = behind + length;
                    continue;
                }
            }
            "begin" | "end" if plain_group(rest).is_some_and(|(name, _)| is_name(name)) => {
                depth = match name {
                    "begin" => depth + 1,
                    _ => depth.saturating_sub(1),
                };
            }
            _ => {}
        }
        is_empty = false;
        at = behind;
    }
    row.end = range.end;
    rows.push(row);
    rows
}

/// `\begin{align} … \end{align}` at `at`, and its end.
fn environment(text: &str, at: usize) -> Option<(Part, usize)> {
    let (written, length) = text[at..]
        .strip_prefix("\\begin{")
        .and_then(|rest| Some((&rest[..rest.find('}')?], rest.find('}')? + 8)))?;
    let name = written.strip_suffix('*').unwrap_or(written);
    if !ENVIRONMENTS.contains(&name) {
        return None;
    }
    let start = at + length;
    let close = format!("\\end{{{written}}}");
    let end = start + super::lines::sign_at(&text[start..], &close)?;
    let part = Part {
        name: name.to_string(),
        has_star: written.ends_with('*'),
        rows: read_rows(text, start..end, !ONE_NUMBER.contains(&name)),
    };
    Some((part, end + close.len()))
}

/// What stands in `subequations`: its formulas, and its own label.
fn read_group(text: &str, range: Range<usize>, scan: &mut Scan) {
    let text = &text[..range.end];
    let mut at = range.start;
    while let Some(c) = text[at..].chars().next() {
        match c {
            '%' => at = text[at..].find('\n').map_or(text.len(), |n| at + n),
            '\\' => {
                if let Some((part, end)) = environment(text, at) {
                    scan.parts.push(part);
                    at = end;
                    continue;
                }
                if letters(&text[at + 1..]) == "label" {
                    if let Some((label, length)) = plain_group(&text[at + 6..]) {
                        let (label, end) = (label.trim(), at + 6 + length);
                        if scan.label.is_none() && !label.is_empty() {
                            scan.label = Some((label.to_string(), at..end));
                        }
                        at = end;
                        continue;
                    }
                }
                at += 1 + text[at + 1..].chars().next().map_or(0, char::len_utf8);
            }
            c => at += c.len_utf8(),
        }
    }
}

/// `is_own`: `tex` is an environment that stands in the note by itself; else
/// it is what stands between `$$` or `\[`. Places are bytes in `tex`.
pub fn scan(tex: &str, is_own: bool) -> Scan {
    let mut scan = Scan {
        is_own,
        ..Scan::default()
    };
    let text = tex.trim_end();
    let start = text.len() - text.trim_start().len();
    let (open, close) = ("\\begin{subequations}", "\\end{subequations}");
    if text[start..].starts_with(open) && text.ends_with(close) {
        scan.is_group = true;
        read_group(
            text,
            start + open.len()..text.len() - close.len(),
            &mut scan,
        );
        return scan;
    }
    let found = environment(text, start).filter(|(_, end)| {
        let rest = text[*end..].trim();
        rest.is_empty() || rest.starts_with('%') && !rest.contains('\n')
    });
    scan.parts.push(match found {
        Some((part, _)) => part,
        None => Part {
            name: String::new(),
            has_star: false,
            rows: read_rows(tex, 0..tex.len(), false),
        },
    });
    scan
}
