//! What is within lines and no Markdown parser knows: `$formulas$`,
//! [[links]], citations, LaTeX commands, bare addresses and ==marked== text.
//! From left to right, so the first to begin wins; never in code, HTML or the
//! address of a link, and never over the end of a paragraph or a cell.

use std::ops::Range;
use std::sync::LazyLock;

use pulldown_cmark::{Event, Parser, Tag, TagEnd};
use regex::Regex;

use super::cite::Cited;
use super::{options, Found, Tell, Thing};
use crate::domain::notes::context::with_section;
use crate::domain::notes::{links, without_md};
use crate::service::note_export::differences::DifferenceKind;
use crate::service::note_export::tex;

static WIKI: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^!?\[\[([^\[\]\n]+)\]\]").unwrap());
static ADDRESS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(?:https?://|www\.)[^\s<>\[\]|\u{2e80}-\u{ffff}]+").unwrap());
const IMAGES: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif", "pdf",
];

/// `labels`: the names of the equations there are.
pub fn find(text: &str, labels: &[String], tell: Tell) -> Vec<(Range<usize>, Found)> {
    let areas = Areas::of(text);
    let cites = links::cites(text);
    let mut found: Vec<(Range<usize>, Found)> = Vec::new();
    let mut marks: Vec<Mark> = Vec::new();
    let mut next_area = 0;
    let mut at = 0;
    while let Some(c) = text[at..].chars().next() {
        while areas.skipped.get(next_area).is_some_and(|a| a.end <= at) {
            next_area += 1;
        }
        let area = areas.skipped.get(next_area);
        if let Some(area) = area.filter(|area| area.contains(&at)) {
            at = area.end;
            continue;
        }
        let block = areas.end_of_block(at, text.len());
        let end = area.map_or(block, |area| area.start.min(block));
        let rest = &text[at..end];
        let before = text[..at].chars().next_back();
        let mut next = at + c.len_utf8();
        let mut thing: Option<(usize, Thing)> = None; // and how long it is
        match c {
            '\\' => {
                let length = tex::raw_command(rest).or_else(|| tex::raw_environment(rest));
                if let Some(length) = length {
                    let tex = rest[..length].to_string();
                    let is_block = false;
                    thing = Some((length, Thing::Latex { tex, is_block }));
                } else if let Some(name) = tex::command(rest) {
                    if rest[1 + name.len()..].starts_with('{') {
                        tell(DifferenceKind::BadLatex, "", at..line_end(text, at));
                    }
                } else if rest[1..].starts_with(|c: char| c.is_ascii_punctuation()) {
                    next += 1;
                }
            }
            '$' => match formula(rest) {
                Some((mut tex, length)) => {
                    let in_cell;
                    if areas.cells.iter().any(|cell| cell.contains(&at)) {
                        in_cell = tex.replace("\\|", "|"); // a bar is written so there
                        tex = &in_cell;
                    }
                    let tex = tex::as_signs(tex.trim());
                    if tex::is_whole(&tex) {
                        thing = Some((
                            length,
                            Thing::Formula {
                                tex,
                                is_block: false,
                                label: None,
                            },
                        ));
                    } else {
                        next = at + length;
                        tell(
                            DifferenceKind::BadFormulas,
                            &rest[..length],
                            at..at + length,
                        );
                    }
                }
                None => next = at + rest.len() - rest.trim_start_matches('$').len(),
            },
            '[' | '!' if WIKI.is_match(rest) => {
                let length = WIKI.find(rest).map_or(0, |m| m.end());
                let link = link(&rest[..length], &mut |kind, word| {
                    tell(kind, word, at..at + length);
                });
                thing = Some((length, link));
            }
            '[' | '@' | '-' => {
                let cite = cites.iter().find(|cite| cite.whole.start == at);
                let cite = cite.filter(|cite| cite.whole.end <= block);
                if let Some(cited) = cite.and_then(|cite| Cited::of(cite, text)) {
                    let length = cited.written.len();
                    for part in &cited.parts {
                        if part.equation.as_ref().is_some_and(|e| !labels.contains(e)) {
                            tell(DifferenceKind::MissingEquations, &part.key, at..at + length);
                        }
                    }
                    thing = Some((length, Thing::Cited(cited)));
                }
            }
            'h' | 'w' | 'H' | 'W' if !before.is_some_and(char::is_alphanumeric) => {
                if let Some(length) = address(rest) {
                    thing = Some((length, Thing::Address(rest[..length].to_string())));
                }
            }
            '=' => {
                let length = rest.len() - rest.trim_start_matches('=').len();
                next = at + length;
                if length == 2 {
                    let after = text[next..].chars().next();
                    marks.push(Mark {
                        at,
                        block,
                        can_open: after.is_some_and(|c| !c.is_whitespace()),
                        can_close: before.is_some_and(|c| !c.is_whitespace()),
                    });
                }
            }
            _ => {}
        }
        if let Some((length, thing)) = thing {
            next = at + length;
            found.push((at..next, Found::Thing(thing)));
        }
        at = next;
    }
    let mut open: Option<&Mark> = None;
    for mark in &marks {
        match open {
            Some(first) if mark.can_close && mark.block == first.block => {
                tell(DifferenceKind::Marks, "", first.at..mark.at + 2);
                for at in [first.at, mark.at] {
                    found.push((at..at + 2, Found::Thing(Thing::Mark)));
                }
                open = None;
            }
            _ => open = Some(mark).filter(|mark| mark.can_open),
        }
    }
    found.sort_by_key(|(range, _)| range.start);
    found
}

