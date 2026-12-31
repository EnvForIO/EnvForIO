//! Numbered equations, in the notation of pandoc-crossref:
//!
//! ```text
//! $$
//! E = m c^2
//! $$ {#eq:energy}
//! ```
//!
//! `@eq:energy` refers to it. Only those with a label have a number, from 1 in
//! the order of the note; where two have the same label the first one counts.
//! The editor numbers them by the same rules (`note-editor/math/numbers.ts`);
//! both are tested with `equation_cases.json`.
#![allow(dead_code)] // for the export

use std::ops::Range;
use std::sync::LazyLock;

use regex::Regex;

use super::context::after_marks;
use super::links::{touches, Areas};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Equation {
    pub label: String, // "eq:energy"
    pub number: u32,
    /// The bytes from the first `$$` to the end of the label.
    pub whole: Range<usize>,
}

static END: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\$\$(?:[ \t]*\{#(eq:[^\s{}]+)[^{}\n]*\})?\s*$").unwrap());

pub fn numbered(text: &str) -> Vec<Equation> {
    if !text.contains("{#eq:") {
        return Vec::new();
    }
    let mut all: Vec<Equation> = Vec::new();
    for (whole, label) in blocks(text, &Areas::of(text).code) {
        let Some(label) = label.filter(|label| all.iter().all(|e| e.label != *label)) else {
            continue;
        };
        all.push(Equation {
            number: u32::try_from(all.len() + 1).unwrap_or(u32::MAX),
            label,
            whole,
        });
    }
    all
}

/// The formulas on lines of their own, each with its label if it has one.
/// `code`: the blocks of code. One that is never closed goes to the end.
pub(super) fn blocks(text: &str, code: &[Range<usize>]) -> Vec<(Range<usize>, Option<String>)> {
    let mut all = Vec::new();
    let mut open: Option<usize> = None; // where its first $$ is
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        let start = at + after_marks(line);
        let end = at + line.len();
        at = end;
        let line = &text[start.min(end)..end];
        let begins = open.is_none() && line.starts_with("$$");
        if open.is_none() && (!begins || code.iter().any(|c| touches(c, &(start..end)))) {
            continue;
        }
        // Behind its own `$$`, when it is the first line.
        let skipped = if begins { 2 } else { 0 };
        let Some(close) = END.captures(&line[skipped..]) else {
            // `$$a$$ and more` is no block.
            if !(begins && line[2..].contains("$$")) {
                open.get_or_insert(start);
            }
            continue;
        };
        let from = open.take().unwrap_or(start);
        let label = close.get(1).map(|label| label.as_str().to_string());
        all.push((from..start + line.trim_end().len(), label));
    }
    all.extend(open.map(|from| (from..text.len(), None)));
    all
}

#[cfg(test)]
mod tests {
    use serde::Deserialize;

    use super::*;

    #[derive(Deserialize)]
    struct Case {
        text: String,
        labels: Vec<String>,
    }

    #[test]
    fn the_cases_the_editor_is_tested_with() {
        let cases: Vec<Case> = serde_json::from_str(include_str!("equation_cases.json")).unwrap();
        for Case { text, labels } in cases {
            let found = numbered(&text);
            let named: Vec<_> = found.iter().map(|e| e.label.clone()).collect();
            assert_eq!(named, labels, "{text}");
            let counted: Vec<_> = found.iter().map(|e| e.number).collect();
            assert_eq!(counted, (1..=labels.len() as u32).collect::<Vec<_>>());
        }
    }

    #[test]
    fn it_reaches_to_the_end_of_its_label() {
        let text = "a\n\n$$\nx\n$$ {#eq:x}\n\nb";
        assert_eq!(&text[numbered(text)[0].whole.clone()], "$$\nx\n$$ {#eq:x}");
    }
}
