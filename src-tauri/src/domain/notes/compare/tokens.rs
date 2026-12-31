//! A line as words, spaces and marks. What only means something as a whole
//! (a link, `**bold**`, a formula) is one token, so that a line with the old
//! and the new words in it is still good Markdown.

use std::collections::HashMap;
use std::sync::LazyLock;

use regex::Regex;

use super::runs::{runs, Run};
use super::{How, Piece};

/// Chinese and Japanese have no spaces: each character counts as a word.
const HAN: &str = r"[\p{Han}\p{Hiragana}\p{Katakana}]";
const LETTER: &str = r"[\p{L}\p{N}\p{M}--\p{Han}--\p{Hiragana}--\p{Katakana}]";

static TOKEN: LazyLock<Regex> = LazyLock::new(|| {
    let wholes = [
        r"!?\[\[[^\]\n]+\]\]",
        r"!?\[[^\]\n]*\]\([^)\n]*\)",
        r"\[[^\[\]\n]*@[^\[\]\n]+\]", // a citation
        r"\[\^[^\s\^\[\]]+\]:?",      // a footnote, or its text
        r"\^\[[^\[\]\n]+\]",
        r"https?://[^\s)>\]]+",
        r"\*\*[^*\n]+\*\*",
        r"\*[^*\s][^*\n]*\*",
        r"==[^=\n]+==",
        r"~~[^~\n]+~~",
        r"`[^`\n]+`",
        r"\$[^$\s][^$\n]*\$",
        r"@[\p{L}][\p{L}\p{N}_:-]*",
        r"\\.",
    ];
    let pattern = format!(
        r"{}|{HAN}|{LETTER}+(?:[.,’'\-]{LETTER}+)*|\s+|(?s:.)",
        wholes.join("|")
    );
    Regex::new(&pattern).expect("a pattern")
});
static WORD: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(r"{HAN}|{LETTER}+(?:[.,’'\-]{LETTER}+)*")).expect("a pattern")
});
/// What a reader does not see of a link: its target, when it has a label. The
/// label of a footnote is no word either.
static UNSEEN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\[\[[^\]|\n]*\||\]\([^)\n]*\)|https?://[^\s)>\]]+|\[\^[^\s\^\[\]]+\]:?")
        .expect("a pattern")
});
static FORMULA: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\$[^$\s][^$\n]*\$").expect("a pattern"));
/// What makes a line a heading, a point of a list or a quote.
static PREFIX: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^\s*(?:>\s?)*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)?")
        .expect("a pattern")
});

pub fn prefix(line: &str) -> &str {
    PREFIX.find(line).map_or("", |found| found.as_str())
}

fn tokens(text: &str) -> Vec<&str> {
    TOKEN.find_iter(text).map(|found| found.as_str()).collect()
}

/// How many words a reader sees in `text`; a formula is one.
pub fn words(text: &str) -> u32 {
    let text = &text[prefix(text).len()..];
    let formulas = FORMULA.replace_all(text, " x ");
    let seen = UNSEEN.replace_all(&formulas, " ");
    u32::try_from(WORD.find_iter(&seen).count()).unwrap_or(u32::MAX)
}

/// Whether two lines are one line, edited: they share a good part of the
/// shorter one's words.
pub fn is_edited(old: &str, new: &str) -> bool {
    let has_letter = |token: &&str| token.chars().any(char::is_alphanumeric);
    let count = |text| -> Vec<&str> { tokens(text).into_iter().filter(has_letter).collect() };
    let (old, new) = (count(old), count(new));
    let shorter = old.len().min(new.len());
    let mut left: HashMap<&str, usize> = HashMap::new();
    for token in &old {
        *left.entry(token).or_default() += 1;
    }
    let mut shared = 0;
    for token in &new {
        if let Some(n) = left.get_mut(token).filter(|n| **n > 0) {
            *n -= 1;
            shared += 1;
        }
    }
    shared * 20 > shorter * 7
}

/// One line with the words of both. Two changes with only a space between
/// them are one, which is easier to read.
pub fn pieces(old: &str, new: &str) -> Vec<Piece> {
    let (a, b) = (tokens(old), tokens(new));
    let all = runs(&a, &b);
    let mut joined: Vec<Run> = Vec::new();
    for (i, run) in all.iter().enumerate() {
        let is_space = run.is_same && a[run.old.clone()].iter().all(|t| t.trim().is_empty());
        let between = is_space && i > 0 && i + 1 < all.len();
        match joined.last_mut().filter(|last| !last.is_same) {
            Some(last)
                if !run.is_same || (between && !last.old.is_empty() && !last.new.is_empty()) =>
            {
                last.old.end = run.old.end;
                last.new.end = run.new.end;
            }
            _ => joined.push(run.clone()),
        }
    }
    let mut pieces = Vec::new();
    let mut push = |how, tokens: &[&str]| {
        if !tokens.is_empty() {
            pieces.push(Piece {
                how,
                text: tokens.concat(),
            });
        }
    };
    for run in joined {
        match run.is_same {
            true => push(How::Same, &b[run.new]),
            false => {
                push(How::Removed, &a[run.old]);
                push(How::Added, &b[run.new]);
            }
        }
    }
    pieces
}
