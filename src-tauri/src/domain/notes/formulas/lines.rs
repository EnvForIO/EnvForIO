//! Which lines begin and end a formula that has lines of its own:
//!
//! - `$$ … $$`, with a label behind it if it has one: `{#eq:limit}`
//! - LaTeX as in a paper: `\begin{align} … \end{align}` and its kin, also
//!   behind words on the same line, and `\[ … \]`
//! - the definitions of commands, `\newcommand{\R}{\mathbb{R}}`
//!
//! Text that only names one is left alone: "\begin{align} is for more rows".
//! The same rules as `note-editor/markdown/math-lines.ts`.

use std::sync::LazyLock;

use regex::Regex;

use super::macros::definitions_end;
use super::telling::{brackets, reading, Place, Reading};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Kind {
    Dollars,
    Brackets,
    Environment(String), // "align*"
    Definitions,
}

/// What begins in a line.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Opener {
    pub kind: Kind,
    /// What stands before the formula on its line, in bytes.
    pub before: usize,
    /// Of `$$` or `\begin{align}`.
    pub size: usize,
    /// Of brackets and environments: ends on the same line.
    pub is_all: bool,
}

static BEGIN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"^\\begin\{((?:equation|align|gather|alignat|flalign|multline|eqnarray)\*?|subequations)\}",
    )
    .unwrap()
});
/// The end of a `$$` block: its last dollars, and the label if it has one.
pub static DOLLARS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\$\$(?:[ \t]*\{#(eq:[^\s{}]+)[^{}]*\})?$").unwrap());
static TWO_WORDS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[\s:,;.(—–-]*\p{L}{2,}\s+\p{L}{2,}").unwrap());
static HAN_WORDS: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[\s:,;.(—–-]*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{2}").unwrap()
});
static NAMES: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\\(?:begin|end)\{[^{}]*\}").unwrap());
static COLUMNS: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\s*\{\d+\}").unwrap());
static WORD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\p{L}{3,}").unwrap());
static LETTER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\p{L}\p{N}]").unwrap());
/// What begins a line of another kind: no words stand before a formula.
static OTHER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"^(?:#{1,6}(?:\s|$)|>|[-*+](?:\s|$)|\d{1,9}[.)](?:\s|$)|```|~~~|<|\||\[\^[^\]\s]+\]:)",
    )
    .unwrap()
});
static BEGINS_OTHER: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(?:#{1,6}(?:\s|$)|```|~~~)").unwrap());

/// A definition that is longer than this never ends.
pub const MOST_LINES: usize = 50;

/// Where `sign`, such as `\]`, is in TeX: not in a comment, and not the end of
/// `\\]`.
pub fn sign_at(tex: &str, sign: &str) -> Option<usize> {
    let mut at = 0;
    while let Some(next) = tex[at..].find(['%', '\\']) {
        at += next;
        if tex[at..].starts_with('%') {
            at += tex[at..].find('\n')?;
        } else if tex[at..].starts_with(sign) {
            return Some(at);
        } else {
            at += 1 + tex[at + 1..].chars().next().map_or(0, char::len_utf8);
        }
    }
    None
}

/// Nothing, or only a comment.
pub fn is_blank(tex: &str) -> bool {
    let tex = tex.trim_start();
    tex.is_empty() || tex.starts_with('%')
}

fn without_comment(line: &str) -> &str {
    let mut before = ' ';
    for (at, c) in line.char_indices() {
        if c == '%' && before != '\\' {
            return &line[..at];
        }
        before = c;
    }
    line
}

/// Whether a line behind `\begin{align}` is a sentence and no formula.
pub fn is_prose(tex: &str) -> bool {
    let text = NAMES.replace_all(without_comment(tex), "");
    let text = COLUMNS.replace(&text, "");
    if TWO_WORDS.is_match(&text) || HAN_WORDS.is_match(&text) {
        return true;
    }
    WORD.is_match(&text) && !text.contains(['\\', '&', '=', '^', '_', '$', '+', '<', '>'])
}

/// Where the first `\begin{align}` behind words is; not one in code, in
/// another formula, a link or a table.
fn begin_behind(line: &str) -> Option<usize> {
    if !line.contains("\\begin{") || OTHER.is_match(line) {
        return None;
    }
    let mut at = 0;
    while let Some(next) = line[at..].find(['|', '\\', '`', '$', '[']) {
        at += next;
        let rest = &line[at..];
        at += match rest.as_bytes()[0] {
            b'|' => return None,
            b'\\' if at > 0 && BEGIN.is_match(rest) => return Some(at),
            b'\\' => match brackets(line, at) {
                Some((length, _)) => length,
                None => 1 + rest[1..].chars().next().map_or(0, char::len_utf8),
            },
            b'`' => {
                let ticks = rest.len() - rest.trim_start_matches('`').len();
                ticks + code_end(&rest[ticks..], ticks).unwrap_or(0)
            }
            b'$' => {
                let size = if rest.starts_with("$$") { 2 } else { 1 };
                let close = rest[size..].find(&rest[..size]);
                close.map_or(size, |n| size + n + size)
            }
            _ if rest.starts_with("[[") => rest.find("]]").map_or(1, |n| n + 2),
            _ => 1,
        };
    }
    None
}

/// Behind as many backticks as there were before the code.
fn code_end(text: &str, ticks: usize) -> Option<usize> {
    let mut at = 0;
    while let Some(next) = text[at..].find('`') {
        at += next;
        let rest = &text[at..];
        let count = rest.len() - rest.trim_start_matches('`').len();
        at += count;
        if count == ticks {
            return Some(at);
        }
    }
    None
}

fn environment(line: &str, before: usize) -> Option<Opener> {
    let text = &line[before..];
    let begin = BEGIN.captures(text)?;
    let name = begin[1].to_string();
    let size = begin[0].len();
    let inner = &text[size..];
    let close = format!("\\end{{{name}}}");
    let end = sign_at(inner, &close);
    // Two of them before the end: the first one is only named.
    if inner[..end.unwrap_or(0)].contains(&begin[0]) {
        return None;
    }
    let is_named = is_prose(&inner[..end.unwrap_or(inner.len())]);
    let goes_on = end.is_none_or(|end| !is_blank(&inner[end + close.len()..]));
    (!(is_named && (before > 0 || goes_on))).then_some(Opener {
        kind: Kind::Environment(name),
        before,
        size,
        is_all: end.is_some(),
    })
}

/// What begins in `line`, a line from its first sign on. An environment that
/// does not end on its line, and `\[`, need a look at the lines below.
pub fn opener(line: &str) -> Option<Opener> {
    let text = line.trim_end();
    let one = |kind, size, is_all| {
        Some(Opener {
            kind,
            before: 0,
            size,
            is_all,
        })
    };
    if let Some(rest) = text.strip_prefix("$$") {
        // `$$` alone, `$$ a`, or `$$ a $$`; not `$$a$$ and more text`.
        let is_one = rest.find("$$").is_none_or(|close| {
            close > 0 && DOLLARS.find(text).is_some_and(|m| m.start() == close + 2)
        });
        if is_one {
            return one(Kind::Dollars, 2, false);
        }
    }
    if let Some(own) = environment(text, 0) {
        return Some(own);
    }
    if let Some(inner) = text.strip_prefix("\\[") {
        let Some(end) = sign_at(inner, "\\]") else {
            return one(Kind::Brackets, 2, false);
        };
        let is_alone = !LETTER.is_match(&inner[end + 2..]);
        if is_alone && reading(&inner[..end], Place::Alone) == Reading::Formula {
            return one(Kind::Brackets, 2, true);
        }
    }
    if definitions_end(text) != Some(0) {
        return one(Kind::Definitions, 0, false);
    }
    environment(text, begin_behind(text)?)
}

/// Whether this line, from its first sign on, begins another one like it.
pub fn begins_again(kind: &Kind, line: &str) -> bool {
    match kind {
        Kind::Environment(name) => line
            .strip_prefix("\\begin{")
            .and_then(|rest| rest.strip_prefix(name.as_str()))
            .is_some_and(|rest| rest.starts_with('}')),
        _ => false,
    }
}

/// A heading, or a block of code: no formula goes on behind these.
pub fn begins_other(line: &str) -> bool {
    BEGINS_OTHER.is_match(line)
}
