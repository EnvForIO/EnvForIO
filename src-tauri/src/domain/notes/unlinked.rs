//! Where a note is named in another one without a link to it, and that place
//! with a link.
//!
//! Notable rules:
//! - names are found as `places` compares them: any case, both ways to write
//!   an accent. A Latin word counts only as a whole; Chinese has no spaces, so
//!   a name is found inside a sentence
//! - short names and dates would be found everywhere, and are not looked for
//! - not in code, formulas, links, addresses, properties or HTML, not where a
//!   longer name of a note is meant, and not in a heading a link would rename
//! - once in a sentence, and not where the sentence has a link already

use std::ops::Range;
use std::sync::LazyLock;

use icu_normalizer::{ComposingNormalizerBorrowed, DecomposingNormalizerBorrowed};
use regex::{Regex, RegexBuilder};
use serde::{Deserialize, Serialize};
use specta::Type;

use super::context::{line_around, sentence_around};
use super::equations;
use super::headings::{key, read, read_in};
use super::links::{cites, find, touches, Areas, Link};
use super::places::folded;
use crate::domain::find::words::is_unspaced;

const SHORTEST: usize = 4; // letters; a Chinese character counts as two
const LONGEST_LINE: usize = 20_000; // bytes; more was not written by hand
const LINK_SIGNS: &[char] = &['[', ']', '|', '#', '^', '\\'];

static WEEK: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^\d{4}[-_ ]?W\d{1,2}$").unwrap());
static CHINESE_DAY: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(?:\d{4}年)?\d{1,2}月(?:\d{1,2}[日号])?").unwrap());
static FILE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"/[^/]*\.[A-Za-z0-9]{1,5}$").unwrap());
const DAY_WORDS: &[&str] = &[
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
    "st",
    "nd",
    "rd",
    "th",
];

/// A note's name to look for.
pub struct Name {
    pattern: Regex,
    folded: String,
}

impl Name {
    /// None for a name that would be found everywhere, or cannot be linked.
    pub fn of(name: &str) -> Option<Self> {
        let weight = |c: char| match is_unspaced(c) {
            true => 2,
            false => usize::from(c.is_alphanumeric()),
        };
        let is_long = name.chars().map(weight).sum::<usize>() >= SHORTEST;
        if !is_long || is_date(name) || name.contains(LINK_SIGNS) {
            return None;
        }
        let nfc = ComposingNormalizerBorrowed::new_nfc().normalize(name);
        let nfd = DecomposingNormalizerBorrowed::new_nfd().normalize(name);
        let mut ways = regex::escape(&nfc);
        if nfd != nfc {
            ways = format!("{ways}|{}", regex::escape(&nfd));
        }
        Some(Self {
            pattern: RegexBuilder::new(&ways)
                .case_insensitive(true)
                .build()
                .ok()?,
            folded: folded(name),
        })
    }

    /// Quick, and sometimes wrong: whether it is worth to look closely.
    pub fn may_be_in(&self, text: &str) -> bool {
        self.pattern.is_match(text)
    }

    /// Of the names of all notes, `folded`, those it is a part of.
    pub fn longer<'a>(&self, all: impl Iterator<Item = &'a String>) -> Vec<&'a str> {
        all.filter(|other| other.len() > self.folded.len() && other.contains(&self.folded))
            .map(String::as_str)
            .collect()
    }
}

/// "2026-12-30", "20261230", "2026-W52", "30 December 2026", "2026年12月30日".
fn is_date(name: &str) -> bool {
    if WEEK.is_match(name) || CHINESE_DAY.is_match(name) {
        return true;
    }
    let lower = name.to_lowercase();
    let mut words = lower
        .split(|c: char| !c.is_alphanumeric())
        .flat_map(|part| {
            // "30th" is a number and a word.
            let end = part.bytes().take_while(u8::is_ascii_digit).count();
            [&part[..end], &part[end..]]
        })
        .filter(|word| !word.is_empty());
    let is_day_word = |word: &str| {
        let is = |day: &&str| *day == word || (word.len() >= 3 && day.starts_with(word));
        DAY_WORDS.iter().any(is)
    };
    let has_number = lower.contains(|c: char| c.is_ascii_digit());
    has_number && words.all(|word| word.parse::<u64>().is_ok() || is_day_word(word))
}

