//! Tags as Obsidian has them: `#method` in the text and `tags:` in the
//! properties. `#method/loss` is one below `#method`.
//!
//! - letters of any language, digits, `_`, `-`, `/`, emoji and other symbols
//!   that are not on every keyboard, such as `°`; not digits alone, so "#12"
//!   is the number of an issue
//! - at the start of a line or behind a space, also in marks: `**#method**`
//! - none in code, formulas, comments, links, addresses and `{{fields}}`
//! - in another case it is the same one
//!
//! The editor has the same rules (`note-editor/tags/syntax.ts`); both are
//! tested with `tag_cases.json`.

use std::ops::Range;
use std::sync::LazyLock;

use regex::Regex;

use super::equations;
use super::formulas;
use super::links::{touches, Areas, Found};
use super::places::folded;
use super::properties;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tag {
    pub name: String, // as it is written, without the `#`
    /// The same for all ways to write it.
    pub key: String,
}

const SIGN: &str =
    r"[\p{L}\p{M}\p{N}_\-\p{Extended_Pictographic}\x{200D}\x{FE0F}[\p{S}&&[^\x00-\x7F]]]";
static IN_TEXT: LazyLock<Regex> = LazyLock::new(|| {
    let marks = r"(?:\*{1,3}|_{1,3}|~~|==)?";
    Regex::new(&format!(
        r"(?m)(?:^[ \t>]*|\s){marks}#({SIGN}+(?:/{SIGN}+)*)"
    ))
    .unwrap()
});
static WHOLE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!(r"^{SIGN}+(?:/{SIGN}+)*$")).unwrap());
static FIELD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\{\{[^{}\n]*\}\}").unwrap());

impl Tag {
    /// None when a tag cannot be called this. A `#` before it is let go.
    pub fn new(name: &str) -> Option<Self> {
        let name = name.trim();
        let name = name.strip_prefix('#').unwrap_or(name).trim_end_matches('/');
        let has = |is: fn(char) -> bool| name.chars().any(is);
        let is_name = has(|c| !c.is_ascii_digit()) && has(|c| !"_-/".contains(c));
        (is_name && WHOLE.is_match(name)).then(|| Self {
            name: name.to_string(),
            key: folded(name),
        })
    }

    /// Whether it is the one with this key or one below it.
    pub fn is_in(&self, key: &str) -> bool {
        let rest = self.key.strip_prefix(key);
        rest.is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
    }
}

/// The tags of a note, each once. `links` are those of the text.
pub fn find(text: &str, links: &Found, properties: &[properties::Property]) -> Vec<Tag> {
    let mut tags: Vec<Tag> = Vec::new();
    let mut add = |tag: Option<Tag>| {
        if let Some(tag) = tag.filter(|tag| tags.iter().all(|t| t.key != tag.key)) {
            tags.push(tag);
        }
    };
    let own = properties.iter().filter(|p| folded(&p.name) == "tags");
    for property in own {
        for value in &property.values {
            match property.kind {
                Some(properties::PropertyKind::List) => add(Tag::new(value)),
                // "a, b" and "a b", as it was written once.
                _ => value.split([',', ' ']).for_each(|part| add(Tag::new(part))),
            }
        }
    }
    let start = properties::end(text);
    let body = &text[start..];
    if !body.contains('#') || !IN_TEXT.is_match(body) {
        return tags;
    }
    let areas = Areas::of(text);
    // One that is never closed goes on to the end, as in the editor.
    let formulas = match formulas::may_have(text) {
        true => equations::blocks(text, &areas.without_formulas),
        false => Vec::new(),
    };
    let fields: Vec<_> = FIELD.find_iter(text).map(|m| m.range()).collect();
    let links = links.links.iter().chain(&links.unsure);
    let links: Vec<Range<usize>> = links.map(|link| link.whole.clone()).collect();
    for found in IN_TEXT.captures_iter(body) {
        let name = found.get(1).expect("a tag has a name");
        let at = start + name.start() - 1..start + name.end();
        let is_free = areas.is_text(&at)
            && !formulas.iter().any(|(formula, _)| touches(formula, &at))
            && !areas.links.iter().chain(&fields).any(|a| touches(a, &at))
            && !links.iter().any(|link| touches(link, &at));
        if is_free {
            add(Tag::new(name.as_str()));
        }
    }
    tags
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::notes::links;

    fn of(text: &str) -> Vec<String> {
        let tags = find(text, &links::find(text), &properties::read(text));
        tags.into_iter().map(|tag| tag.name).collect()
    }

    #[test]
    fn a_tag_is_what_obsidian_takes_for_one() {
        let cases: Vec<(String, Vec<String>)> =
            serde_json::from_str(include_str!("tag_cases.json")).expect("the cases");
        for (text, tags) in cases {
            assert_eq!(of(&text), tags, "{text}");
        }
    }

    #[test]
    fn those_of_the_properties_come_first_and_each_once() {
        let text = "---\ntags: [Method, \"#loss/dice\", two words, 2026]\n---\n#method #new";
        assert_eq!(of(text), ["Method", "loss/dice", "new"]);
        assert_eq!(of("---\ntags: a, b c\n---\n"), ["a", "b", "c"]);
        assert_eq!(of("---\nTags:\n- a\n---\n"), ["a"]);
        // Between two rules is a text like any other.
        assert_eq!(of("a\n\n---\n#b\n---\n#c"), ["b", "c"]);
        assert_eq!(of("---\nA day, #b\n\n---\n"), ["b"]);
    }

    #[test]
    fn one_below_belongs_to_it() {
        let tag = Tag::new("Method/Loss").unwrap();
        assert!(tag.is_in("method") && tag.is_in("method/loss"));
        assert!(!tag.is_in("meth") && !tag.is_in("method/lo"));
    }
}
