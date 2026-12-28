//! The text of a PDF as Zotero has it, cut into sentences with their pages.
//!
//! A PDF knows lines, not sentences: they are joined here, words cut at the
//! end of a line are put together again, and what stands at the edge of
//! every page (names, page numbers) is left out. A page always ends a
//! sentence, as a note or a figure may stand between its two halves: joining
//! them could make a sentence that nobody wrote.

use std::collections::{HashMap, HashSet};

use super::sentences::sentences;
use super::words::{is_unspaced, spaced, words};

const LONGEST: usize = 700; // bytes; a table or a formula, not a sentence
const EDGE: usize = 2; // lines at the top and at the bottom of a page
const FIRST_LINES: usize = 12; // pieces that may hold the title
const OFTEN: usize = 3; // pages with the same line at the edge

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Piece {
    pub page: Option<u32>,  // counted from 1; None where the breaks do not fit
    pub is_reference: bool, // in the list of what the paper cites
    pub text: String,
}

/// `pages`: how many Zotero says it has read.
pub fn pieces(content: &str, pages: Option<u32>) -> Vec<Piece> {
    let is_none = |c: char| c.is_control() && !matches!(c, '\n' | '\u{c}' | '\t');
    let content = content.replace(is_none, "");
    let content = content.trim_end_matches(['\u{c}', '\n', ' ']);
    let parts: Vec<Vec<&str>> = content
        .split('\u{c}')
        .map(|page| page.lines().map(str::trim).collect())
        .collect();
    let has_pages = pages.is_some_and(|n| usize::try_from(n) == Ok(parts.len()));
    let edges = edges(&parts);
    let known = Known::of(content);

    let mut pieces = Vec::new();
    let mut is_reference = false;
    let mut lines_seen = 0;
    let lines: usize = parts.iter().map(Vec::len).sum();
    for (i, page) in parts.iter().enumerate() {
        let number = u32::try_from(i + 1).ok().filter(|_| has_pages);
        let usual = usual_length(page);
        let mut paragraph = String::new();
        let mut close = |paragraph: &mut String, is_reference: bool| {
            for text in cut(paragraph) {
                pieces.push(Piece {
                    page: number,
                    is_reference,
                    text,
                });
            }
            paragraph.clear();
        };
        for (at, line) in page.iter().enumerate() {
            lines_seen += 1;
            let is_edge = page.len() > 2 * EDGE && (at < EDGE || at + EDGE >= page.len());
            if line.is_empty() || (is_edge && edges.contains(&edge(line))) {
                if line.is_empty() {
                    close(&mut paragraph, is_reference);
                }
                continue;
            }
            // Not the "References" in a table of contents.
            let heads = heading(line).filter(|h| !*h || lines_seen * 10 > lines * 3);
            if let Some(begins) = heads {
                close(&mut paragraph, is_reference);
                is_reference = begins;
            }
            join(&mut paragraph, line, &known);
            // A short line before a new beginning ends a paragraph.
            let next = page.get(at + 1).copied().unwrap_or_default();
            let is_last = line.chars().count() * 10 < usual * 6
                && !line.ends_with(['-', ',', '\u{ad}'])
                && next.starts_with(|c: char| !c.is_lowercase());
            if is_last || heads.is_some() {
                close(&mut paragraph, is_reference);
            }
        }
        close(&mut paragraph, is_reference);
    }
    pieces
}

/// Without the paper's own title, which its first lines hold: that is found
/// by name, and no sentence.
pub fn drop_title(pieces: &mut Vec<Piece>, title: &str) {
    let title = spaced(title);
    let mut at = 0;
    pieces.retain(|piece| {
        at += 1;
        title.is_empty() || at > FIRST_LINES || !spaced(&piece.text).starts_with(&title)
    });
}

/// A line without its numbers: a page number is another one on each page.
fn edge(line: &str) -> String {
    line.chars().filter(|c| c.is_alphabetic()).collect()
}

fn edges(pages: &[Vec<&str>]) -> HashSet<String> {
    let mut count: HashMap<String, usize> = HashMap::new();
    for page in pages {
        let lines = page.iter().filter(|line| !line.is_empty());
        let ends: HashSet<String> = lines
            .clone()
            .take(EDGE)
            .chain(lines.rev().take(EDGE))
            .map(|line| edge(line))
            .collect();
        for line in ends {
            *count.entry(line).or_default() += 1;
        }
    }
    count.retain(|_, n| *n >= OFTEN);
    count.into_keys().collect()
}

/// The length that most of the text stands in: of the lines, the longer half.
fn usual_length(page: &[&str]) -> usize {
    let mut lengths: Vec<usize> = page.iter().map(|l| l.chars().count()).collect();
    lengths.retain(|n| *n > 0);
    lengths.sort_unstable();
    lengths.get(lengths.len() * 3 / 4).copied().unwrap_or(0)
}

/// Whether a list of references begins with this line, or ends.
fn heading(line: &str) -> Option<bool> {
    if line.chars().count() > 60 {
        return None;
    }
    let number = |c: char| c.is_ascii_digit() || matches!(c, '.' | ' ' | ':');
    let name = line.trim_matches(number).to_lowercase();
    match name.as_str() {
        "references"
        | "bibliography"
        | "literature cited"
        | "references and notes"
        | "参考文献" => Some(true),
        _ => ["appendix", "appendices", "supplement"]
            .iter()
            .any(|a| name.starts_with(a))
            .then_some(false),
    }
}

/// The words of the text itself: they tell whether "semi-" and "supervised"
/// at a line's end are one word or two.
struct Known {
    joined: HashSet<String>, // "semi-supervised"
}