/// The places in `text`, in order. `leads` tells the links to the note.
pub fn mentions(
    text: &str,
    links: &[Link],
    unsure: &[Link],
    name: &Name,
    longer: &[&str],
    leads: impl Fn(&Link) -> bool,
) -> Vec<Range<usize>> {
    let in_link = |at: &Range<usize>| {
        let mut all = links.iter().chain(unsure);
        all.any(|link| touches(&link.whole, at))
    };
    let found = name.pattern.find_iter(text).map(|found| found.range());
    // What takes longest comes last.
    let mut found: Vec<_> = found
        .filter(|at| is_whole(text, at) && !in_link(at) && !is_in_address(text, at))
        .filter(|at| !is_longer(text, at, &name.folded, longer))
        .collect();
    if found.is_empty() {
        return found; // the usual case, without the parser
    }
    let areas = Areas::of(text);
    let cites = cites(text);
    found.retain(|at| {
        areas.is_text(at)
            && !areas
                .links
                .iter()
                .chain(&areas.definitions)
                .any(|link| touches(link, at))
            && !cites.iter().any(|cite| touches(&cite.whole, at))
    });
    // One that is never closed goes on to the end, as in the editor.
    let formulas = equations::blocks(text, &areas.without_formulas);
    found.retain(|at| !formulas.iter().any(|(formula, _)| touches(formula, at)));
    let headings = read_in(text, &areas);
    found.retain(|at| {
        let heading = headings.iter().find(|(_, line)| touches(line, at));
        heading.is_none_or(|(heading, _)| key(&heading.words) != key(&name.folded))
    });
    let mut last = 0..0;
    found.retain(|at| {
        let sentence = sentence_around(text, at);
        let is_known = sentence == last
            || links
                .iter()
                .any(|link| touches(&link.whole, &sentence) && leads(link));
        last = sentence;
        !is_known
    });
    found
}

fn is_whole(text: &str, at: &Range<usize>) -> bool {
    let goes_on = |c: char| c.is_alphanumeric() || c == '_' || ('\u{300}'..='\u{36f}').contains(&c);
    let is_word = |c: Option<char>| c.is_some_and(|c| goes_on(c) && !is_unspaced(c));
    let (before, after) = (&text[..at.start], &text[at.end..]);
    let word = &text[at.clone()];
    let joins = |inner: Option<char>, outer: Option<char>| is_word(inner) && is_word(outer);
    !joins(word.chars().next(), before.chars().next_back())
        && !joins(word.chars().next_back(), after.chars().next())
}

/// In "https://a.b/name", "src/name.py", a `#tag`, a footnote's mark.
fn is_in_address(text: &str, at: &Range<usize>) -> bool {
    let line = line_around(text, at.start);
    if line.len() > LONGEST_LINE {
        return true;
    }
    let (before, after) = (&text[line.start..at.start], &text[at.end..line.end]);
    let is_end =
        |c: char| c.is_whitespace() || is_unspaced(c) || "()<>\"'，。；：、（）「」".contains(c);
    let head = before.rsplit(is_end).next().unwrap_or_default();
    let tail = after.split(is_end).next().unwrap_or_default();
    let tail = tail.trim_end_matches(['.', ',', ';', ':', '!', '?']);
    let token = format!("{head}{}{tail}", &text[at.clone()]);
    let is_file = tail
        .strip_prefix('.')
        .is_some_and(|end| end.starts_with(|c: char| c.is_ascii_alphanumeric()));
    let in_mark = before
        .rfind("[^")
        .is_some_and(|mark| !before[mark..].contains(']'));
    let is_joined = head.ends_with(['#', '@', '\\', '~']) || {
        let mut signs = head.chars().rev();
        signs.next() == Some('.') && signs.next().is_some_and(char::is_alphanumeric)
    };
    is_file
        || in_mark
        || is_joined
        || token.contains("://")
        || token.contains('\\')
        || token.to_lowercase().starts_with("www.")
        || token.starts_with(['/', '~'])
        || token.starts_with("./")
        || token.starts_with("../")
        || token.matches('/').count() > 1
        || FILE.is_match(&token)
}

/// Whether the text around says one of the `longer` names.
fn is_longer(text: &str, at: &Range<usize>, name: &str, longer: &[&str]) -> bool {
    if longer.is_empty() {
        return false;
    }
    let line = line_around(text, at.start);
    let before = folded(&text[line.start..at.start]);
    let after = folded(&text[at.end..line.end.max(at.end)]);
    longer.iter().any(|other| {
        other.match_indices(name).any(|(start, _)| {
            let (head, tail) = (&other[..start], &other[start + name.len()..]);
            let ends = |rest: Option<&str>, c: fn(&str) -> Option<char>| {
                rest.is_some_and(|rest| {
                    c(rest).is_none_or(|c| !c.is_alphanumeric() || is_unspaced(c))
                })
            };
            ends(before.strip_suffix(head), |rest| rest.chars().next_back())
                && ends(after.strip_prefix(tail), |rest| rest.chars().next())
        })
    })
}

// ---------------------------------------------------------------------------
// Writing the link

