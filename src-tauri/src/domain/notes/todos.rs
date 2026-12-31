//! The to-dos of a note: lines such as `- [ ] rerun seed 3 2027-01-02` or
//! `* [ ] send the form due 2027-01-02`. A day counts only at the end of the
//! line and written like this; a day in words ("fri") would be another one
//! next week, so it is the editor that writes it out (`note-editor/todos/`).
//!
//! Notable rules:
//! - a Markdown parser says what is a to-do: none in code or in a comment
//! - `locate` finds a line again in a text that another program has changed.
//!   Whoever wants to change it learns whether it is the same, was reworded
//!   or is gone; what is not the same is never taken for it

use std::collections::HashMap;
use std::ops::Range;
use std::sync::LazyLock;

use chrono::{Datelike, NaiveDate};
use pulldown_cmark::{Event, Options, Parser, Tag};
use regex::Regex;

use super::compare::runs::runs;
use super::context::readable;
use super::formulas;
use super::links;
use super::properties;

/// What Obsidian's Tasks writes before a day: that it is due, planned, the
/// start, done, made or given up. It belongs to the day, not to the words.
const SIGN: &str = "[📅📆🗓⏳⌛🛫✅➕❌]\u{fe0f}?";
/// A day and, before it, where the words of the to-do end.
static DAY: LazyLock<Regex> = LazyLock::new(|| {
    let day = r"(\d{4}-\d{2}-\d{2})";
    Regex::new(&format!(
        r"^(.*?\S)\s+(?:((?i)due)\s+)?(?:{SIGN}\s+)?{day}$"
    ))
    .unwrap()
});
static ONLY_SIGN: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(&format!("^(?:(?i)due|{SIGN})$")).unwrap());
static COMMENT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?s)%%.*?%%").unwrap());
static FOOTNOTE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\[\^[^\]\s]+\]").unwrap());
static MARKED: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"==([^=]+)==").unwrap());