impl Known {
    fn of(content: &str) -> Self {
        let letter = |c: Option<char>| c.is_some_and(char::is_alphabetic);
        let mut joined = HashSet::new();
        for word in content.split_whitespace().filter(|w| w.contains('-')) {
            let word = word.trim_matches(|c: char| !c.is_alphanumeric());
            if word.contains('-') && letter(word.chars().next()) {
                joined.insert(word.to_lowercase());
            }
        }
        Self { joined }
    }

    fn has_hyphen(&self, before: &str, after: &str) -> bool {
        let not_in_word = |c: char| c.is_whitespace() || matches!(c, '(' | '[' | '/');
        let start = before.rsplit(not_in_word).next().unwrap_or_default();
        let end = after.split(|c: char| !c.is_alphanumeric()).next();
        let word = format!("{start}-{}", end.unwrap_or_default()).to_lowercase();
        self.joined.contains(&word)
    }
}

fn join(paragraph: &mut String, line: &str, known: &Known) {
    let is_hyphen = |c: char| matches!(c, '-' | '\u{2010}' | '\u{ad}' | '¬');
    let cut = paragraph.strip_suffix(is_hyphen).map(str::to_string);
    let after_letter = |text: &String| text.ends_with(char::is_alphanumeric);
    match cut.filter(after_letter) {
        Some(before) if line.starts_with(char::is_lowercase) => {
            let is_soft = !paragraph.ends_with('-') && !paragraph.ends_with('\u{2010}');
            if is_soft || !known.has_hyphen(&before, line) {
                *paragraph = before;
            }
        }
        Some(_) => {} // "U-" and "Net"
        None => {
            let is_cjk = paragraph.ends_with(is_unspaced) && line.starts_with(is_unspaced);
            if !paragraph.is_empty() && !is_cjk {
                paragraph.push(' ');
            }
        }
    }
    paragraph.push_str(line);
}

/// Sentences, and pieces of what is too long for one.
fn cut(paragraph: &str) -> Vec<String> {
    let mut out = Vec::new();
    for range in sentences(paragraph) {
        let mut rest = &paragraph[range];
        while rest.len() > LONGEST {
            let end = rest
                .char_indices()
                .take_while(|(i, _)| *i <= LONGEST)
                .filter(|(_, c)| matches!(c, ' ' | '。' | '，' | '；'))
                .last()
                .or_else(|| {
                    rest.char_indices()
                        .take_while(|(i, _)| *i <= LONGEST)
                        .last()
                })
                .map_or(rest.len(), |(i, c)| i + c.len_utf8());
            out.push(rest[..end].trim().to_string());
            rest = &rest[end..];
        }
        out.push(rest.trim().to_string());
    }
    out.retain(|text| !words(text).is_empty());
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts(content: &str, pages: u32) -> Vec<(Option<u32>, String)> {
        let pieces = pieces(content, Some(pages)).into_iter();
        pieces.map(|p| (p.page, p.text)).collect()
    }

    const PAGE: &str = "Large structures reach the required confi-\n\
        dence after a few steps of semi-supervised training. A single\n\
        threshold removes nearly every pixel of small organs in semi-\n\
        supervised training of a U-\n\
        Net as well.\n\
        3 Method\n\
        We lower the threshold for each class, as Chen et al. (2023) do.";

    #[test]
    fn lines_become_sentences() {
        let found = texts(PAGE, 1);
        let found: Vec<&str> = found.iter().map(|(_, t)| t.as_str()).collect();
        assert_eq!(
            found,
            [
                "Large structures reach the required confidence after a few steps of \
                 semi-supervised training.",
                "A single threshold removes nearly every pixel of small organs in \
                 semi-supervised training of a U-Net as well.",
                "3 Method",
                "We lower the threshold for each class, as Chen et al. (2023) do.",
            ]
        );
    }

    #[test]
    fn pages_only_where_their_number_fits() {
        let text = "One here.\u{c}Two there. And\u{c}";
        assert_eq!(texts(text, 2)[1], (Some(2), "Two there.".into()));
        assert_eq!(texts(text, 2)[2], (Some(2), "And".into()));
        assert_eq!(texts(text, 5)[1], (None, "Two there.".into()));
        assert_eq!(pieces("", Some(1)), []);
    }

    #[test]
    fn its_own_title_is_no_sentence() {
        let mut found = pieces("Small Organs\nA. Lin\n\nSmall organs vanish.", None);
        drop_title(&mut found, "Small organs");
        assert_eq!(found.len(), 0);
        let mut found = pieces("On Tigers\n\nWe look at tigers\u{1}.", None);
        drop_title(&mut found, "On tigers");
        assert_eq!(found[0].text, "We look at tigers.");
    }

    #[test]
    fn what_stands_on_every_page_is_left_out() {
        let page = |n: u32| {
            format!("Lindqvist et al.\n{n}\nThis is what page {n}\nhas to say to all of us.\n\nJournal {n}")
        };
        let text = [page(1), page(2), page(3)].join("\u{c}");
        let found = texts(&text, 3);
        assert_eq!(found.len(), 3);
        assert_eq!(found[2].1, "This is what page 3 has to say to all of us.");
    }

    #[test]
    fn knows_the_list_of_references() {
        let text = "Some text comes first here.\nMore of it.\nReferences\n\
            [1] A. Lin. Thresholds for small organs. 2020.\nAppendix A\nMore results.";
        let found = pieces(text, None);
        let of = |start: &str| found.iter().find(|p| p.text.starts_with(start)).unwrap();
        assert!(of("Thresholds").is_reference);
        assert!(!of("Some").is_reference && !of("More results").is_reference);
    }

    #[test]
    fn a_table_is_cut_into_pieces() {
        let found = pieces(&"72.3 71.9 abc ".repeat(200), None);
        assert!(found.len() > 3 && found.iter().all(|p| p.text.len() <= LONGEST + 1));
    }
}
