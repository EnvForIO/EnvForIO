//! Citations and references to equations as `domain::notes::cites` reads
//! them, here as things of the note.

use crate::domain::notes::cites::{is_label, Cite};

#[derive(Debug, Clone, PartialEq)]
pub struct Cited {
    pub parts: Vec<Part>,
    pub in_brackets: bool,
    /// As it is in the note.
    pub written: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Part {
    pub key: String,
    pub before: String, // "see"
    pub after: String,  // "p. 4"
    /// "eq:limit" when it is no paper, but an equation.
    pub equation: Option<String>,
}

impl Cited {
    /// None for a figure or a table, which have no numbers in EnvForIO.
    pub fn of(cite: &Cite, text: &str) -> Option<Self> {
        let parts = cite.parts.iter().map(|part| {
            let equation = equation(&part.key);
            (equation.is_some() || !is_label(&part.key)).then(|| Part {
                key: part.key.clone(),
                before: on_one_line(&part.before),
                after: on_one_line(&part.after),
                equation,
            })
        });
        Some(Self {
            parts: parts.collect::<Option<_>>()?,
            in_brackets: cite.is_bracketed,
            written: text[cite.whole.clone()].to_string(),
        })
    }
}

/// The label that "eq:limit" or, at the start of a sentence, "Eq:limit" means.
fn equation(key: &str) -> Option<String> {
    let (start, name) = key.split_once(':')?;
    start
        .eq_ignore_ascii_case("eq")
        .then(|| format!("eq:{name}"))
}

/// Without the breaks of lines, and the marks of a quote after them.
fn on_one_line(text: &str) -> String {
    let words = text.split_whitespace().filter(|word| *word != ">");
    words.collect::<Vec<_>>().join(" ")
}