struct Mark {
    at: usize,
    block: usize, // the end of the paragraph it is in
    can_open: bool,
    can_close: bool,
}

fn line_end(text: &str, at: usize) -> usize {
    text[at..].find('\n').map_or(text.len(), |n| at + n)
}

/// `$a$` or `$$a$$` at the start of `text`, by the rules of the editor
/// (`math-syntax.ts`): no space just inside, no digit right after.
fn formula(text: &str) -> Option<(&str, usize)> {
    let line = &text[..text.find('\n').unwrap_or(text.len())];
    let size = if line.starts_with("$$") { 2 } else { 1 };
    let inner = &line[size..];
    if size == 1 && inner.starts_with([' ', '\t']) {
        return None;
    }
    let mut before = ' ';
    let mut signs = inner.char_indices();
    while let Some((at, c)) = signs.next() {
        if c == '\\' {
            before = signs.next().map_or(' ', |(_, c)| c);
            continue;
        }
        if c == '$' {
            let after = inner[at + 1..].chars().next();
            let closes = match size {
                2 => after == Some('$'),
                // The editor lets `$a + $` be one while it is typed; Pandoc not.
                _ if matches!(before, ' ' | '\t') => false,
                _ => !after.is_some_and(|c| c.is_ascii_digit()),
            };
            let is_one = closes && !inner[..at].trim().is_empty();
            return is_one.then(|| (&inner[..at], size + at + size));
        }
        before = c;
    }
    None
}

/// What is left of `[[target#part|words]]`: the words, or the picture.
fn link(written: &str, tell: &mut dyn FnMut(DifferenceKind, &str)) -> Thing {
    let is_embedded = written.starts_with('!');
    let inner = written.trim_start_matches('!');
    let inner = &inner[2..inner.len() - 2];
    let (target, words) = match inner.split_once('|') {
        Some((target, words)) if !target.is_empty() && !words.trim().is_empty() => (target, words),
        Some((target, _)) if !target.is_empty() => (target, target),
        _ => (inner, inner),
    };
    let target = target.trim_end_matches('\\').trim();
    let words = words.trim_end_matches('\\').trim();
    let extension = target.rsplit_once('.').map(|(_, e)| e.to_lowercase());
    if is_embedded && extension.is_some_and(|e| IMAGES.contains(&e.as_str())) {
        let is_size = words == target || words.starts_with(|c: char| c.is_ascii_digit());
        return Thing::Image {
            path: target.to_string(),
            alt: if is_size { "" } else { words }.to_string(),
        };
    }
    let kind = match target.split_once(':') {
        Some(("run", _)) => DifferenceKind::RunLinks,
        Some(("idea" | "paper" | "project", _)) => DifferenceKind::OtherLinks,
        _ => DifferenceKind::NoteLinks,
    };
    let words = match words.split_once('#').filter(|_| words == target) {
        Some((name, section)) => with_section(without_md(name).unwrap_or(name), section),
        None => without_md(words).unwrap_or(words).to_string(),
    };
    tell(kind, &words);
    Thing::Words(words)
}

