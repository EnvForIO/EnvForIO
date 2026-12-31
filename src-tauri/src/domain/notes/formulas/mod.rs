//! The formulas of a note that have lines of their own, wherever they stand:
//! also in lists and quotes, and with empty lines in them, which ends a block
//! for a Markdown parser. So they are found line by line, by the same rules
//! as the editor's parser (`note-editor/markdown/math-syntax.ts`); both are
//! tested with `formula_cases.json`.
//!
//! - `lines.rs`  what begins and ends one
//! - `telling.rs` whether `\[ \]` and `\( \)` have a formula in them
//! - `rows.rs`   its rows and names; `numbers.rs` counts them
//! - `containers.rs` the list or quote it stands in
//! - `macros.rs` commands that a note defines
//!
//! Like a block of code, a `$$` that is never closed goes on to the end of the
//! note, or of the quote or list it is in; a `\begin` only to the next empty
//! line.

mod containers;
pub mod lines;
pub mod macros;
pub mod numbers;
pub mod rows;
pub mod telling;

use std::ops::Range;

use containers::{Container, Cursor, CODE};
pub use lines::Kind;
use lines::Opener;
use telling::{brackets, reading, Place, Reading};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Block {
    pub kind: Kind,
    /// From its first sign to its last, the label behind `$$` included.
    pub whole: Range<usize>,
    /// Where its first line begins, behind the marks of lists and quotes.
    pub line: usize,
    /// Its lines without those marks, and without `$$` or `\[`. LaTeX's own
    /// have their `\begin` and `\end` in them.
    pub lines: Vec<Range<usize>>,
    /// "eq:limit" of the `{#eq:limit}` behind it.
    pub label: Option<String>,
    pub is_closed: bool,
}

impl Block {
    pub fn tex(&self, text: &str) -> String {
        let lines = self.lines.iter();
        let lines: Vec<_> = lines
            .map(|line| text[line.clone()].trim_end_matches(['\n', '\r']))
            .collect();
        lines.join("\n")
    }
}

/// Whether there can be one, for a quick look.
pub fn may_have(text: &str) -> bool {
    [
        "$$",
        "\\begin{",
        "\\[",
        "command",
        "\\def",
        "\\gdef",
        "\\Declare",
    ]
    .iter()
    .any(|sign| text.contains(sign))
}

/// `\( \)` and `\[ \]` within lines, in their order.
pub fn within(text: &str) -> Vec<(Range<usize>, Reading)> {
    let mut found = Vec::new();
    let mut at = 0;
    while let Some(next) = text[at..].find('\\') {
        at += next;
        match brackets(text, at) {
            Some((length, reading)) if reading != Reading::Text => {
                found.push((at..at + length, reading));
                at += length;
            }
            _ => at += 1 + text[at + 1..].chars().next().map_or(0, char::len_utf8),
        }
    }
    found
}

// ---------------------------------------------------------------------------

/// What is looked for in the lines after the first.
struct Open {
    block: Block,
    /// Of definitions, all lines so far.
    known: String,
    count: usize,
    /// Its `\\end` is further down.
    has_end: bool,
}

/// Where a formula ends in a line.
struct End {
    /// The end of what belongs to its TeX.
    tex: usize,
    whole: usize,
    label: Option<String>,
}

impl Open {
    /// Takes `text[line]`, or a part of it, and says whether it ends in there.
    fn take(&mut self, text: &str, line: Range<usize>, is_first: bool) -> bool {
        let written = text[line.clone()].trim_end();
        let end = match self.end_in(written, is_first) {
            Some(end) => end,
            None => {
                self.block.lines.push(line.clone());
                self.block.whole.end = line.start + written.len();
                return false;
            }
        };
        self.block.lines.push(line.start..line.start + end.tex);
        self.block.whole.end = line.start + end.whole;
        self.block.label = end.label;
        self.block.is_closed = true;
        true
    }

    fn end_in(&mut self, line: &str, is_first: bool) -> Option<End> {
        // Behind LaTeX's own there may be a comment, which goes with it.
        let closed = |close: &str, with: usize| {
            let at = lines::sign_at(line, close)?;
            let behind = at + close.len();
            let is_all = lines::is_blank(&line[behind..]);
            Some(End {
                tex: at + with,
                whole: if is_all { line.len() } else { behind },
                label: None,
            })
        };
        match &self.block.kind {
            Kind::Dollars => {
                let found = lines::DOLLARS.captures(line)?;
                let at = found.get(0)?.start();
                // Its own first dollars are already gone.
                (!is_first || at > 0).then(|| End {
                    tex: at,
                    whole: line.len(),
                    label: found.get(1).map(|label| label.as_str().to_string()),
                })
            }
            Kind::Brackets => closed("\\]", 0),
            Kind::Environment(name) => {
                let close = format!("\\end{{{name}}}");
                closed(&close, close.len())
            }
            Kind::Definitions => {
                if !is_first {
                    self.known.push('\n');
                }
                let before = self.known.len();
                self.known.push_str(line);
                let end = macros::definitions_end(&self.known)?;
                let end = end.saturating_sub(before);
                let is_all = lines::is_blank(&line[end..]);
                Some(End {
                    tex: end,
                    whole: if is_all { line.len() } else { end },
                    label: None,
                })
            }
        }
    }