/// Two texts are one that was reworded from here on (0 to 1).
const ALIKE: f64 = 0.4;
const ALIKE_ELSEWHERE: f64 = 0.7; // further away it may be another one
const NEAR: usize = 3; // lines

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Day {
    pub date: NaiveDate,
    pub is_due: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Todo {
    pub line: usize, // from 0
    /// The byte between the brackets.
    pub sign: usize,
    pub is_done: bool,
    /// The bytes of the words, with the day.
    pub words: Range<usize>,
    pub day: Option<Day>,
    /// The heading it is under; "" when that is the note's own title.
    pub section: String,
}

// ---------------------------------------------------------------------------
// Reading

/// Where the words end that stand before the day, and the day.
fn day_in(words: &str) -> Option<(Range<usize>, Range<usize>, Day)> {
    let found = DAY.captures(words)?;
    let (title, date) = (found.get(1)?, found.get(3)?);
    if ONLY_SIGN.is_match(title.as_str()) {
        return None; // a day and nothing to do
    }
    let day = Day {
        date: date.as_str().parse().ok()?,
        is_due: found.get(2).is_some(),
    };
    let is_known = (2000..=2100).contains(&day.date.year());
    is_known.then(|| (title.range(), date.range(), day))
}

pub fn day_of(words: &str) -> Option<Day> {
    day_in(words).map(|(_, _, day)| day)
}

/// `words` with another day, or with none.
pub fn with_day(words: &str, date: Option<NaiveDate>) -> String {
    let (title, at) = match day_in(words) {
        Some((title, at, _)) => (title, Some(at)),
        None => (0..words.len(), None),
    };
    match (date, at) {
        (Some(date), Some(at)) => format!("{}{date}{}", &words[..at.start], &words[at.end..]),
        (Some(date), None) => format!("{words} {date}"),
        (None, _) => words[title].to_string(),
    }
}

/// What there is to do, as a reader sees it and without the day.
pub fn title_of(words: &str) -> String {
    let title = day_in(words).map_or(words, |(title, _, _)| &words[title]);
    plain(title)
}

/// One line of Markdown without its marks.
pub fn plain(line: &str) -> String {
    let line = readable(line, &links::find(line).links);
    let line = FOOTNOTE.replace_all(&line, "");
    let line = MARKED.replace_all(&line, "$1");
    // Behind a letter "1." and "#" are no marks.
    let line = format!("x {line}");
    let mut out = String::new();
    let options = Options::ENABLE_STRIKETHROUGH | Options::ENABLE_MATH;
    for event in Parser::new_ext(&line, options) {
        match event {
            Event::Text(text)
            | Event::Code(text)
            | Event::InlineMath(text)
            | Event::DisplayMath(text) => out.push_str(&text),
            _ => {}
        }
    }
    let out = out.strip_prefix("x").unwrap_or(&out).trim();
    match out {
        "" => line[1..].trim().to_string(),
        out => out.to_string(),
    }
}

/// All to-dos of a note, from top to bottom.
pub fn find(text: &str) -> Vec<Todo> {
    if !["[ ]", "[x]", "[X]"].iter().any(|box_| text.contains(box_)) {
        return Vec::new();
    }
    // Those of `links::Areas`, or the two would not agree on what is code. The
    // properties come from `properties`, never from the parser.
    let options = Options::ENABLE_TABLES
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_MATH;
    let parsed = properties::for_parser(text);
    let top = properties::end(text);
    // Only what is closed: a `$$` that is just being typed takes no to-do away.
    let mut formulas = match formulas::may_have(text) {
        true => formulas::find(text, &links::Areas::of(text).without_formulas),
        false => Vec::new(),
    };
    formulas.retain(|formula| formula.is_closed);
    let comments: Vec<_> = COMMENT.find_iter(text).map(|m| m.range()).collect();
    let mut todos = Vec::new();
    let mut section = String::new();
    let (mut line, mut counted) = (0, 0);
    for (event, range) in Parser::new_ext(&parsed, options).into_offset_iter() {
        match event {
            Event::Start(Tag::Heading { .. }) => {
                let first = text[range.clone()].lines().next().unwrap_or_default();
                let is_title = text[top..range.start].trim().is_empty();
                section = match is_title {
                    true => String::new(),
                    false => plain(first.trim().trim_matches('#').trim()),
                };
            }
            Event::TaskListMarker(is_done) => {
                let is_hidden = comments.iter().any(|c| c.contains(&range.start))
                    || formulas.iter().any(|f| f.whole.contains(&range.start));
                if is_hidden {
                    continue;
                }
                line += text[counted..range.start].matches('\n').count();
                counted = range.start;
                let end = text[range.end..]
                    .find('\n')
                    .map_or(text.len(), |at| range.end + at);
                let rest = &text[range.end..end];
                let start = range.end + (rest.len() - rest.trim_start().len());
                let words = start..start + rest.trim().len();
                todos.push(Todo {
                    line,
                    sign: range.start + 1,
                    is_done,
                    day: day_in(&text[words.clone()]).map(|(_, _, day)| day),
                    words,
                    section: section.clone(),
                });
            }
            _ => {}
        }
    }
    todos
}

/// Those that wait for a day.
pub fn planned(text: &str) -> Vec<Todo> {
    // The words are far quicker to look for than the parser is.
    static MAYBE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\[ \].*\d{4}-\d{2}-\d{2}").unwrap());
    if !text.contains("[ ]") || !MAYBE.is_match(text) {
        return Vec::new();
    }
    let mut todos = find(text);
    todos.retain(|todo| !todo.is_done && todo.day.is_some());
    todos
}

// ---------------------------------------------------------------------------
// Finding one again

/// What a line says: whether it is ticked, and its words.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Said {
    pub is_done: bool,
    pub words: String,
}

impl Todo {
    pub fn said(&self, text: &str) -> Said {
        Said {
            is_done: self.is_done,
            words: text[self.words.clone()].to_string(),
        }
    }

