//! The properties at the top of a note, YAML between `---` lines, as Obsidian
//! writes them: for the names and values that are offered elsewhere, and for
//! the tags in them. The editor reads and changes them by itself, line by line
//! (`note-editor/properties/`); nothing here ever writes one.
//!
//! What a YAML parser cannot read has no properties, as in Obsidian.

use std::sync::LazyLock;

use chrono::NaiveDate;
use regex::Regex;
use serde::Serialize;
use serde_yaml_ng::Value;
use specta::Type;

use super::templates::top_end;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Type)]
pub enum PropertyKind {
    Text,
    Number,
    Date,
    Checkbox,
    List,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Property {
    pub name: String,
    /// None: without a value, so it may be of any kind.
    pub kind: Option<PropertyKind>,
    pub values: Vec<String>,
}

/// How the first line with anything in it begins, if they are properties and
/// not a text between two rules. The editor has the same (`read.ts`).
static FIRST: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[^\s#\-].*?:(?:\s|$)").unwrap());

/// The end of the properties with their `---` lines, 0 when there are none.
pub fn end(text: &str) -> usize {
    let end = top_end(text);
    let mut lines = text[..end].lines().skip(1);
    let first = lines.find(|line| !line.trim().is_empty() && !line.starts_with('#'));
    match first {
        Some(line) if line.starts_with("---") || line.starts_with("...") => end,
        Some(line) if !FIRST.is_match(line) => 0,
        _ => end,
    }
}

fn one(value: &Value) -> Option<(PropertyKind, String)> {
    match value {
        Value::Bool(on) => Some((PropertyKind::Checkbox, on.to_string())),
        Value::Number(number) => Some((PropertyKind::Number, number.to_string())),
        Value::String(text) => {
            let is_date = text.len() == 10 && text.parse::<NaiveDate>().is_ok();
            let kind = match is_date {
                true => PropertyKind::Date,
                false => PropertyKind::Text,
            };
            Some((kind, text.clone()))
        }
        _ => None,
    }
}

/// Those that the editor can show as a value or a list of values.
pub fn read(text: &str) -> Vec<Property> {
    let top = &text[..end(text)];
    let yaml = top.split_once('\n').map_or("", |(_, rest)| rest);
    let yaml = yaml.trim_end().trim_end_matches(['-', '.']);
    let Ok(Value::Mapping(all)) = serde_yaml_ng::from_str(yaml) else {
        return Vec::new();
    };
    let property = |(name, value): (&Value, &Value)| {
        let name = one(name)?.1;
        let (kind, values) = match value {
            Value::Null => (None, Vec::new()),
            Value::Sequence(items) => {
                let items: Vec<_> = items.iter().filter(|item| !item.is_null()).collect();
                let read = items.iter().map(|item| Some(one(item)?.1));
                (Some(PropertyKind::List), read.collect::<Option<Vec<_>>>()?)
            }
            value => {
                let (kind, said) = one(value)?;
                (Some(kind), vec![said])
            }
        };
        Some(Property { name, kind, values })
    };
    all.iter().filter_map(property).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;

    #[test]
    fn reads_what_obsidian_writes() {
        let text = "---\nstatus: draft\nseeds: 5\ndone: true\non: 2026-12-31\nempty:\n\
                    tags:\n  - a\n  - 3\nup: \"[[Note]]\"\nmore: {a: 1}\n---\n# T";
        let said: Vec<_> = read(text)
            .into_iter()
            .map(|p| format!("{} {:?} {}", p.name, p.kind, p.values.join("|")))
            .collect();
        assert_eq!(
            said,
            [
                "status Some(Text) draft",
                "seeds Some(Number) 5",
                "done Some(Checkbox) true",
                "on Some(Date) 2026-12-31",
                "empty None ",
                "tags Some(List) a|3",
                "up Some(Text) [[Note]]",
            ]
        );
    }

    #[test]
    fn a_text_between_rules_is_none() {
        for (text, has) in [
            ("---\n---\n", true),
            ("---\na: b\n---", true),
            ("---\n# why\n\na: b\n...\nx", true),
            ("---\nA quiet day.\n---\n", false),
            ("---\n- a\n---\n", false),
            ("---\na: b\n", false),
            ("x\n---\na: b\n---\n", false),
        ] {
            assert_eq!(end(text) > 0, has, "{text:?}");
        }
        assert!(read("---\na: [b\n---\n").is_empty());
        assert!(read("").is_empty());
    }

    /// The editor reads and writes them without a YAML parser. What it says of
    /// these texts, and what it makes of them, has to be what one says.
    #[test]
    fn the_editor_reads_them_as_a_yaml_parser_does() {
        #[derive(Deserialize)]
        struct Case {
            text: String,
            /// Name, kind and value; without a kind where it is not sure.
            read: Vec<(String, String, serde_json::Value)>,
        }
        let cases: Vec<Case> =
            serde_json::from_str(include_str!("property_cases.json")).expect("the cases");
        for case in cases {
            let found = read(&case.text);
            for (name, kind, value) in &case.read {
                if kind == "source" {
                    continue;
                }
                let property = found.iter().find(|p| p.name == *name);
                let property = property.unwrap_or_else(|| panic!("{name} in {}", case.text));
                let values: Vec<&str> = match value {
                    serde_json::Value::Array(items) => {
                        items.iter().filter_map(|item| item.as_str()).collect()
                    }
                    serde_json::Value::String(text) if kind != "empty" => vec![text],
                    _ => vec![],
                };
                let said = property.kind.map_or("empty".into(), |k| format!("{k:?}"));
                assert_eq!(said.to_lowercase(), *kind, "{name} in {}", case.text);
                if kind != "number" {
                    assert_eq!(property.values, values, "{name} in {}", case.text);
                }
            }
        }
    }
}
