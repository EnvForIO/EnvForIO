//! Whether what stands in `\( \)` or `\[ \]` is a formula, or words in
//! brackets. Markdown writes a bracket that means nothing as `\[`, and a page
//! from the web is full of them: "\[n = 20\] people", "\[--name=VALUE\]". In
//! doubt it is a text: a formula left as text costs a look, a text taken for
//! a formula loses its brackets.
//!
//! The same rules as `note-editor/markdown/is-formula.ts`; both are tested
//! with `formula_cases.json`.

use std::collections::HashSet;
use std::sync::LazyLock;

use regex::Regex;

use crate::domain::find::words::is_unspaced;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reading {
    Formula,
    /// Only with a command that nobody knows but the note itself.
    Maybe,
    Text,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Place {
    /// `\( \)`
    Round,
    /// `\[ \]` with other words on its line.
    Within,
    /// Alone on its line.
    Alone,
    /// Over several lines.
    Lines,
}

/// The commands that KaTeX has, and `label`.
static KNOWN: LazyLock<HashSet<String>> =
    LazyLock::new(|| serde_json::from_str(include_str!("../katex_commands.json")).unwrap());
static ADDRESS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"://|www\.|\S@\S+\.\S").unwrap());
static TWO_WORDS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[\s:,;.(—–-]*\p{L}{2,}\s+\p{L}{2,}").unwrap());
static HAN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]").unwrap()
});
static WORDS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\p{L}\p{N}]+").unwrap());
static LETTER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\p{L}").unwrap());
static TWO_LETTERS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\p{L}{2}").unwrap());
static THREE_LETTERS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\p{L}{3}").unwrap());
static TIMES: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\p{N}+\p{L}{1,2}$").unwrap());

/// The commands in it, "frac" of `\frac`; not the "a" of `\\a`.
pub fn commands(tex: &str) -> Vec<&str> {
    let mut found = Vec::new();
    let mut rest = tex;
    while let Some(at) = rest.find('\\') {
        let behind = &rest[at + 1..];
        let end = behind.find(|c: char| !c.is_ascii_alphabetic());
        let name = &behind[..end.unwrap_or(behind.len())];
        if name.is_empty() {
            rest = &behind[behind.chars().next().map_or(0, char::len_utf8)..];
        } else {
            found.push(name);
            rest = &behind[name.len()..];
        }
    }
    found
}

fn is_letter(c: Option<&char>) -> bool {
    c.is_some_and(|c| WORDS.is_match(c.encode_utf8(&mut [0; 4])))
}

/// Without scripts such as `_i` and `^{max}`, and without `\,`.
fn bare(tex: &str) -> String {
    let signs: Vec<char> = tex.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while let Some(c) = signs.get(i) {
        match c {
            '\\' => {
                out.push(' ');
                i += 1;
            }
            '_' | '^' if signs.get(i + 1) == Some(&'{') => {
                match signs[i..].iter().position(|c| *c == '}') {
                    Some(end) => i += end,
                    None => return out,
                }
            }
            '_' | '^' if is_letter(signs.get(i + 1)) && !is_letter(signs.get(i + 2)) => i += 1,
            c => out.push(*c),
        }
        i += 1;
    }
    out
}

pub fn reading(tex: &str, place: Place) -> Reading {
    if tex.trim().is_empty() {
        return Reading::Text;
    }
    let names = commands(tex);
    if names.iter().any(|name| KNOWN.contains(*name)) {
        return Reading::Formula;
    }
    if !names.is_empty() {
        return match place {
            Place::Lines => Reading::Formula,
            _ => Reading::Maybe,
        };
    }
    if place == Place::Within || ADDRESS.is_match(tex) || HAN.is_match(tex) {
        return Reading::Text;
    }
    let told = |is_text| match is_text {
        true => Reading::Text,
        false => Reading::Formula,
    };
    let text = bare(tex);
    let words: Vec<&str> = WORDS.find_iter(&text).map(|word| word.as_str()).collect();
    let is_long = |word: &&str| {
        THREE_LETTERS.is_match(word)
            || LETTER.is_match(word) && word.chars().count() > 2 && !TIMES.is_match(word)
    };
    let has_long = words.iter().any(is_long);
    let has_sign = tex.contains(['=', '<', '>', '+', '*', '/', '^', '_', '|', '&']);
    if place == Place::Lines {
        return told(TWO_WORDS.is_match(&text) || has_long && !has_sign);
    }
    if has_long || !LETTER.is_match(&text) {
        return Reading::Text;
    }
    let long = words
        .iter()
        .filter(|word| TWO_LETTERS.is_match(word))
        .count();
    if long > 1 && !has_sign {
        return Reading::Text; // "is it"
    }
    let is_one = words.len() < 2 && !has_sign;
    told(is_one && (place == Place::Alone || long > 0)) // "[x]", "(ii)"
}

const LONGEST: usize = 2000; // bytes, so that a stray `\(` costs little

/// `\(a\)`, or `\[ \]` with other words on its line, at `at`: how long it is,
/// and what it is.
pub fn brackets(text: &str, at: usize) -> Option<(usize, Reading)> {
    let (close, place) = match text[at..].get(..2)? {
        "\\(" => ("\\)", Place::Round),
        "\\[" => ("\\]", Place::Within),
        _ => return None,
    };
    // Words that run on into `\(`: a path or a pattern. Chinese has no spaces.
    let before = text[..at].chars().next_back();
    let is_joined = |c: char| c == '\\' || is_letter(Some(&c)) && !is_unspaced(c);
    if place == Place::Round && before.is_some_and(is_joined) {
        return None;
    }
    let rest = &text[at + 2..];
    let rest = &rest[..rest.find('\n').unwrap_or(rest.len())];
    let mut i = 0;
    while let Some(next) = rest[i..].find('\\') {
        i += next;
        if i > LONGEST {
            return None;
        }
        if rest[i..].starts_with(close) {
            return Some((i + 4, reading(&rest[..i], place)));
        }
        i += 1 + rest[i + 1..].chars().next().map_or(0, char::len_utf8);
    }
    None
}