    fn ends_at_blank(&self) -> bool {
        self.block.kind == Kind::Definitions || !self.has_end
    }

    /// Whether it ends before this line, from its first sign on.
    fn ends_before(&mut self, line: &str) -> bool {
        self.count += 1;
        let is_long = self.block.kind == Kind::Definitions && self.count > lines::MOST_LINES;
        let is_next = lines::begins_other(line) || lines::begins_again(&self.block.kind, line);
        is_long || !self.has_end && is_next
    }
}

/// A line of the note, without its end.
struct Line<'a> {
    text: &'a str,
    whole: Range<usize>,
}

/// Goes through the lists and quotes around a line: where it goes on in them,
/// and whether it is in all of them.
fn go_in<'a>(text: &'a str, containers: &[Container]) -> (Cursor<'a>, usize) {
    let mut at = Cursor::new(text);
    let mut inside = 0;
    while let Some(next) = containers.get(inside).and_then(|c| at.inside(*c)) {
        at = next;
        inside += 1;
    }
    (at, inside)
}

/// Whether what begins with `opener` ends in one of the lines `below`, as far
/// as it may go. `first` is its TeX on its own line.
fn is_closed(opener: &Opener, first: &str, below: &[Line], containers: &[Container]) -> bool {
    let close = match &opener.kind {
        Kind::Dollars | Kind::Definitions => return true,
        _ if opener.is_all => return true,
        Kind::Brackets => "\\]".to_string(),
        Kind::Environment(name) => format!("\\end{{{name}}}"),
    };
    let is_brackets = opener.kind == Kind::Brackets;
    // Behind words it is a part of their paragraph, and LaTeX allows no empty
    // line in `\[ \]`.
    let ends_at_blank = is_brackets || opener.before > 0;
    let mut tex = first.to_string();
    for line in below {
        let (at, inside) = go_in(line.text, containers);
        if at.is_blank() {
            if ends_at_blank {
                return false;
            }
            continue;
        }
        let words = at.past_spaces().rest();
        if inside < containers.len()
            || lines::begins_again(&opener.kind, words)
            || ends_at_blank && lines::begins_other(words)
        {
            return false;
        }
        let end = lines::sign_at(at.rest(), &close);
        if is_brackets {
            tex.push('\n');
            tex.push_str(&at.rest()[..end.unwrap_or(at.rest().len())]);
        }
        if end.is_some() {
            return !is_brackets || reading(&tex, Place::Lines) == Reading::Formula;
        }
    }
    false
}

