//! What the user typed, as words that must all stand in one sentence, in any
//! order; and how well a sentence that has them answers it: best where they
//! stand together and in the order typed.
//!
//! "Who said the threshold hurts small organs?" asks for four words: the
//! small ones that hold a question together do not count. In quotation marks
//! words are taken exactly as they stand.

use std::ops::Range;

use super::forms::forms;
use super::words::{each_word, is_unspaced, words, Word};
use crate::domain::notes::context::TextPart;

const SMALL: &str = " a an the of in on at to for from by with and or is are was were be been do \
    does did has have it its this that these those as who what which how why when where whose \
    said say says i me my we our you your there ";
const SHORTEST_BEGINNING: usize = 3; // letters of a word still being typed

/// One word, or several that must follow each other ("semi-supervised").
#[derive(Debug, Clone)]
struct Term {
    before: Vec<String>,
    typed: String, // the last word
    forms: Vec<String>,
    is_open: bool, // only the beginning of a word is typed
}

#[derive(Debug, Clone)]
pub struct Query {
    terms: Vec<Term>,
}

/// How a sentence answers a query.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Answer {
    pub marks: Vec<Range<usize>>, // the words, in the text
    pub score: i64,
}

impl Term {
    fn new(text: &str, is_exact: bool) -> Option<Self> {
        let mut before: Vec<String> = words(text).into_iter().map(|w| w.text).collect();
        let typed = before.pop()?;
        Some(Self {
            forms: match is_exact {
                true => vec![typed.clone()],
                false => forms(&typed),
            },
            before,
            typed,
            is_open: false,
        })
    }

    fn len(&self) -> usize {
        self.before.len() + 1
    }

    fn is_small(&self) -> bool {
        self.before.is_empty() && SMALL.contains(&format!(" {} ", self.typed))
    }

    fn is_at(&self, words: &[Word]) -> bool {
        let Some(last) = words.get(self.before.len()) else {
            return false;
        };
        let is_last =
            self.forms.contains(&last.text) || (self.is_open && last.text.starts_with(&self.typed));
        is_last && self.before.iter().zip(words).all(|(a, b)| *a == b.text)
    }

    fn fts(&self) -> String {
        let phrase = |last: &str| {
            let words = self.before.iter().map(String::as_str);
            format!("\"{}\"", words.chain([last]).collect::<Vec<_>>().join(" "))
        };
        let mut any: Vec<String> = self.forms.iter().map(|f| phrase(f)).collect();
        if self.is_open {
            any.push(phrase(&self.typed) + " *");
        }
        format!("({})", any.join(" OR "))
    }
}

impl Query {
    /// None when there is no word to look for.
    pub fn new(typed: &str) -> Option<Self> {
        let mut terms = Vec::new();
        // Every other part is in quotation marks.
        for (i, part) in typed.split(['"', '“', '”', '„']).enumerate() {
            match i % 2 {
                1 => terms.extend(Term::new(part, true)),
                _ => terms.extend(part.split_whitespace().filter_map(|w| Term::new(w, false))),
            }
        }
        if !terms.iter().all(Term::is_small) {
            terms.retain(|term| !term.is_small());
        }
        (!terms.is_empty()).then_some(Self { terms })
    }

    /// Worth a search in every paper: not the first letters of a word.
    pub fn is_telling(&self) -> bool {
        self.terms
            .iter()
            .any(|t| t.len() > 1 || t.typed.chars().count() > 2 || t.typed.chars().any(is_unspaced))
    }

    /// The same with the last word only begun, as while typing it. None
    /// where that would find just anything.
    pub fn open(&self) -> Option<Self> {
        let mut open = self.clone();
        let last = open.terms.last_mut()?;
        let is_long = last.typed.chars().count() >= SHORTEST_BEGINNING;
        last.is_open = true;
        (is_long && self.terms.len() > 1).then_some(open)
    }

    pub fn len(&self) -> usize {
        self.terms.len()
    }

