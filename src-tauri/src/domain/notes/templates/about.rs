//! What a note is about: how EnvForIO knows that a run, a paper or an idea has
//! a note of its own. Nothing is remembered of it but the link in the note.
//!
//! ```text
//! # Per-class threshold, seed 3
//!
//! - Run: [[run:20261230-081204-000-72|Per-class threshold, seed 3]]
//! - Idea: [[idea:20261104-093000-120|One threshold per class]]
//! ```
//!
//! It is the first link above the second heading that has a line to itself
//! behind a word and a colon, or in a row of a table or the properties. A run
//! named in a sentence, or in the list of a week's note, is only mentioned.

use std::ops::Range;
use std::sync::LazyLock;

use regex::Regex;

use crate::domain::notes::links::{find, Kind, Link};
use crate::domain::notes::properties;

/// A link that says something of the whole note.
struct Fact<'a> {
    link: &'a Link,
    line: Range<usize>, // with its line end
    in_top: bool,
}

/// Where the first part of a text ends: at its second heading, or the first
/// one that is not the title.
fn head_end(text: &str) -> usize {
    let mut at = properties::end(text);
    let (mut has_title, mut in_code) = (false, false);
    for line in text[at..].split_inclusive('\n') {
        let start = line.trim_start();
        in_code ^= start.starts_with("```") || start.starts_with("~~~");
        let level = line.len() - line.trim_start_matches('#').len();
        let is_heading = (1..=6).contains(&level) && line[level..].starts_with([' ', '\t', '\n']);
        if is_heading && !in_code {
            if has_title || level > 1 {
                return at;
            }
            has_title = true;
        }
        at += line.len();
    }
    at
}

static WORD: LazyLock<Regex> = LazyLock::new(|| {
    let word = r"[^\[\]|:：]{1,40}";
    Regex::new(&format!(
        r#"^[\s>]*(?:[-*+]\s+)?{word}[:：][*_]{{0,2}}\s*["']?$|^\s*\|{word}\|\s*$"#
    ))
    .unwrap()
});

fn facts<'a>(text: &str, links: &'a [Link]) -> Vec<Fact<'a>> {
    let (top, head) = (properties::end(text), head_end(text));
    let is_thing = |link: &&Link| {
        let target = &link.target;
        let is_known = ["run:", "paper:", "idea:"].iter();
        link.kind == Kind::Wiki && is_known.clone().any(|start| target.starts_with(start))
    };
    let above = links.iter().filter(|link| link.whole.end <= head);
    let fact = |link: &'a Link| {
        let start = text[..link.whole.start].rfind('\n').map_or(0, |at| at + 1);
        let rest = &text[link.whole.end..];
        let end = rest.find('\n').map_or(rest.len(), |at| at + 1);
        let after = rest[..end].trim();
        let is_alone = ["", "\"", "'", "|"].contains(&after);
        let is_fact = is_alone && WORD.is_match(&text[start..link.whole.start]);
        is_fact.then(|| Fact {
            link,
            line: start..link.whole.end + end,
            in_top: link.whole.start < top,
        })
    };
    above.filter(is_thing).filter_map(fact).collect()
}

/// What the note is about, as the link in it goes by: `run:2026...`.
pub fn about<'a>(text: &str, links: &'a [Link]) -> Option<&'a str> {
    let first = facts(text, links).into_iter().next()?;
    Some(&first.link.target)
}

