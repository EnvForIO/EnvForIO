//! A value in the middle of somebody's template. A run's title or a paper's
//! can hold anything: `[[`, `|`, `$`, `#`, a line break. In the new note it
//! reads as it was typed and is nothing but text, whatever stands around it.
//!
//! Only what would be read as something is escaped, so that most titles look
//! the same in the file. All of it is one line.

use std::sync::LazyLock;

use regex::Regex;

/// Line breaks and other signs that are none, as one space each.
pub fn one_line(text: &str) -> String {
    let text = text.replace(|c: char| c.is_control(), " ");
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

// ---------------------------------------------------------------------------
// Markdown

static ENTITY: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^&#?[A-Za-z0-9]+;").unwrap());
static NUMBERED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\d{1,9}[.)](?: |$)").unwrap());

/// In a sentence.
pub fn in_text(text: &str) -> String {
    escaped(&one_line(text), false)
}

/// `is_start`: only spaces and the marks of a list or quote are before it on
/// its line, so it could be a heading, a list or a line of its own kind.
pub fn escaped(text: &str, is_start: bool) -> String {
    let signs: Vec<(usize, char)> = text.char_indices().collect();
    let has_two_tildes = text.matches('~').count() > 1;
    let number_ends = match is_start && NUMBERED.is_match(text) {
        true => text.find(['.', ')']),
        false => None,
    };
    let mut out = String::with_capacity(text.len() + 8);
    for (i, (at, c)) in signs.iter().copied().enumerate() {
        let before = i.checked_sub(1).map(|i| signs[i].1);
        let next = signs.get(i + 1).map(|(_, c)| *c);
        let is_first = is_start && i == 0;
        let is_word = |c: Option<char>| c.is_some_and(char::is_alphanumeric);
        let is_sign = match c {
            '\\' | '`' | '*' | '[' | ']' | '$' | '|' => true,
            // snake_case is no emphasis.
            '_' => !(is_word(before) && is_word(next)),
            '~' => has_two_tildes,
            '%' => before == Some(c) || next == Some(c),
            '=' => {
                let is_line = is_first && text.chars().all(|c| c == '=');
                is_line || before == Some(c) || next == Some(c)
            }
            '<' => next.is_some_and(|n| n.is_alphabetic() || "/!?".contains(n)),
            '>' => is_first || before == Some('-'), // `-->` ends a comment
            '&' => ENTITY.is_match(&text[at..]),
            // A citation; not in an email address.
            '@' => {
                let is_key = next.is_some_and(|n| n.is_alphanumeric() || "_{".contains(n));
                is_key && !before.is_some_and(|b| b.is_ascii_alphanumeric())
            }
            // A heading at the start of a line, nothing at the end of one, a tag.
            '#' => before.is_none_or(char::is_whitespace),
            '-' | '+' if is_first => {
                next.is_none_or(char::is_whitespace) || (c == '-' && next == Some('-'))
            }
            '.' | ')' => number_ends == Some(at),
            _ => false,
        };
        if is_sign {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// Between backticks and in blocks of code, where nothing can be escaped.
pub fn in_code(text: &str) -> String {
    text.replace('`', "'")
}

/// The words of a `[[link|words]]`. A formula or code that begins in them
/// would take the end of the link along.
pub fn link_label(text: &str) -> String {
    let text = one_line(text)
        .replace('[', "(")
        .replace(']', ")")
        .replace(['|', '\\'], "/")
        .replace('`', "'")
        .replace('$', "")
        .replace("%%", "%");
    let signs: Vec<char> = text.chars().collect();
    let is_tag = |i: usize| {
        let mut next = signs[i..].iter().skip_while(|c| **c == '<');
        next.next()
            .is_some_and(|n| n.is_alphabetic() || "/!?".contains(*n))
    };
    let kept = signs.iter().enumerate();
    let kept = kept.filter(|(i, c)| **c != '<' || !is_tag(*i));
    kept.map(|(_, c)| c).collect()
}

/// An address, in the `( )` of a link.
pub fn in_address(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            ' ' => out += "%20",
            '(' => out += "%28",
            ')' => out += "%29",
            '<' => out += "%3C",
            '>' => out += "%3E",
            '\\' => out += "%5C",
            c => out.push(c),
        }
    }
    out
}

// ---------------------------------------------------------------------------
// The properties at the top, which are YAML

// Everything that is surely text, a day or a year without quotes.
static PLAIN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[\p{L}\p{N}](?:[\p{L}\p{N} _.,;()/+=?-]*[\p{L}\p{N}_.);)/+=?-])?$").unwrap()
});
static NUMBER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[\d_.eExXoO+-]+$").unwrap());
static DAY_OR_YEAR: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(?:\d{4}|\d{4}-\d\d-\d\d|0|[1-9]\d{0,8})$").unwrap());

/// Whether a program that reads the properties takes `text` for a text, or a
/// commit such as `12e4567` for a number.
fn is_plain(text: &str) -> bool {
    let words = ["true", "false", "yes", "no", "on", "off", "null", "y", "n"];
    let is_word = words.iter().any(|word| text.eq_ignore_ascii_case(word));
    let is_number = NUMBER.is_match(text) && !DAY_OR_YEAR.is_match(text);
    PLAIN.is_match(text) && !is_word && !is_number
}