/// `text` with a link to `insert` at the words `at`, which stay as they are
/// written. None when that would be no link there, or upset what is around.
pub fn with_link(text: &str, at: &Range<usize>, insert: &str) -> Option<String> {
    let words = &text[at.clone()];
    let is_in_table = || {
        Areas::of(text)
            .tables
            .iter()
            .any(|table| touches(table, at))
    };
    let link = match words == insert {
        true => format!("[[{insert}]]"),
        // A bar alone would begin another cell.
        false if is_in_table() => format!("[[{insert}\\|{words}]]"),
        false => format!("[[{insert}|{words}]]"),
    };
    let new = format!("{}{link}{}", &text[..at.start], &text[at.end..]);
    let (before, after) = (find(text), find(&new));
    let is_there = |l: &Link| l.whole.start == at.start && l.target == insert;
    let is_fine = after.links.len() == before.links.len() + 1 && after.links.iter().any(is_there);
    // Links to a heading go by its words, which must stay the same.
    let in_heading = text[line_around(text, at.start)].contains('#');
    let keys = |text| -> Vec<String> { read(text).iter().map(|(h, _)| key(&h.words)).collect() };
    (is_fine && (!in_heading || keys(text) == keys(&new))).then_some(new)
}

/// A place in a note, to find it again after the note was changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct MentionPlace {
    pub line: String, // the whole line
    pub at: u32,      // of the words in it, bytes
    pub nth: u32,     // of the lines that say the same
}

impl MentionPlace {
    pub fn of(text: &str, at: &Range<usize>) -> Self {
        let line = line_around(text, at.start);
        let words = &text[line.clone()];
        let same =
            lines(text).filter(|other| other.start < line.start && text[other.clone()] == *words);
        let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
        Self {
            line: words.to_string(),
            at: count(at.start - line.start),
            nth: count(same.count()),
        }
    }

    /// Where its line is now.
    pub fn line_in(&self, text: &str) -> Option<Range<usize>> {
        let same: Vec<_> = lines(text)
            .filter(|line| text[line.clone()] == self.line)
            .collect();
        let nth = usize::try_from(self.nth).unwrap_or(usize::MAX);
        same.get(nth).or(same.last()).cloned()
    }
}

