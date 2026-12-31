//! Which row of which formula has which number.
//!
//! LaTeX's rules, tried with pdfTeX. The editor has the same ones
//! (`note-editor/math/count.ts`), both are tested with `equation_cases.json`:
//! - `equation` and `multline` have one number, `align` and the like one for
//!   each row, those with a star none
//! - `\nonumber` and `\notag` take it away, wherever they stand in the row
//! - `\tag{A}` is a name of its own, and no number is used up
//! - `\\` at the very end begins one more row, which is empty and has a number
//! - `subequations` uses up a number, 3, and those in it are 3a, 3b
//!
//! In `$$ … $$` and `\[ … \]` only what has a name has a number.

use super::rows::Scan;

/// What stands at the right of a row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sign {
    pub number: String, // "3", "3a", or the word of its `\tag`
    pub is_bare: bool,
}

/// Counts through a note; a label is known after it was met.
#[derive(Debug, Default)]
pub struct Counter {
    at: usize,
    pub labels: Vec<(String, String)>, // with the number
}

impl Counter {
    fn next(&mut self) -> String {
        self.at += 1;
        self.at.to_string()
    }

    pub fn knows(&self, label: &str) -> bool {
        self.labels.iter().any(|(known, _)| known == label)
    }

    /// Whether this is the first of its name, which counts.
    fn name(&mut self, label: Option<&str>, number: &str) -> bool {
        let label = label.filter(|label| !self.knows(label));
        let is_new = label.is_some();
        self.labels
            .extend(label.map(|label| (label.to_string(), number.to_string())));
        is_new
    }
}

/// 0 is "a", 26 "aa". LaTeX itself stops at z.
fn letter(n: usize) -> String {
    let last = char::from(b'a' + (n % 26) as u8);
    match n {
        0..26 => last.to_string(),
        n => letter(n / 26 - 1) + &last.to_string(),
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Numbered {
    /// For each part one for each row.
    pub signs: Vec<Vec<Option<Sign>>>,
    /// Of the whole formula, for a `{#eq:name}` or `subequations`.
    pub whole: Option<String>,
    /// The labels that lead here.
    pub labels: Vec<String>,
}

/// `label`: that of `$$ … $$ {#eq:limit}`, which stands for all of it.
pub fn numbers(scan: &Scan, label: Option<&str>, counter: &mut Counter) -> Numbered {
    let mut found = Numbered::default();
    if let Some(label) = label {
        let parts = scan.parts.iter();
        found.signs = parts.map(|part| vec![None; part.rows.len()]).collect();
        if !counter.knows(label) {
            let number = counter.next();
            counter.name(Some(label), &number);
            found.whole = Some(number);
            found.labels.push(label.to_string());
        }
        return found;
    }
    if scan.is_group {
        let number = counter.next();
        let label = scan.label.as_ref().map(|(label, _)| label.as_str());
        if counter.name(label, &number) {
            found.labels.extend(label.map(str::to_string));
        }
        found.whole = Some(number);
    }
    let mut below = 0;
    for part in &scan.parts {
        let mut signs = Vec::new();
        for row in &part.rows {
            let label = row.label.as_ref().map(|(label, _)| label.as_str());
            let is_named = label.is_some_and(|label| !counter.knows(label));
            let sign = if let Some(tag) = &row.tag {
                Some(Sign {
                    number: tag.clone(),
                    is_bare: row.is_bare,
                })
            } else if !row.has_nonumber && !part.has_star && (scan.is_own || is_named) {
                let number = match &found.whole {
                    Some(parent) => {
                        below += 1;
                        parent.clone() + &letter(below - 1)
                    }
                    None => counter.next(),
                };
                Some(Sign {
                    number,
                    is_bare: false,
                })
            } else {
                None
            };
            if let Some(sign) = &sign {
                if counter.name(label, &sign.number) {
                    found.labels.extend(label.map(str::to_string));
                }
            }
            signs.push(sign);
        }
        found.signs.push(signs);
    }
    found
}
