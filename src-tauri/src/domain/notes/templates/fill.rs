//! A template's text with its fields filled. Each value is written so that it
//! stays a value where its field stands: in a sentence, a table, code, the
//! properties at the top, a link. All fields are filled in one go, so one in a
//! value ("{{date}}" in a run's title) is text.
//!
//! What is no field stays as it is; the editor underlines it in the template.

use std::sync::LazyLock;

use chrono::NaiveDateTime;
use regex::Regex;

use super::days::{todo_on, written};
use super::escape::{
    escaped, in_address, in_code, in_double_quotes, in_single_quotes, link_label, one_line, yaml,
    yaml_item,
};
use super::fields::{normal, Value, Values};
use super::names::file_name;
use crate::domain::notes::properties;

pub(super) static FIELD: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\{\{[ \t]*([^{}\n]*?)[ \t]*\}\}").unwrap());

fn value(name: &str, values: &Values, at: NaiveDateTime) -> Option<Value> {
    if let Some(value) = values.get(normal(name).as_str()) {
        return Some(value.clone());
    }
    let (name, format) = name.split_once(':')?;
    let is_moment = ["date", "time"].contains(&normal(name).as_str());
    let said = is_moment.then(|| written(format.trim(), at))??;
    Some(Value::Text(said))
}

fn words(value: &Value) -> String {
    one_line(match value {
        Value::Text(text) | Value::Key(text) => text,
        // As a reader sees it.
        Value::Link(insert) => insert.split_once('|').map_or(insert, |(_, label)| label),
    })
}

/// The name of a note or folder; its values bring no `/` along.
pub fn fill_name(pattern: &str, values: &Values, at: NaiveDateTime) -> String {
    let fill = |field: &regex::Captures| match value(&field[1], values, at) {
        Some(value) => file_name(&words(&value)),
        None => field[0].to_string(),
    };
    FIELD.replace_all(pattern, fill).into_owned()
}

// ---------------------------------------------------------------------------
// Where a field stands

#[derive(Clone, Copy, PartialEq, Eq)]
enum Place {
    Text,
    Code,
    /// In the brackets of a `[[link]]`, before its `|` and after it.
    Target,
    Label,
    Address,
    Key,
}

/// What `before` leaves open; `after` closes it.
fn place(before: &str, after: &str) -> Place {
    let ticks = before.matches('`').count();
    if ticks % 2 == 1 && after.contains('`') {
        return Place::Code;
    }
    if before.ends_with('@') {
        return Place::Key;
    }
    let open = before.rfind("[[");
    if let Some(open) = open.filter(|at| !before[*at..].contains("]]") && after.contains("]]")) {
        return match before[open..].contains('|') {
            true => Place::Label,
            false => Place::Target,
        };
    }
    let open = before.rfind("](");
    match open.filter(|at| !before[*at..].contains(')') && after.contains(')')) {
        Some(_) => Place::Address,
        None => Place::Text,
    }
}

static MARKS: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[\s>]*(?:(?:[-*+]|\d{1,9}[.)])\s+(?:\[.\]\s+)?[\s>]*)*$").unwrap()
});

fn is_row(line: &str) -> bool {
    line.trim_start().starts_with('|') || line.contains(" | ")
}

fn in_line(value: &Value, place: Place, is_start: bool, is_row: bool) -> String {
    let said = match (place, value) {
        (Place::Text, Value::Text(text)) => return escaped(&one_line(text), is_start),
        (Place::Text, Value::Key(key)) => return escaped(key, is_start),
        (Place::Text, Value::Link(insert)) if insert.is_empty() => String::new(),
        (Place::Text, Value::Link(insert)) => format!("[[{insert}]]"),
        (Place::Code, value) => in_code(&words(value)),
        (Place::Target, Value::Link(insert)) => insert.clone(),
        (Place::Target, value) => file_name(&words(value)),
        (Place::Label, value) => link_label(&words(value)),
        (Place::Address, value) => in_address(&words(value)),
        (Place::Key, value) => words(value),
    };
    match is_row {
        true => said.replace('|', "\\|"), // else it would end the cell
        false => said,
    }
}