/// A whole value.
pub fn yaml(text: &str) -> String {
    match text.is_empty() || is_plain(text) {
        true => text.to_string(),
        false => format!("\"{}\"", in_double_quotes(text)),
    }
}

/// One of several, in `[a, b]`.
pub fn yaml_item(text: &str) -> String {
    match is_plain(text) && !text.contains(',') {
        true => text.to_string(),
        false => format!("\"{}\"", in_double_quotes(text)),
    }
}

pub fn in_double_quotes(text: &str) -> String {
    text.replace('\\', "\\\\").replace('"', "\\\"")
}

pub fn in_single_quotes(text: &str) -> String {
    text.replace('\'', "''")
}

#[cfg(test)]
mod tests {
    use pulldown_cmark::{Event, Options, Parser, Tag};

    use super::*;
    use crate::domain::notes::links;

    #[test]
    fn only_what_would_be_read_as_something_is_escaped() {
        for (text, start, middle) in [
            ("Dice 72.4, up from 70.9", "", ""),
            ("train_v2.py at 5% (seed 3)", "", ""),
            ("p < 0.05 & n > 3, a@b.de", "", ""),
            ("[[a|b]] $x$", r"\[\[a\|b\]\] \$x\$", r"\[\[a\|b\]\] \$x\$"),
            ("# 1", r"\# 1", r"\# 1"),
            ("C # 1 #", r"C \# 1 \#", r"C \# 1 \#"),
            ("- a", r"\- a", "- a"),
            ("-5%", "", ""),
            ("2. try", r"2\. try", "2. try"),
            ("2.5 GB", "", ""),
            ("> a", r"\> a", "> a"),
            ("---", r"\---", "---"),
            ("==", r"\=\=", r"\=\="),
            (
                "*a* _b_ ~~c~~",
                r"\*a\* \_b\_ \~\~c\~\~",
                r"\*a\* \_b\_ \~\~c\~\~",
            ),
            ("<b> &amp; @li", r"\<b> \&amp; \@li", r"\<b> \&amp; \@li"),
        ] {
            let or_same = |said: &str| match said {
                "" => text.to_string(),
                said => said.to_string(),
            };
            assert_eq!(escaped(text, true), or_same(start));
            assert_eq!(escaped(text, false), or_same(middle));
        }
        assert_eq!(in_text("a\r\n b\u{0}"), "a b");
    }

    fn signs() -> Vec<char> {
        r#"ab1 [](){}|$#*_~=%<>!&;@`\-+.:^"'/长"#.chars().collect()
    }

    /// Made-up texts of the signs that mean something, the same each time.
    fn texts(count: usize) -> impl Iterator<Item = String> {
        let signs = signs();
        let mut seed = 42_u64;
        let mut next = move || {
            seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
            (seed >> 33) as usize
        };
        (0..count).map(move |_| {
            let length = 1 + next() % 14;
            (0..length).map(|_| signs[next() % signs.len()]).collect()
        })
    }

    /// What a reader sees, or None when there is anything but text.
    fn read(markdown: &str) -> Option<String> {
        let mut said = String::new();
        let options = Options::ENABLE_TABLES
            | Options::ENABLE_FOOTNOTES
            | Options::ENABLE_STRIKETHROUGH
            | Options::ENABLE_TASKLISTS
            | Options::ENABLE_MATH;
        for event in Parser::new_ext(markdown, options) {
            match event {
                Event::Text(text) => said += &text,
                Event::Start(Tag::Paragraph) | Event::End(_) => {}
                _ => return None,
            }
        }
        Some(said)
    }

    #[test]
    fn whatever_is_typed_reads_as_it_was_typed() {
        for text in texts(40_000) {
            let text = one_line(&text);
            let markdown = escaped(&text, true);
            assert_eq!(
                read(&markdown).as_deref(),
                Some(text.as_str()),
                "{markdown}"
            );
            let sentence = format!("It says {} there", escaped(&text, false));
            let said = format!("It says {text} there");
            assert_eq!(read(&sentence), Some(said), "{sentence}");
            let found = links::find(&sentence);
            assert!(
                found.links.is_empty() && found.unsure.is_empty(),
                "{sentence}"
            );
        }
    }

    #[test]
    fn whatever_a_title_is_its_link_is_one() {
        for text in texts(40_000) {
            let link = format!("`a` $b$ [[run:20261227-1|{}]] `c` $d$", link_label(&text));
            let found = links::find(&link);
            assert_eq!(found.links.len(), 1, "{link}");
            assert_eq!(found.links[0].target, "run:20261227-1");
        }
    }

    #[test]
    fn properties_keep_their_text() {
        for (text, written) in [
            ("Small lesions, seed 3", "Small lesions, seed 3"),
            ("2026-12-30", "2026-12-30"),
            ("BERT: Pre-training", r#""BERT: Pre-training""#),
            ("9f3c2ab", "9f3c2ab"),
            ("12e4567", r#""12e4567""#),
            ("0012345", r#""0012345""#),
            ("no", r#""no""#),
            (r#"a "b" \c"#, r#""a \"b\" \\c""#),
            ("[[run:a|b]]", r#""[[run:a|b]]""#),
            ("- a", r#""- a""#),
            ("a #b", r#""a #b""#),
            ("", ""),
        ] {
            assert_eq!(yaml(text), written);
        }
        assert_eq!(yaml_item("a, b"), r#""a, b""#);
    }
}