/// `text` as a note about what `insert` leads to: `word`, as in "Run", and
/// the link come first, if the template has another order or none of it.
pub fn made_about(text: String, word: &str, insert: &str) -> String {
    let target = insert.split('|').next().unwrap_or(insert);
    let links = find(&text).links;
    let facts = facts(&text, &links);
    let ours = facts.iter().position(|fact| fact.link.target == target);
    if ours == Some(0) {
        return text;
    }
    let first = facts.first();
    if let (Some(first), Some(ours)) = (first, ours.map(|at| &facts[at])) {
        let line = &text[ours.line.clone()];
        let is_cell = line.trim_start().starts_with('|');
        if first.in_top == ours.in_top && !is_cell && line.ends_with('\n') {
            let (to, from) = (first.line.start, ours.line.clone());
            let between = &text[to..from.start];
            return [&text[..to], line, between, &text[from.end..]].concat();
        }
    }
    if first.is_some_and(|first| first.in_top) {
        let below = text.find('\n').map_or(text.len(), |at| at + 1);
        let word = word.to_lowercase();
        let insert = insert.replace('\\', "\\\\").replace('"', "\\\"");
        return format!(
            "{}{word}: \"[[{insert}]]\"\n{}",
            &text[..below],
            &text[below..]
        );
    }
    // Below the title, above all else.
    let start = properties::end(&text);
    let below = &text[start..];
    let blank = below.len() - below.trim_start_matches('\n').len();
    let title = below[blank..].split_inclusive('\n').next();
    let title = title.filter(|line| line.starts_with("# "));
    let at = start + title.map_or(0, |line| blank + line.len());
    let rest = text[at..].trim_start_matches('\n');
    let gap = match rest.is_empty() || rest.starts_with("- ") {
        true => "",
        false => "\n",
    };
    let above = &text[..at];
    let mut lead = String::new();
    if !above.is_empty() {
        lead += if above.ends_with('\n') { "\n" } else { "\n\n" };
    }
    format!("{above}{lead}- {word}: [[{insert}]]\n{gap}{rest}")
}

#[cfg(test)]
mod tests {
    use super::*;

    const RUN: &str = "run:a-1|EMA, seed 3";

    fn of(text: &str) -> String {
        let found = find(text);
        about(text, &found.links).unwrap_or("-").to_string()
    }

    #[test]
    fn a_note_is_about_what_its_first_lines_name() {
        for (text, said) in [
            ("# T\n\n- Run: [[run:a|x]]\n- Idea: [[idea:b|y]]\n", "run:a"),
            (
                "- **Idea:** [[idea:b|y]]\n- Best run: [[run:a|x]]",
                "idea:b",
            ),
            (
                "---\nrun: \"[[run:a|x]]\"\n---\n# T\nIdea: [[idea:b]]",
                "run:a",
            ),
            (
                "| | |\n|-|-|\n| Paper | [[paper:10.1/x\\|y]] |\n",
                "paper:10.1/x",
            ),
            ("论文：[[paper:10.1/x|y]]", "paper:10.1/x"),
            (
                "# T\n[[run:a|x]] gave 72.9\n- [[run:a|x]]\n- Not as in [[run:a|x]]",
                "-",
            ),
            ("Dec 28 to Jan 3\n\n## Runs\n\n- Run: [[run:a|x]]", "-"),
            ("# T\n# U\nRun: [[run:a|x]]", "-"),
            ("# T\n```\n# no heading\n```\nRun: [[run:a|x]]", "run:a"),
            (
                "Run: `[[run:a|x]]`\nNote: [[Other]]\nRun: [[run:a|x]], again",
                "-",
            ),
            ("", "-"),
        ] {
            assert_eq!(of(text), said, "{text}");
        }
    }

    #[test]
    fn a_new_note_is_about_its_thing_whatever_the_template() {
        let link = format!("[[{RUN}]]");
        for (text, note) in [
            ("", format!("- Run: {link}\n")),
            ("# T\n", format!("# T\n\n- Run: {link}\n")),
            ("# T", format!("# T\n\n- Run: {link}\n")),
            ("# T\n\nText", format!("# T\n\n- Run: {link}\n\nText")),
            ("# T\n\n- a\n", format!("# T\n\n- Run: {link}\n- a\n")),
            (
                "---\na: b\n---\nText",
                format!("---\na: b\n---\n\n- Run: {link}\n\nText"),
            ),
            // The template has it, behind another one.
            (
                "- Idea: [[idea:b|y]]\n- x\n- Run: [[run:a-1|z]]\n- c",
                "- Run: [[run:a-1|z]]\n- Idea: [[idea:b|y]]\n- x\n- c".into(),
            ),
            (
                "---\nidea: \"[[idea:b]]\"\n---\n# T\n- Run: [[run:a-1|z]]\n",
                format!(
                    "---\nrun: \"{link}\"\nidea: \"[[idea:b]]\"\n---\n# T\n- Run: [[run:a-1|z]]\n"
                ),
            ),
            ("Run: [[run:a-1|z]]", "Run: [[run:a-1|z]]".into()),
        ] {
            let made = made_about(text.to_string(), "Run", RUN);
            assert_eq!(made, note, "{text}");
            assert_eq!(of(&made), "run:a-1", "{text}");
        }
    }
}
