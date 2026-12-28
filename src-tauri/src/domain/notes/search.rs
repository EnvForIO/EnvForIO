//! Finding words in notes: every word must be there, in the name or the
//! text, in any order and any case.
//!
//! The texts are searched as a reader sees them (`context::readable`), so
//! what a link hides, like `[[idea:2026|Title]]`, is neither found nor shown.
//!
//! NOTE: searches the texts themselves, not an index of words. That also
//! finds parts of words and Chinese, which has no spaces, and takes
//! milliseconds for thousands of notes.

use regex::Regex;

use super::context::{after_marks, first_chars, last_chars, line_around, TextPart};

const SHOWN_BEFORE: usize = 40; // characters of a long line before the first hit
const SHOWN: usize = 160;
const MOST_HITS: usize = 200; // looked at in one note, to pick the line to show

pub struct Query {
    words: Vec<Regex>,
    any: Regex,
}

impl Query {
    /// None when there is nothing to look for.
    pub fn new(search: &str) -> Option<Self> {
        let words: Vec<String> = search.split_whitespace().map(regex::escape).collect();
        if words.is_empty() {
            return None;
        }
        // Too long a search does not compile.
        let regex = |pattern: &str| Regex::new(&format!("(?i){pattern}")).ok();
        Some(Self {
            any: regex(&words.join("|"))?,
            words: words.iter().map(|w| regex(w)).collect::<Option<_>>()?,
        })
    }

    pub fn matches(&self, name: &str, text: &str) -> bool {
        self.words
            .iter()
            .all(|word| word.is_match(name) || word.is_match(text))
    }

    pub fn in_name(&self, name: &str) -> bool {
        self.words.iter().all(|word| word.is_match(name))
    }

    /// The line with most of the words, the first of equals. Empty when
    /// only the name has them.
    pub fn line(&self, text: &str) -> Vec<TextPart> {
        let mut best = (0, 0..0);
        let mut seen_to = 0;
        for hit in self.any.find_iter(text).take(MOST_HITS) {
            if hit.start() < seen_to {
                continue; // a line looked at already
            }
            let line = line_around(text, hit.start());
            seen_to = line.end;
            let shown = &text[line.clone()];
            let count = self.words.iter().filter(|w| w.is_match(shown)).count();
            if count > best.0 {
                best = (count, line);
            }
        }
        if best.0 == 0 {
            return Vec::new();
        }
        let line = &text[best.1];
        self.marked(&line[after_marks(line)..])
    }

    /// `line` cut into parts, shortened to the first hit and what follows.
    pub fn marked(&self, line: &str) -> Vec<TextPart> {
        let line = line.trim_end();
        let first = self.any.find(line).map_or(0, |hit| hit.start());
        let line = last_chars(&line[..first], SHOWN_BEFORE) + &line[first..];
        let line = first_chars(&line, SHOWN);

        let mut parts = Vec::new();
        let mut at = 0;
        let mut push = |text: &str, hit| {
            if !text.is_empty() {
                parts.push(TextPart {
                    text: text.into(),
                    hit,
                });
            }
        };
        for hit in self.any.find_iter(&line) {
            push(&line[at..hit.start()], false);
            push(hit.as_str(), true);
            at = hit.end();
        }
        push(&line[at..], false);
        parts
    }
}

#[cfg(test)]
mod tests {
    use super::super::context::readable;
    use super::super::links::parse;
    use super::*;

    fn line(search: &str, text: &str) -> String {
        let text = readable(text, &parse(text));
        let parts = Query::new(search).unwrap().line(&text);
        let mark = |p: &TextPart| match p.hit {
            true => format!("<{}>", p.text),
            false => p.text.clone(),
        };
        parts.iter().map(mark).collect()
    }

    #[test]
    fn every_word_must_be_there_in_any_order() {
        let query = Query::new("Head attention").unwrap();
        assert!(query.matches("Attention", "eight heads"));
        assert!(!query.matches("Attention", "no such thing"));
        assert!(Query::new("ÉTÉ").unwrap().matches("", "un été"));
        assert!(Query::new("  ").is_none());
        assert!(Query::new("a.b").unwrap().matches("", "a.b"));
        assert!(!Query::new("a.b").unwrap().matches("", "axb"));
    }

    #[test]
    fn shows_the_line_with_most_words() {
        let text = "# Loss\nloss one\n- the focal loss\nfocal";
        assert_eq!(line("focal loss", text), "the <focal> <loss>");
        assert_eq!(line("注意力", "前文\n多头注意力机制"), "多头<注意力>机制");
        assert_eq!(line("absent", text), "");
        assert_eq!(
            line("weight", "the [[Entropy|entropy weight]]"),
            "the entropy <weight>"
        );
    }

    #[test]
    fn a_link_is_only_what_a_reader_sees() {
        let text = "after\n- see [[idea:20261227093015|Sparse heads]] and [plot](assets/loss.png)";
        assert_eq!(line("sparse", text), "see <Sparse> heads and plot");
        assert_eq!(line("see heads", text), "<see> Sparse <heads> and plot");
        for hidden in ["idea", "2026", "assets"] {
            assert_eq!(line(hidden, text), "", "{hidden}");
        }
        assert_eq!(line("注意机制", "见[[Attention|注意]]机制"), "见<注意机制>");
    }

    #[test]
    fn a_long_line_is_cut_around_the_hit() {
        let text = format!("{}needle{}", "x ".repeat(100), " y".repeat(300));
        let shown = line("needle", &text);
        assert!(shown.starts_with("…x"));
        assert!(shown.contains("<needle>") && shown.ends_with('…'));
    }
}
