//! The fields a template can have, and what stands in them. Their names are
//! English in every language: a template is a file, and has to work when the
//! language is changed or the folder is shared.
//!
//! The editor knows the same names (`pages/notes/templates/fields.ts`); both
//! are tested with `fields.json`.

use std::collections::HashMap;

use chrono::NaiveDateTime;

use crate::domain::notes::week::Week;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Value {
    /// Anything somebody typed: it must not be read as Markdown.
    Text(String),
    /// What goes between `[[` and `]]`.
    Link(String),
    /// A citation key, for `[@key]`.
    Key(String),
}

pub type Values = HashMap<&'static str, Value>;

/// What a note can be about, by the link that says so.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Run,
    Paper,
    Idea,
}

const OF_RUN: [&str; 10] = [
    "run",
    "run title",
    "run result",
    "result",
    "outcome",
    "machine",
    "gpus",
    "duration",
    "commit",
    "branch",
];
const OF_PAPER: [&str; 5] = [
    "paper",
    "paper title",
    "authors",
    "paper year",
    "citation key",
];
// A run's idea is filled in too, so these say less than the others.
const OF_IDEA: [&str; 2] = ["idea", "idea title"];
const OF_ANY: [&str; 5] = ["title", "date", "time", "year", "week"];

/// Every field, empty but for the day.
pub fn blank(day: NaiveDateTime) -> Values {
    let links = ["run", "paper", "idea"];
    let empty = |name: &'static str| match name {
        name if links.contains(&name) => (name, Value::Link(String::new())),
        "citation key" => (name, Value::Key(String::new())),
        name => (name, Value::Text(String::new())),
    };
    let all = OF_ANY
        .iter()
        .chain(&OF_RUN)
        .chain(&OF_PAPER)
        .chain(&OF_IDEA);
    let mut values: Values = all.map(|name| empty(name)).collect();
    let mut set = |name, text: String| values.insert(name, Value::Text(text));
    set("date", day.format("%Y-%m-%d").to_string());
    set("time", day.format("%H:%M").to_string());
    set("year", day.format("%Y").to_string());
    set("week", Week::of(day.date()).name());
    values
}

/// The names in `{{ }}` in a text, as `Values` has them.
pub fn names_in(text: &str) -> impl Iterator<Item = String> + '_ {
    super::fill::FIELD
        .captures_iter(text)
        .map(|field| normal(&field[1]))
}

/// `Run  Title` is `run title`.
pub(super) fn normal(name: &str) -> String {
    let words: Vec<_> = name.split_whitespace().map(str::to_lowercase).collect();
    words.join(" ")
}

/// What a template wants to be filled from, if anything.
pub fn kind_of(text: &str) -> Option<Kind> {
    let names: Vec<String> = names_in(text).collect();
    let has = |of: &[&str]| names.iter().any(|name| of.contains(&name.as_str()));
    [
        (Kind::Run, &OF_RUN[..]),
        (Kind::Paper, &OF_PAPER),
        (Kind::Idea, &OF_IDEA),
    ]
    .into_iter()
    .find_map(|(kind, of)| has(of).then_some(kind))
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;

    #[test]
    fn the_editor_knows_the_same_ones() {
        let known: BTreeSet<String> = serde_json::from_str(include_str!("fields.json")).unwrap();
        let now = "2027-01-01T09:05:00".parse().unwrap();
        let values = blank(now);
        assert_eq!(
            values
                .keys()
                .map(|k| k.to_string())
                .collect::<BTreeSet<_>>(),
            known
        );
        assert_eq!(values["week"], Value::Text("2026-W53".into()));
        assert_eq!(values["time"], Value::Text("09:05".into()));
    }

    #[test]
    fn a_template_is_filled_from_what_its_fields_are_of() {
        let kinds: Vec<_> = super::super::FIRST
            .iter()
            .map(|(_, text)| kind_of(text))
            .collect();
        assert_eq!(
            kinds,
            [Some(Kind::Run), Some(Kind::Paper), Some(Kind::Idea), None]
        );
        assert_eq!(kind_of("{{ Citation  Key }}"), Some(Kind::Paper));
    }
}
