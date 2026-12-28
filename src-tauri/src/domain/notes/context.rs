//! The sentence around a link, and lines with the search words marked, as
//! plain text cut into marked and unmarked parts.

use std::ops::Range;

use serde::Serialize;
use specta::Type;

use super::links::Link;

/// A piece of text; `hit` when it is what was looked for.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct TextPart {
    pub text: String,
    pub hit: bool,
}

const LONGEST_SIDE: usize = 140; // characters shown before and after a link

/// The sentence `links[index]` is in. Links show their label only.
pub fn sentence(text: &str, links: &[Link], index: usize) -> Vec<TextPart> {
    let link = &links[index];
    let line = line_around(text, link.whole.start);
    let start = sentence_start(&text[line.start..link.whole.start], line.start);
    // A link can go on to the next line.
    let line_end = line_around(text, link.whole.end).end;
    let end = sentence_end(&text[link.whole.end..line_end], link.whole.end);

    let before = plain(text, links, start..link.whole.start);
    let after = plain(text, links, link.whole.end..end);
    let parts = [
        (last_chars(&before, LONGEST_SIDE), false),
        (shown(text, link).to_string(), true),
        (first_chars(&after, LONGEST_SIDE), false),
    ];
    let parts = parts.into_iter().filter(|(text, _)| !text.is_empty());
    parts.map(|(text, hit)| TextPart { text, hit }).collect()
}

/// What a reader sees of a link: its label, else the target's last part.
fn shown<'a>(text: &'a str, link: &Link) -> &'a str {
    let label = &text[link.label.clone()];
    match link.label == link.at {
        true => label.rsplit('/').next().unwrap_or(label),
        false => label,
    }
}

/// `text` as a reader sees it: links by their label.
pub fn readable(text: &str) -> String {
    let links = super::links::parse(text);
    plain(text, &links, 0..text.len())
}

fn plain(text: &str, links: &[Link], range: Range<usize>) -> String {
    let mut out = String::new();
    let mut at = range.start;
    for link in links {
        if link.whole.start >= at && link.whole.end <= range.end {
            out.push_str(&text[at..link.whole.start]);
            out.push_str(shown(text, link));
            at = link.whole.end;
        }
    }
    out + &text[at..range.end]
}

pub fn line_around(text: &str, at: usize) -> Range<usize> {
    let start = text[..at].rfind('\n').map_or(0, |i| i + 1);
    let end = text[at..].find('\n').map_or(text.len(), |i| at + i);
    start..end
}

/// Where a line's own text begins, after list, quote and heading signs.
pub fn after_marks(line: &str) -> usize {
    let mut rest = line;
    loop {
        let trimmed = rest.trim_start();
        let digits = trimmed.bytes().take_while(u8::is_ascii_digit).count();
        let mark = ["- [ ] ", "- [x] ", "- ", "* ", "+ ", "> ", "| "]
            .into_iter()
            .find_map(|mark| trimmed.strip_prefix(mark))
            .or_else(|| match trimmed.get(digits..digits + 2) {
                Some(". " | ") ") if digits > 0 => Some(&trimmed[digits + 2..]),
                _ => None,
            })
            .or_else(|| {
                let heading = trimmed.trim_start_matches('#');
                (heading.len() < trimmed.len() && heading.starts_with(' ')).then_some(heading)
            });
        match mark {
            Some(next) => rest = next,
            None => return line.len() - trimmed.len(),
        }
    }
}

fn sentence_start(before: &str, offset: usize) -> usize {
    let marks = after_marks(before);
    let mut start = marks;
    for (at, sign) in before.char_indices().filter(|(at, _)| *at >= marks) {
        if ends_sentence(before, at, sign) {
            start = at + sign.len_utf8();
        }
    }
    let rest = &before[start..];
    offset + start + (rest.len() - rest.trim_start().len())
}

fn sentence_end(after: &str, offset: usize) -> usize {
    let end = after
        .char_indices()
        .find(|(at, sign)| ends_sentence(after, *at, *sign))
        .map_or(after.trim_end().len(), |(at, sign)| at + sign.len_utf8());
    offset + end
}

/// "et al. (2020)" and "Fig. 3" go on; "it works. Then" does not.
fn ends_sentence(text: &str, at: usize, sign: char) -> bool {
    match sign {
        '。' | '！' | '？' => true,
        '.' | '!' | '?' => {
            let next = text[at + 1..].trim_start();
            let spaced = next.len() < text.len() - at - 1;
            let word = text[..at].rsplit([' ', '(']).next().unwrap_or_default();
            let short = [
                "al", "Fig", "Eq", "Sec", "Tab", "vs", "cf", "e.g", "i.e", "resp",
            ];
            spaced
                && !next.starts_with(|c: char| c.is_lowercase() || c.is_ascii_digit() || c == '(')
                && !short.contains(&word)
        }
        _ => false,
    }
}

pub fn first_chars(text: &str, count: usize) -> String {
    match text.char_indices().nth(count) {
        Some((cut, _)) => format!("{}…", text[..cut].trim_end()),
        None => text.to_string(),
    }
}

pub fn last_chars(text: &str, count: usize) -> String {
    match text.char_indices().rev().nth(count) {
        Some((cut, sign)) => format!("…{}", text[cut + sign.len_utf8()..].trim_start()),
        None => text.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::super::links::parse;
    use super::*;

    fn around(text: &str, index: usize) -> String {
        let parts = sentence(text, &parse(text), index);
        let mark = |p: &TextPart| match p.hit {
            true => format!("<{}>", p.text),
            false => p.text.clone(),
        };
        parts.iter().map(mark).collect()
    }

    #[test]
    fn shows_the_sentence_and_nothing_more() {
        let text = "Intro.\n- [ ] It fails. As He et al. (2016) say in [[Papers/ResNet]], see \
                    [[BERT|that one]] too. Next one.\n";
        assert_eq!(
            around(text, 0),
            "As He et al. (2016) say in <ResNet>, see that one too."
        );
        assert_eq!(
            around(text, 1),
            "As He et al. (2016) say in ResNet, see <that one> too."
        );
        assert_eq!(
            around("前一句。参见[[注意力]]的推导。后一句。", 0),
            "参见<注意力>的推导。"
        );
        assert_eq!(around("## 2. [[Plan]]", 0), "<Plan>");
    }

    #[test]
    fn long_lines_are_cut() {
        let text = format!("{}[[x]]{}", "a ".repeat(200), " b".repeat(200));
        let shown = around(&text, 0);
        assert!(shown.starts_with('…') && shown.ends_with('…'));
        assert!(shown.chars().count() < 300);
    }
}