    /// For the index: sentences with at least `least` of the terms, which is
    /// all of them or all but one.
    pub fn fts(&self, least: usize) -> String {
        let all = |skip: Option<usize>| {
            let terms = self.terms.iter().enumerate();
            let asked = terms.filter(|(i, _)| Some(*i) != skip);
            asked
                .map(|(_, t)| t.fts())
                .collect::<Vec<_>>()
                .join(" AND ")
        };
        if least >= self.terms.len() {
            return all(None);
        }
        let but_one = (0..self.terms.len()).map(|i| format!("({})", all(Some(i))));
        but_one.collect::<Vec<_>>().join(" OR ")
    }

    /// Whether a long text can have a sentence that answers: a quick look, as
    /// it is done to every note with every key.
    pub fn may_be_in(&self, text: &str, least: usize) -> bool {
        let mut seen = vec![false; self.terms.len()];
        each_word(text, |_, word| {
            for (term, seen) in self.terms.iter().zip(&mut seen) {
                *seen = *seen
                    || term.forms.iter().any(|f| f == word)
                    || (term.is_open && word.starts_with(&term.typed));
            }
        });
        seen.iter().filter(|s| **s).count() >= least
    }

    /// None when `text` has fewer than `least` of the terms.
    pub fn answer(&self, text: &str, least: usize) -> Option<Answer> {
        let words = words(text);
        let mut found: Vec<(usize, usize)> = Vec::new(); // word, term
        for at in 0..words.len() {
            for (i, term) in self.terms.iter().enumerate() {
                if term.is_at(&words[at..]) {
                    found.push((at, i));
                }
            }
        }
        let mut has: Vec<usize> = found.iter().map(|(_, term)| *term).collect();
        has.sort_unstable();
        has.dedup();
        if has.is_empty() || has.len() < least {
            return None;
        }
        let marks = found.iter().map(|&(at, term)| {
            let last = &words[at + self.terms[term].len() - 1];
            words[at].at.start..last.at.end
        });
        Some(Answer {
            marks: together(marks.collect()),
            score: self.score(&words, &found, has.len()),
        })
    }

    fn score(&self, words: &[Word], found: &[(usize, usize)], has: usize) -> i64 {
        let (gap, in_order) = self.closest(found, has);
        let mut score = 1000 - 12 * i64::try_from(gap.min(40)).unwrap_or(40);
        if in_order && has > 1 {
            score += if gap == 0 { 260 } else { 24 };
        }
        let is_typed = |(at, term): &&(usize, usize)| {
            let term = &self.terms[*term];
            words[at + term.len() - 1].text == term.typed
        };
        score += i64::try_from(found.iter().filter(is_typed).count().min(4)).unwrap_or(4) * 8;
        score -= i64::try_from(self.terms.len() - has).unwrap_or(0) * 600;
        // A heading says little, a long piece says too much, a row of a table
        // says nothing.
        let count = i64::try_from(words.len()).unwrap_or(i64::MAX);
        score -= (count - 45).clamp(0, 50) * 4;
        if count < 6 {
            score -= 120;
        }
        let is_number = |w: &&Word| w.text.starts_with(|c: char| c.is_ascii_digit());
        let bare = words
            .iter()
            .filter(|w| is_number(w) || (w.text.len() == 1 && w.text != "a"));
        if bare.count() * 5 > words.len() * 2 {
            score -= 300;
        }
        score
    }

    /// How many other words stand between the terms where they are closest,
    /// and whether they come in the order typed there.
    fn closest(&self, found: &[(usize, usize)], has: usize) -> (usize, bool) {
        let mut best = (usize::MAX, false);
        for (i, &(start, _)) in found.iter().enumerate() {
            let mut seen: Vec<usize> = Vec::new();
            let mut length = 0;
            for &(at, term) in &found[i..] {
                if seen.contains(&term) {
                    continue;
                }
                seen.push(term);
                length += self.terms[term].len();
                if seen.len() == has {
                    let span = at + self.terms[term].len() - start;
                    let gap = span.saturating_sub(length);
                    let in_order = seen.is_sorted();
                    if gap < best.0 || (gap == best.0 && in_order) {
                        best = (gap, in_order);
                    }
                    break;
                }
            }
        }
        best
    }
}

/// Marks in order, those that touch as one.
fn together(mut marks: Vec<Range<usize>>) -> Vec<Range<usize>> {
    marks.sort_by_key(|m| (m.start, m.end));
    let mut out: Vec<Range<usize>> = Vec::new();
    for mark in marks {
        match out.last_mut() {
            Some(last) if mark.start <= last.end => last.end = last.end.max(mark.end),
            _ => out.push(mark),
        }
    }
    out
}