/// `in_code`: the line is part of a block of code.
fn fill_line(line: &str, values: &Values, at: NaiveDateTime, in_code: bool) -> String {
    let mut out = String::with_capacity(line.len() + 32);
    let (mut from, mut ends_empty) = (0, false);
    for field in FIELD.captures_iter(line) {
        let whole = field.get(0).expect("the match itself").range();
        let Some(value) = value(&field[1], values, at) else {
            continue;
        };
        out += &line[from..whole.start];
        from = whole.end;
        let place = match in_code {
            true => Place::Code,
            false => place(&line[..whole.start], &line[whole.end..]),
        };
        let said = in_line(
            &value,
            place,
            MARKS.is_match(&out),
            is_row(line) && !in_code,
        );
        ends_empty = said.is_empty();
        out += &said;
    }
    out += &line[from..];
    // "- Idea: " without an idea: no space is left at the end.
    match ends_empty && from == line.len() {
        true => out.trim_end().to_string(),
        false => out,
    }
}

// ---------------------------------------------------------------------------
// The properties at the top

static PROPERTY: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"^(\s*(?:-\s+)*(?:[^\s:#\["'{][^:]*:(?:\s+|$))?)(.*)$"#).unwrap()
});

fn fill_property(line: &str, values: &Values, at: NaiveDateTime) -> String {
    if !FIELD.is_match(line) {
        return line.to_string();
    }
    let Some(parts) = PROPERTY.captures(line) else {
        return line.to_string();
    };
    let (key, written) = (&parts[1], &parts[2]);
    let fill = |quote: fn(&str) -> String| {
        let one = |field: &regex::Captures| {
            let Some(value) = value(&field[1], values, at) else {
                return field[0].to_string();
            };
            let whole = field.get(0).expect("the match itself").range();
            let around = place(&written[..whole.start], &written[whole.end..]);
            quote(&match (around, &value) {
                (Place::Target | Place::Label, _) => in_line(&value, around, false, false),
                (_, Value::Link(insert)) if !insert.is_empty() => format!("[[{insert}]]"),
                _ => words(&value),
            })
        };
        FIELD.replace_all(written, one).into_owned()
    };
    let is_list = written.starts_with(['[', '{']) && !written.starts_with("[[");
    let said = match written.chars().next() {
        // `{{title}}` begins with a brace too.
        _ if written.starts_with("{{") => yaml(&fill(str::to_string)),
        Some('"') => fill(in_double_quotes),
        Some('\'') => fill(in_single_quotes),
        _ if is_list => fill(yaml_item),
        _ => yaml(&fill(str::to_string)),
    };
    format!("{key}{said}").trim_end().to_string()
}

// ---------------------------------------------------------------------------

