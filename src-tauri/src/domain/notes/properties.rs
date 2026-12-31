//! The properties at the top of a note, YAML between two lines of `---`, as
//! Obsidian writes them. Two such lines are also how one sets off a few words,
//! so what is between them has to read as properties: `key: value`, what
//! belongs to a key below it, comments. Else it is a text like any other, also
//! where there is nothing between them, and further down in a note always.
//!
//! This is the one rule (`at_top`) for the app: for links, tags, templates,
//! the export. The Markdown parser has another one, so it is given a text
//! without them (`for_parser`). The page has the same rule
//! (`src/lib/note-properties.ts`); both are tested with
//! `properties_cases.json`.
//!
//! `read` gives the values, for the names and values that are offered
//! elsewhere and for the tags in them. The editor reads and changes them by
//! itself, line by line (`note-editor/properties/`); nothing here ever writes
//! one. Properties that a YAML parser cannot read have no values, as in
//! Obsidian: the editor shows them as they stand.

use std::borrow::Cow;
use std::ops::Range;
use std::sync::LazyLock;

use chrono::NaiveDate;
use regex::Regex;
use serde::Serialize;
use serde_yaml_ng::Value;
use specta::Type;

/// Only these are spaces to YAML, and to the page.
const SPACES: [char; 3] = [' ', '\t', '\r'];

/// `name: value`. A colon with no space behind it belongs to the name, and a
/// `#` with one before it begins a comment.
static KEY: LazyLock<Regex> = LazyLock::new(|| {
    let double = r#""(?:[^"\\]|\\[\s\S])*"[ \t]*"#;
    let single = "'(?:[^']|'')*'[ \\t]*";
    let plain = r#"[^ \t#:"'\[\]{}|>&*!%@`,-](?:[^ \t]|[ \t]+[^ \t#])*?[ \t]*"#;
    Regex::new(&format!("^(?:{double}|{single}|{plain}):(?:[ \\t]|$)")).unwrap()
});
/// Below a key: indented, one of a list, or the end of a bracket.
static BELOW: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(?:[ \t]|-(?:[ \t]|$)|[\]}],?$)").unwrap());

/// From the first `---` to the end of the last.
pub fn at_top(text: &str) -> Option<Range<usize>> {
    let mut at = 0;
    let mut has_key = false;
    for (n, line) in text.split_inclusive('\n').enumerate() {
        at += line.len();
        let line = line.trim_end_matches('\n').trim_end_matches(SPACES);
        match (n, line) {
            (0, line) if line.strip_prefix('\u{feff}').unwrap_or(line) == "---" => {}
            (0, _) => return None,
            (_, "---" | "...") => return has_key.then_some(0..at),
            (_, line) if KEY.is_match(line) => has_key = true,
            (_, line) if line.is_empty() || line.starts_with('#') => {}
            (_, line) if has_key && BELOW.is_match(line) => {}
            _ => return None,
        }
    }
    None
}

/// Where they end, behind their last line; 0 without any.
pub fn end(text: &str) -> usize {
    at_top(text).map_or(0, |top| top.end)
}

/// The lines of dashes below the properties, without their spaces.
pub fn rules(text: &str) -> Vec<Range<usize>> {
    let mut at = at_top(text).map_or(0, |top| top.end);
    let mut found = Vec::new();
    for line in text[at..].split_inclusive('\n') {
        let dashes = line.trim_start_matches([' ', '\t', '>']);
        let start = at + line.len() - dashes.len();
        let dashes = dashes.trim_end();
        if dashes.len() > 2 && dashes.bytes().all(|b| b == b'-') {
            found.push(start..start + dashes.len());
        }
        at += line.len();
    }
    found
}

/// The text for the parser, as long as it was: `***` is a line, too, and the
/// properties are left out.
pub fn for_parser(text: &str) -> Cow<'_, str> {
    let top = at_top(text);
    let rules = rules(text);
    if rules.is_empty() && top.is_none() {
        return Cow::Borrowed(text);
    }
    let mut out = text.to_string();
    if let Some(top) = top {
        let line = |line: &str| {
            let end = line.trim_end_matches(['\r', '\n']);
            " ".repeat(end.len()) + &line[end.len()..]
        };
        let empty: String = text[top.clone()].split_inclusive('\n').map(line).collect();
        out.replace_range(top, &empty);
    }
    for rule in rules {
        let stars = "*".repeat(rule.len());
        out.replace_range(rule, &stars);
    }
    Cow::Owned(out)
}

/// The properties as every parser knows them: no space behind the dashes, no
/// empty line first.
pub fn plain(top: &str) -> String {
    let lines: Vec<&str> = top.lines().map(str::trim_end).collect();
    let inner = &lines[1..lines.len() - 1];
    let inner = inner.iter().skip_while(|line| line.is_empty());
    let inner: Vec<&str> = inner.copied().collect();
    let end = if top.ends_with('\n') { "\n" } else { "" };
    format!("---\n{}\n---{end}", inner.join("\n"))
}

// ---------------------------------------------------------------------------
// Their values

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

    #[derive(Deserialize)]
    struct Place {
        text: String,
        properties: Option<String>,
    }

    #[test]
    fn the_cases_the_page_is_tested_with() {
        let cases: Vec<Place> =
            serde_json::from_str(include_str!("properties_cases.json")).unwrap();
        for Place { text, properties } in cases {
            let found = at_top(&text).map(|top| text[top].to_string());
            assert_eq!(found, properties, "{text}");
            assert_eq!(for_parser(&text).len(), text.len());
            let windows = text.replace('\n', "\r\n");
            assert_eq!(at_top(&windows).is_some(), properties.is_some(), "{text}");
        }
    }

    #[test]
    fn only_at_the_top() {
        let text = "---\na: 1\n---\n\n---\nb\n> ----\n";
        assert_eq!(for_parser(text), "   \n    \n   \n\n***\nb\n> ****\n");
        assert_eq!(for_parser("a\n\n---\nb\n---\n"), "a\n\n***\nb\n***\n");
        assert_eq!(for_parser("---\nWords\n---\n"), "***\nWords\n***\n");
        assert_eq!(plain("--- \n\na: 1 \n..."), "---\na: 1\n---");
    }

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
            ("---\n---\n", false),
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