/// `text` cut into marked and unmarked parts.
pub fn parts(text: &str, marks: &[Range<usize>]) -> Vec<TextPart> {
    let mut parts = Vec::new();
    let mut at = 0;
    let mut push = |range: Range<usize>, hit| {
        if !range.is_empty() {
            let text = text[range].to_string();
            parts.push(TextPart { text, hit });
        }
    };
    for mark in marks {
        push(at..mark.start, false);
        push(mark.clone(), true);
        at = mark.end;
    }
    push(at..text.len(), false);
    parts
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shown(typed: &str, text: &str) -> Option<String> {
        let query = Query::new(typed)?;
        let answer = query.answer(text, query.len())?;
        let mark = |p: TextPart| match p.hit {
            true => format!("<{}>", p.text),
            false => p.text,
        };
        Some(parts(text, &answer.marks).into_iter().map(mark).collect())
    }

    fn score(typed: &str, text: &str) -> i64 {
        Query::new(typed).unwrap().answer(text, 1).unwrap().score
    }

    #[test]
    fn every_telling_word_in_any_order() {
        let text = "A single Threshold removes nearly every pixel of small organs.";
        assert_eq!(
            shown("who said the thresholds remove small organs?", text).unwrap(),
            "A single <Threshold> <removes> nearly every pixel of <small> <organs>."
        );
        assert_eq!(shown("threshold large organs", text), None);
        assert_eq!(shown("organization", text), None);
        assert!(Query::new(" ? ").is_none());
        // Only small words: then they are what is meant.
        assert_eq!(shown("to be", "to be or not").unwrap(), "<to> <be> or not");
    }

    #[test]
    fn hyphens_quotes_and_scripts_without_spaces() {
        let text = "Semi-supervised training of fine-tuned nets";
        assert_eq!(
            shown("semi-supervised", text).unwrap(),
            "<Semi-supervised> training of fine-tuned nets"
        );
        assert!(shown("supervised semi", text).is_some());
        assert!(shown("fine-tuning", text).is_some());
        assert_eq!(shown("\"supervised semi\"", text), None);
        assert_eq!(shown("\"net\"", text), None);
        assert_eq!(
            shown("注意力 分割", "多头注意力用于分割任务").unwrap(),
            "多头<注意力>用于<分割>任务"
        );
        assert_eq!(shown("注力", "多头注意力"), None);
    }

    #[test]
    fn a_word_still_being_typed() {
        let query = Query::new("small orga").unwrap();
        assert!(query.answer("small organs", 2).is_none());
        assert!(query.open().unwrap().answer("small organs", 2).is_some());
        assert!(query.open().unwrap().may_be_in("Organs are small.", 2));
        assert!(!query.may_be_in("Organs are small.", 2) && query.may_be_in("small", 1));
        assert!(Query::new("orga").unwrap().open().is_none());
        assert!(!Query::new("th").unwrap().is_telling());
        assert!(Query::new("分").unwrap().is_telling());
    }

    #[test]
    fn close_and_in_order_is_best() {
        let typed = "loss weight";
        let best = score(typed, "We set the loss weight to one in all of the runs.");
        let near = score(typed, "We set the weight of the loss to one in all runs.");
        let far = score(
            typed,
            "The loss falls at first and then every weight is one.",
        );
        assert!(best > near && near > far);
        assert!(far > score(typed, "We set the weight to one in all of the runs."));
        assert!(near > score(typed, "loss weight 0.1 72.3 71.2 0.2 70.1 69.8 0.3"));
    }

    #[test]
    fn asks_the_index_for_the_same() {
        let query = Query::new("semi-supervised loss").unwrap();
        let asked = query.fts(2);
        assert!(asked.starts_with("(\"semi supervised\""), "{asked}");
        assert!(asked.contains(" AND (\"loss\" OR \"losses\""), "{asked}");
        assert!(query.fts(1).contains(") OR ("));
        assert!(query.open().unwrap().fts(2).contains("\"loss\" *"));
    }
}
