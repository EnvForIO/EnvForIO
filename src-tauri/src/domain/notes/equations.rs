//! Numbered equations: LaTeX's own, `\begin{align} … \end{align}`, and those
//! in the notation of pandoc-crossref:
//!
//! ```text
//! $$
//! E = m c^2
//! $$ {#eq:energy}
//! ```
//!
//! `@eq:energy`, `\eqref{eq:energy}` and `\ref{eq:energy}` refer to either.
//! One count from 1 in the order of the note; where two have the same label
//! the first one counts. `formulas/numbers.rs` says what has a number. The editor
//! numbers them by the same rules (`note-editor/math/numbers.ts`); both are
//! tested with `equation_cases.json`.

use std::ops::Range;

use super::formulas::{self, macros, numbers, rows, Block, Kind};
use super::links::Areas;

/// A formula of the note, with its numbers.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Formula {
    pub block: Block,
    /// Without the definitions of commands that are in it.
    pub tex: String,
    pub definitions: Vec<String>,
    pub scan: rows::Scan,
    pub numbers: numbers::Numbered,
}

/// All formulas that are closed, and the definitions between them.
pub fn read(text: &str) -> Vec<Formula> {
    if !formulas::may_have(text) {
        return Vec::new();
    }
    let blocks = formulas::find(text, &Areas::of(text).without_formulas);
    let mut counter = numbers::Counter::default();
    let closed = blocks.into_iter().filter(|block| block.is_closed);
    let formulas = closed.map(|block| {
        let is_own = matches!(block.kind, Kind::Environment(_));
        let (tex, definitions) = macros::take_definitions(&block.tex(text));
        let (scan, numbers) = match block.kind {
            Kind::Definitions => Default::default(),
            _ => {
                let scan = rows::scan(&tex, is_own);
                let found = numbers::numbers(&scan, block.label.as_deref(), &mut counter);
                (scan, found)
            }
        };
        Formula {
            block,
            tex,
            definitions,
            scan,
            numbers,
        }
    });
    formulas.collect()
}

/// All commands that are defined, in their order.
pub fn definitions(text: &str) -> Vec<String> {
    if !formulas::may_have(text) {
        return Vec::new();
    }
    let areas = Areas::of(text);
    let mut found = Vec::new();
    let mut at = 0;
    while let Some(next) = text[at..].find('\\') {
        at += next;
        let definition = macros::definition_at(text, at);
        match definition.filter(|_| !areas.is_in_code(at)) {
            Some(definition) => {
                found.push(text[at..definition.end].to_string());
                at = definition.end;
            }
            None => at += 1 + text[at + 1..].chars().next().map_or(0, char::len_utf8),
        }
    }
    found
}

/// Every formula on lines of its own, with its `{#eq:label}` if it has one.
/// `code`: the blocks of code and HTML. One that is never closed goes to the end.
pub(super) fn blocks(text: &str, code: &[Range<usize>]) -> Vec<(Range<usize>, Option<String>)> {
    let blocks = formulas::find(text, code).into_iter();
    blocks.map(|block| (block.whole, block.label)).collect()
}

#[cfg(test)]
mod tests {
    use serde::Deserialize;

    use super::*;

    #[derive(Deserialize)]
    struct Case {
        text: String,
        labels: Vec<String>,
        numbers: Vec<String>,
        shown: Vec<String>,
    }

    /// The labels of a text with their numbers, and all that is shown.
    fn numbered(text: &str) -> (Vec<String>, Vec<String>, Vec<String>) {
        let mut counter = numbers::Counter::default();
        let mut shown = Vec::new();
        for Formula { block, scan, .. } in read(text) {
            let numbers = numbers::numbers(&scan, block.label.as_deref(), &mut counter);
            shown.extend(
                numbers
                    .signs
                    .iter()
                    .flatten()
                    .flatten()
                    .map(|sign| match sign.is_bare {
                        true => sign.number.clone(),
                        false => format!("({})", sign.number),
                    }),
            );
            let whole = numbers.whole.filter(|_| !scan.is_group);
            shown.extend(whole.map(|number| format!("({number})")));
        }
        let (labels, numbers) = counter.labels.into_iter().unzip();
        (labels, numbers, shown)
    }

    #[test]
    fn the_cases_the_editor_is_tested_with() {
        let cases: Vec<Case> = serde_json::from_str(include_str!("equation_cases.json")).unwrap();
        for case in cases {
            let expected = (case.labels, case.numbers, case.shown);
            assert_eq!(numbered(&case.text), expected, "{}", case.text);
            let windows = case.text.replace('\n', "\r\n");
            assert_eq!(numbered(&windows), expected, "{windows}");
        }
    }

    #[test]
    fn it_reaches_to_the_end_of_its_label() {
        let text = "a\n\n$$\nx\n$$ {#eq:x}\n\nb";
        let whole = read(text)[0].block.whole.clone();
        assert_eq!(&text[whole], "$$\nx\n$$ {#eq:x}");
    }
}