/// How much of `text` is an address, by the rules of GitHub: signs that end a
/// sentence are not part of it, nor is a bracket opened before it.
fn address(text: &str) -> Option<usize> {
    let mut found = ADDRESS.find(text)?.as_str();
    loop {
        let shorter = found.trim_end_matches(['?', '!', '.', ',', ':', '*', '_', '~', '\'', '"']);
        let shorter = match shorter.strip_suffix(')') {
            Some(less) if shorter.matches(')').count() > shorter.matches('(').count() => less,
            _ => shorter,
        };
        if shorter == found {
            break;
        }
        found = shorter;
    }
    let host = found.split_once("//").map_or(found, |(_, host)| host);
    (host.contains(['.', ':']) && !found.contains('$')).then_some(found.len())
}

#[derive(Default)]
struct Areas {
    skipped: Vec<Range<usize>>, // in order, none in another
    cells: Vec<Range<usize>>,
    /// Where paragraphs, items, cells and other blocks begin or end.
    edges: Vec<usize>,
}

impl Areas {
    fn of(text: &str) -> Self {
        let mut areas = Self::default();
        let parser = Parser::new_ext(text, options());
        let definitions = parser.reference_definitions().iter();
        let definitions: Vec<_> = definitions.map(|(_, d)| d.span.clone()).collect();
        areas.skipped.extend(definitions);
        let mut open: Vec<usize> = Vec::new(); // the end of what is in a link so far
        for (event, range) in parser.into_offset_iter() {
            match &event {
                Event::Code(_) | Event::InlineHtml(_) | Event::Html(_) => {
                    areas.skipped.push(range.clone());
                }
                Event::Start(tag) => {
                    if matches!(
                        tag,
                        Tag::CodeBlock(_) | Tag::HtmlBlock | Tag::MetadataBlock(_)
                    ) {
                        areas.skipped.push(range.clone());
                    }
                    if matches!(tag, Tag::TableCell) {
                        areas.cells.push(range.clone());
                    }
                    if matches!(tag, Tag::Link { .. } | Tag::Image { .. }) {
                        if text[range.clone()].starts_with('<') {
                            areas.skipped.push(range.clone()); // <https://example.org>
                        }
                        open.push(range.start + 1);
                    } else if !matches!(tag, Tag::Emphasis | Tag::Strong | Tag::Strikethrough) {
                        areas.edges.extend([range.start, range.end]);
                    }
                }
                // The address of a link is all after its words.
                Event::End(TagEnd::Link | TagEnd::Image) => {
                    let words = open.pop().unwrap_or(range.start);
                    areas.skipped.push(words..range.end);
                }
                _ => {}
            }
            let is_words = !matches!(event, Event::Start(_));
            if let Some(last) = open.last_mut().filter(|_| is_words) {
                *last = range.end;
            }
        }
        areas.edges.sort_unstable();
        areas.skipped.sort_by_key(|area| (area.start, area.end));
        areas
    }

    fn end_of_block(&self, at: usize, end: usize) -> usize {
        let next = self.edges.partition_point(|edge| *edge <= at);
        self.edges.get(next).map_or(end, |edge| (*edge).min(end))
    }
}