/// The text of a new note. `at` is now, with EnvForIO's day.
pub fn fill(body: &str, values: &Values, at: NaiveDateTime) -> String {
    let (top, below) = body.split_at(properties::end(body));
    let top = top.split('\n').map(|line| fill_property(line, values, at));
    let mut out = top.collect::<Vec<_>>().join("\n");

    let mut fence: Option<&str> = None; // what opened the block of code
    for (i, line) in below.split('\n').enumerate() {
        if i > 0 {
            out.push('\n');
        }
        let trimmed = line.trim_start();
        let is_fence = ["```", "~~~"].into_iter().find(|f| trimmed.starts_with(f));
        let is_code = fence.is_some();
        match (fence, is_fence) {
            (None, Some(mark)) => fence = Some(mark),
            (Some(open), Some(mark)) if open == mark => fence = None,
            _ => {}
        }
        if is_code || is_fence.is_some() {
            out += &fill_line(line, values, at, true);
            continue;
        }
        let day = todo_on(line, at.date());
        out += &fill_line(day.as_deref().unwrap_or(line), values, at, false);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::super::fields::blank;
    use super::super::{read, FIRST};
    use super::*;
    use crate::domain::notes::links;

    fn now() -> NaiveDateTime {
        "2026-12-30T14:05:00".parse().unwrap()
    }

    fn values(title: &str) -> Values {
        let mut values = blank(now());
        let mut set = |name, value| values.insert(name, value);
        set("title", Value::Text(title.into()));
        set("run title", Value::Text(title.into()));
        set("run", Value::Link(format!("run:a-1|{}", link_label(title))));
        set("citation key", Value::Key("li2026_a".into()));
        values
    }

    #[test]
    fn a_field_is_filled_as_the_place_asks() {
        let title = "a [[b]] | $c$ {{date}}\n# d";
        for (template, note) in [
            ("# {{title}}", r"# a \[\[b\]\] \| \$c\$ {{date}} \# d"),
            ("{{ Title }} is", r"a \[\[b\]\] \| \$c\$ {{date}} \# d is"),
            ("`{{title}}`", "`a [[b]] | $c$ {{date}} # d`"),
            ("[[{{title}}]]", "[[a ((b)) - $c$ {{date}} d]]"),
            ("[[X|{{title}}]]", "[[X|a ((b)) / c {{date}} # d]]"),
            (
                "[x](https://a.b/{{title}})",
                "[x](https://a.b/a%20[[b]]%20|%20$c$%20{{date}}%20#%20d)",
            ),
            (
                "- Run: {{run}}",
                "- Run: [[run:a-1|a ((b)) / c {{date}} # d]]",
            ),
            (
                "| Run | {{run}} |",
                r"| Run | [[run:a-1\|a ((b)) / c {{date}} # d]] |",
            ),
            ("[@{{citation key}}]", "[@li2026_a]"),
            ("Idea: {{idea}}", "Idea:"),
            (
                "{{date}} {{time}} {{week}} {{date:DD.MM.}}",
                "2026-12-30 14:05 2026-W53 30.12.",
            ),
            (
                "{{titel}} {{date:Do}} {{}} {title}",
                "{{titel}} {{date:Do}} {{}} {title}",
            ),
            ("- [ ] {{machine}} tomorrow", "- [ ]  2026-12-31"),
        ] {
            assert_eq!(fill(template, &values(title), now()), note, "{template}");
        }
    }

    #[test]
    fn properties_stay_properties() {
        let template = "---\ntitle: {{title}}\naliases: [{{title}}, b]\nrun: {{run}}\n\
                        said: \"{{title}}\"\nother: '{{title}}'\non: {{date}}\nyear: {{year}}\n\
                        note: On {{title}}\ntags:\n  - {{title}}\n  - x # {{y}}\n---\n{{title}}";
        let note = fill(template, &values("a: \"b\" 'c'"), now());
        assert_eq!(
            note,
            "---\ntitle: \"a: \\\"b\\\" 'c'\"\naliases: [\"a: \\\"b\\\" 'c'\", b]\n\
             run: \"[[run:a-1|a: \\\"b\\\" 'c']]\"\nsaid: \"a: \\\"b\\\" 'c'\"\n\
             other: 'a: \"b\" ''c'''\non: 2026-12-30\nyear: 2026\n\
             note: \"On a: \\\"b\\\" 'c'\"\ntags:\n  - \"a: \\\"b\\\" 'c'\"\n  - \"x # {{y}}\"\n---\n\
             a: \"b\" 'c'"
        );
    }

    #[test]
    fn code_is_code_and_its_to_dos_are_none() {
        let template = "```\n- [ ] {{title}} tomorrow\n~~~\n```\n- [ ] redo tomorrow";
        let note = fill(template, &values("a*b`"), now());
        assert_eq!(
            note,
            "```\n- [ ] a*b' tomorrow\n~~~\n```\n- [ ] redo 2026-12-31"
        );
    }

    #[test]
    fn whatever_a_title_is_the_note_has_the_same_links_and_lines() {
        let signs: Vec<char> = "ab [](){}|$#*_~=%<>!&@`\\-+.:\n".chars().collect();
        let mut seed = 5_u64;
        for _ in 0..5_000 {
            let mut next = || {
                seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
                (seed >> 33) as usize
            };
            let title: String = (0..12).map(|_| signs[next() % signs.len()]).collect();
            for (name, text) in FIRST {
                let template = read(text).body;
                let note = fill(&template, &values(&title), now());
                assert_eq!(note.lines().count(), template.lines().count());
                let found = links::find(&note);
                let targets: Vec<_> = found.links.iter().map(|l| l.target.as_str()).collect();
                let wanted: &[&str] = match name {
                    "Experiment" => &["run:a-1"],
                    "Paper" => &["li2026_a"],
                    _ => &[],
                };
                assert_eq!(targets, wanted, "{title:?}\n{note}");
                assert!(found.unsure.is_empty(), "{title:?}\n{note}");
            }
        }
    }

    #[test]
    fn a_name_takes_no_folder_from_a_value() {
        let mut values = values("GPU/CPU: a study");
        values.insert("paper", Value::Link("paper:x|Li 2026, A/B".into()));
        let of = |pattern: &str| fill_name(pattern, &values, now());
        assert_eq!(of("Papers/{{title}}"), "Papers/GPU-CPU - a study");
        assert_eq!(of("{{date}} {{paper}}"), "2026-12-30 Li 2026, A-B");
    }
}