    /// `text` with this line saying something else. Only what differs is
    /// touched: the list sign, the spaces and the quote signs stay.
    pub fn saying(&self, text: &str, said: &Said) -> String {
        let mut out = String::with_capacity(text.len() + 32);
        out.push_str(&text[..self.sign]);
        match said.is_done == self.is_done {
            true => out.push_str(&text[self.sign..=self.sign]), // x or X
            false => out.push(if said.is_done { 'x' } else { ' ' }),
        }
        out.push_str(&text[self.sign + 1..self.words.start]);
        out.push_str(&said.words);
        out.push_str(&text[self.words.end..]);
        out
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Found {
    /// It says the same, here or where it was moved to.
    Same(Todo),
    /// The same words, but it is ticked, or not ticked any more.
    Turned(Todo),
    /// It says something else by now.
    Reworded(Todo),
    Gone,
}

/// Finds the to-do that says `said` in `line` of `old` in the text `new`.
pub fn locate(old: &str, line: usize, said: &Said, new: &str) -> Found {
    let todos = find(new);
    let (a, b): (Vec<&str>, Vec<&str>) = (old.split('\n').collect(), new.split('\n').collect());
    let runs = runs(&a, &b);
    let Some(here) = runs.iter().find(|run| run.old.contains(&line)) else {
        return near(&todos, line, said, new);
    };
    let place = here.new.start + (line - here.old.start);
    if here.is_same {
        // Not there any more when it is in a comment now.
        let stays = todos.into_iter().find(|todo| todo.line == place);
        return stays.map_or(Found::Gone, Found::Same);
    }
    // The lines that were in the old text too are other ones.
    let stayed = |todo: &&Todo| {
        let mut same = runs.iter().filter(|run| run.is_same);
        same.any(|run| run.new.contains(&todo.line))
    };
    let (others, fresh): (Vec<&Todo>, Vec<&Todo>) = todos.iter().partition(stayed);
    let (at_place, elsewhere): (Vec<&Todo>, Vec<&Todo>) = fresh
        .into_iter()
        .partition(|todo| here.new.contains(&todo.line));
    let says = |todo: &&Todo| new[todo.words.clone()] == said.words;
    let nearest = |among: &[&Todo], is_done: bool| {
        let same = among
            .iter()
            .filter(|t| says(t) && t.is_done == is_done)
            .copied();
        same.min_by_key(|todo| todo.line.abs_diff(place)).cloned()
    };
    for among in [&at_place, &elsewhere] {
        if let Some(todo) = nearest(among, said.is_done) {
            return Found::Same(todo);
        }
        if let Some(todo) = nearest(among, !said.is_done) {
            return Found::Turned(todo);
        }
    }
    // One that says the same and was there before: nobody can tell them apart.
    if let Some(todo) = nearest(&others, said.is_done) {
        return Found::Same(todo);
    }

    let title = title_of(&said.words);
    let alike = |todo: &Todo| alike(&title, &title_of(&new[todo.words.clone()]));
    if let Some((score, todo)) = best(&at_place, alike, place) {
        // One went and one came: it is that one, whatever it says now.
        let gone = here.old.clone().filter(|i| is_box(a[*i])).count();
        if score >= ALIKE || (gone == 1 && at_place.len() == 1) {
            return Found::Reworded(todo.clone());
        }
    }
    if let Some((score, todo)) = best(&elsewhere, alike, place) {
        let is_near = todo.line.abs_diff(place) <= NEAR;
        if score >= if is_near { ALIKE } else { ALIKE_ELSEWHERE } {
            return Found::Reworded(todo.clone());
        }
    }
    Found::Gone
}

/// The one most like it, the nearest of several.
fn best<'a>(
    among: &[&'a Todo],
    alike: impl Fn(&Todo) -> f64,
    place: usize,
) -> Option<(f64, &'a Todo)> {
    let far = |todo: &Todo| todo.line.abs_diff(place);
    let scored = among.iter().map(|todo| (alike(todo), *todo));
    scored.max_by(|(a, x), (b, y)| a.total_cmp(b).then(far(y).cmp(&far(x))))
}

fn is_box(line: &str) -> bool {
    ["[ ]", "[x]", "[X]"].iter().any(|sign| line.contains(sign))
}

/// The same without the old text: the nearest line with these words.
pub fn locate_words(said: &Said, line: usize, new: &str) -> Found {
    near(&find(new), line, said, new)
}

fn near(todos: &[Todo], line: usize, said: &Said, new: &str) -> Found {
    let nearest = |is_done: bool| {
        let same = todos
            .iter()
            .filter(|t| t.is_done == is_done && new[t.words.clone()] == said.words);
        same.min_by_key(|todo| todo.line.abs_diff(line)).cloned()
    };
    nearest(said.is_done)
        .map(Found::Same)
        .or_else(|| nearest(!said.is_done).map(Found::Turned))
        .unwrap_or(Found::Gone)
}

/// How much two texts have in common, 0 to 1: their pairs of letters (Dice).
fn alike(a: &str, b: &str) -> f64 {
    let pairs = |text: &str| {
        let signs: Vec<char> = text.to_lowercase().chars().collect();
        let mut pairs: HashMap<(char, char), i32> = HashMap::new();
        for pair in signs.windows(2).filter(|p| *p != [' ', ' ']) {
            *pairs.entry((pair[0], pair[1])).or_default() += 1;
        }
        pairs
    };
    if a == b {
        return 1.0;
    }
    let (a, b) = (pairs(a), pairs(b));
    let count = |pairs: &HashMap<_, i32>| pairs.values().sum::<i32>();
    let both: i32 = a
        .iter()
        .map(|(pair, n)| *n.min(b.get(pair).unwrap_or(&0)))
        .sum();
    f64::from(2 * both) / f64::from((count(&a) + count(&b)).max(1))
}

#[cfg(test)]
mod tests;