/// All of them in their order. `code`: the blocks of code and HTML, as a
/// Markdown parser finds them.
pub fn find(text: &str, code: &[Range<usize>]) -> Vec<Block> {
    let mut code: Vec<Range<usize>> = code.to_vec();
    let mut found: Vec<Block> = Vec::new();
    let mut containers: Vec<Container> = Vec::new();
    let mut open: Option<Open> = None;
    let mut start = 0;
    let all = text.split_inclusive('\n').map(|line| {
        let whole = start..start + line.len();
        start = whole.end;
        let text = line.trim_end_matches(['\n', '\r']);
        Line { text, whole }
    });
    let all: Vec<Line> = all.collect();
    for (n, Line { text: line, whole }) in all.iter().enumerate() {
        let (mut at, inside) = go_in(line, &containers);
        if let Some(mut last) = open.take() {
            let is_blank = at.is_blank();
            let is_in = inside == containers.len();
            let ends = match is_blank {
                true => last.ends_at_blank(),
                false => !is_in || last.ends_before(at.past_spaces().rest()),
            };
            if !ends {
                if is_blank {
                    last.block.lines.push(whole.end..whole.end);
                    open = Some(last);
                } else if last.take(text, whole.start + at.at..whole.end, false) {
                    close(&mut found, last.block, &mut code);
                } else {
                    open = Some(last);
                }
                continue;
            }
            close(&mut found, last.block, &mut code);
        }
        containers.truncate(inside);
        if !code.iter().any(|area| area.contains(&whole.start)) {
            while let Some((container, next)) = at.begins() {
                containers.push(container);
                at = next;
            }
        }
        let line_at = whole.start + at.at;
        let at = at.past_spaces();
        let first = whole.start + at.at;
        let Some(opener) = lines::opener(at.rest()) else {
            continue;
        };
        // LaTeX is often indented; what begins with it is no code then.
        let area = code.iter().find(|area| area.contains(&first));
        let begins = |area: &Range<usize>| {
            let before = &text[area.start.min(first)..first];
            before.trim_matches([' ', '\t', '\n', '\r', '>']).is_empty()
        };
        let is_far = at.column >= at.base + CODE;
        if is_far && (opener.kind == Kind::Dollars || opener.before > 0)
            || area.is_some_and(|area| !(is_far && begins(area)))
        {
            continue;
        }
        let behind = &at.rest()[opener.before + opener.size..];
        let has_end = is_closed(&opener, behind, &all[n + 1..], &containers);
        let is_own = matches!(opener.kind, Kind::Environment(_));
        if !has_end && (!is_own || opener.before > 0) {
            continue;
        }
        let first = first + opener.before;
        let from = first + if is_own { 0 } else { opener.size };
        let mut next = Open {
            block: Block {
                kind: opener.kind,
                whole: first..first,
                line: if opener.before > 0 { first } else { line_at },
                lines: Vec::new(),
                label: None,
                is_closed: false,
            },
            known: String::new(),
            count: 1,
            has_end,
        };
        match next.take(text, from..whole.end, true) {
            true => close(&mut found, next.block, &mut code),
            false => open = Some(next),
        }
    }
    found.extend(open.map(|open| open.block));
    found
}

/// What comes behind it in the same block of code begins there.
fn close(found: &mut Vec<Block>, block: Block, code: &mut [Range<usize>]) {
    let end = block.whole.end;
    for area in code.iter_mut() {
        if area.start < end && end <= area.end {
            area.start = end;
        }
    }
    found.push(block);
}

#[cfg(test)]
mod tests {
    use serde::Deserialize;

    use super::super::links::Areas;
    use super::*;

    #[derive(Deserialize)]
    struct Case {
        text: String,
        formulas: Vec<String>,
        /// `\( \)` and `\[ \]` within a line; with a `?` those that only the
        /// note's own commands can make a formula.
        #[serde(default)]
        within: Vec<String>,
    }

    fn check(text: &str, formulas: &[String], brackets: &[String]) {
        let areas = Areas::of(text);
        let found = find(text, &areas.without_formulas);
        let found = found.iter().filter(|b| b.is_closed);
        let found = found.filter(|b| b.kind != Kind::Definitions);
        let found: Vec<_> = found.map(|b| b.whole.clone()).collect();
        let words = |ranges: &[Range<usize>]| -> Vec<_> {
            ranges.iter().map(|r| text[r.clone()].to_string()).collect()
        };
        assert_eq!(words(&found), formulas, "{text}");
        let inner = within(text).into_iter();
        let is_apart = |(range, _): &(Range<usize>, Reading)| {
            !found.iter().any(|f| f.contains(&range.start)) && !areas.is_code(range)
        };
        let inner = inner.filter(is_apart).map(|(range, reading)| {
            let sign = if reading == Reading::Maybe { "?" } else { "" };
            format!("{sign}{}", &text[range])
        });
        assert_eq!(inner.collect::<Vec<_>>(), brackets, "{text}");
    }

    #[test]
    fn the_cases_the_editor_is_tested_with() {
        let cases: Vec<Case> = serde_json::from_str(include_str!("../formula_cases.json")).unwrap();
        for case in cases {
            check(&case.text, &case.formulas, &case.within);
            // A Windows file.
            let windows = |text: &String| text.replace('\n', "\r\n");
            let formulas: Vec<_> = case.formulas.iter().map(windows).collect();
            check(&windows(&case.text), &formulas, &case.within);
        }
    }

    #[test]
    fn its_tex_is_without_the_marks_around_it() {
        let text = "> - $$\n>   a\n>\n>   b\n>   $$ {#eq:x}";
        let block = &find(text, &[])[0];
        assert_eq!(block.tex(text), "\na\n\nb\n");
        assert_eq!(block.label.as_deref(), Some("eq:x"));
        let text = "> \\begin{align}\n> a\n> \\end{align} % b";
        assert_eq!(
            find(text, &[])[0].tex(text),
            "\\begin{align}\na\n\\end{align}"
        );
    }
}