fn lines(text: &str) -> impl Iterator<Item = Range<usize>> + '_ {
    let mut at = 0;
    text.split('\n').map(move |line| {
        let start = at;
        at += line.len() + 1;
        start..start + line.len()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found_with(name: &str, longer: &[&str], text: &str) -> Vec<String> {
        let Some(wanted) = Name::of(name) else {
            return vec!["not looked for".into()];
        };
        let found = find(text);
        let leads = |link: &Link| folded(&link.target) == folded(name);
        let all = mentions(text, &found.links, &found.unsure, &wanted, longer, leads);
        let shown = |at: &Range<usize>| {
            let end = text[at.end..].chars().next().map_or(0, char::len_utf8);
            text[at.start..at.end + end].to_string()
        };
        all.iter().map(shown).collect()
    }

    fn found(name: &str, text: &str) -> Vec<String> {
        found_with(name, &[], text)
    }

    const NONE: [&str; 0] = [];

    #[test]
    fn whole_words_in_any_case() {
        let text = "BERT_x BERTs Bert, bert-large. (BERT)";
        assert_eq!(found("BERT", text), ["Bert,"]);
        assert_eq!(
            found("BERT", "用BERT模型。一个bert！"),
            ["BERT模", "bert！"]
        );
        assert_eq!(found("弱监督", "这是弱监督学习的方法"), ["弱监督学"]);
        assert_eq!(found("C++ notes", "My C++ notes say"), ["C++ notes "]);
        assert_eq!(
            found("Small lesions", "small lesions\nSmall\nlesions"),
            ["small lesions\n"]
        );
    }

    #[test]
    fn an_accent_is_one_however_it_is_written() {
        let text = "At the Cafe\u{301}. At the CAF\u{c9}! At the Cafe. At the Cafe\u{301}\u{302}";
        assert_eq!(found("Caf\u{e9}", text), ["Cafe\u{301}.", "CAF\u{c9}!"]);
        assert_eq!(found("Cafe\u{301}", text).len(), 2);
        assert_eq!(found("Cafe", text), ["Cafe."]);
    }

    #[test]
    fn short_names_and_dates_are_not_looked_for() {
        for name in [
            "GAN",
            "a b c",
            "图",
            "A图",
            "2026-12-30",
            "20261230",
            "2026-W52",
            "30 December 2026",
            "Dec 30th, 2026",
            "Wed 2026-12-30",
            "2026年12月30日",
            "12月30日",
            "2026_12",
            "A [b] cd",
            "C# notes",
            "x|yz1",
        ] {
            assert_eq!(found(name, name), ["not looked for"], "{name}");
        }
        for name in [
            "GPT4",
            "图像",
            "X射线",
            "March",
            "Mayo 2024",
            "Plan 2026",
            "Method 3",
        ] {
            assert_eq!(found(name, &format!("{name} ")).len(), 1, "{name}");
        }
    }

    #[test]
    fn only_in_plain_text() {
        for text in [
            "`Teacher` and ``a Teacher``",
            "```\nTeacher\n```",
            "    Teacher",
            "$Teacher$ and $$\nTeacher\n$$",
            "[[Teacher student]] [[a|Teacher]] [Teacher](a.md) ![Teacher](b.png) [x](Teacher.md)",
            "[Teacher][1] and [a][Teacher]\n\n[1]: https://a.b\n[Teacher]: https://a.b/Teacher",
            "https://a.b/Teacher and www.a.b/Teacher, <https://a.b/Teacher>",
            "src/Teacher.py ./Teacher /data/Teacher C:\\Teacher a/b/Teacher Teacher.md",
            "---\ntitle: Teacher\n---\n",
            "# Teacher\n\n## teacher ##",
            "[see Teacher, @a2020] @Teacher [^Teacher] #Teacher",
            "<b title=\"Teacher\">x</b> <!-- Teacher --> %%Teacher%%",
            "{{Teacher_x}}",
            // Never closed: all of the rest is in it.
            "text\n\n```\nThe Teacher",
            "text\n\n~~~python\nThe Teacher\n",
            "- a\n\n  ```\n  The Teacher",
            "> ```\n> The Teacher",
            "text\n\n$$\nThe Teacher",
            "text\n\n$$ x\n\nThe Teacher\n",
            "<!--\nThe Teacher",
            "<pre>\nThe Teacher",
            "a <code>The Teacher",
            "The Teacher is [[Teacher]].",
        ] {
            assert_eq!(found("Teacher", text), NONE, "{text}");
        }
        let text =
            "## On the Teacher here\n- [ ] **Teacher** or Student/Teacher\n> ==Teacher==\n\n\
                    | a | b |\n| - | - |\n| Teacher | x |\n\n[^1]: Teacher's";
        assert_eq!(found("Teacher", text).len(), 5);
    }

    #[test]
    fn once_in_a_sentence() {
        let text = "The Teacher, a Teacher. See [[Teacher]] and Teacher. Teacher!";
        assert_eq!(found("Teacher", text), ["Teacher,", "Teacher!"]);
    }

    #[test]
    fn a_longer_name_is_another_note() {
        let longer = ["mean teacher", "teacher forcing"];
        let text = "A mean teacher. Teacher forcing. A teacher. Demean teacher. Teacher forcings.";
        assert_eq!(
            found_with("Teacher", &longer, text),
            ["teacher.", "teacher.", "Teacher "]
        );
    }

    #[test]
    fn the_words_stay_as_they_are() {
        let link = |text: &str, words: &str, insert: &str| {
            let start = text.find(words).unwrap();
            with_link(text, &(start..start + words.len()), insert)
        };
        let some = |text: &str| Some(text.to_string());
        assert_eq!(
            link("A Teacher.", "Teacher", "Teacher"),
            some("A [[Teacher]].")
        );
        assert_eq!(
            link("A teacher.", "teacher", "Teacher"),
            some("A [[Teacher|teacher]].")
        );
        assert_eq!(
            link("A Plan.", "Plan", "a/Plan"),
            some("A [[a/Plan|Plan]].")
        );
        let table = "| a teacher | b |\n| --- | --- |\n";
        assert_eq!(
            link(table, "teacher", "Teacher"),
            some("| a [[Teacher\\|teacher]] | b |\n| --- | --- |\n")
        );
        assert_eq!(link("`Teacher`", "Teacher", "Teacher"), None);
        assert_eq!(
            link("## A Teacher", "Teacher", "Teacher"),
            some("## A [[Teacher]]")
        );
        assert_eq!(link("## A teacher", "teacher", "Teacher"), None);
        assert_eq!(
            link("[Teacher]", "Teacher", "Teacher"),
            some("[[[Teacher]]]")
        );
    }

    #[test]
    fn a_place_is_found_again() {
        let text = "same Teacher\nx\nsame Teacher";
        let place = MentionPlace::of(text, &(20..27));
        assert_eq!((place.at, place.nth), (5, 1));
        assert_eq!(place.line_in(&format!("new\n{text}")), Some(19..31));
        assert_eq!(place.line_in("new\nsame Teacher"), Some(4..16));
        assert_eq!(place.line_in("same teacher"), None);
    }
}
