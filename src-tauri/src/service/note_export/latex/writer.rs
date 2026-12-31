//! Goes through the note from top to bottom, block by block (`blocks.rs`). What the
//! parser gives is read into a list first, as a footnote's text is needed
//! before it comes.

use std::ops::Range;

use pulldown_cmark::{Event, HeadingLevel, Parser, Tag, TagEnd};

use super::diagrams::on_one_line;
use super::footnotes::Footnotes;
use super::needs::Needs;
use super::signs::Quotes;
use super::Asked;
use crate::service::note_export::differences::{DifferenceKind, Differences};
use crate::service::note_export::source::{options, Named, Source};

pub struct Writer<'a> {
    pub source: &'a Source,
    pub asked: &'a Asked<'a>,
    pub needs: &'a mut Needs,
    pub differences: &'a mut Differences,
    pub events: Vec<(Event<'a>, Range<usize>)>,
    pub at: usize, // in `events`
    /// Where the text that is written now is.
    pub here: Range<usize>,
    pub quotes: Quotes,

    /// Where only words may stand: in a heading, a cell, bold text.
    pub in_line: usize,
    pub in_cell: bool,
    pub in_strike: usize,
    pub in_footnote: bool,
    /// Open lists with dots, with numbers, and all with quotes.
    pub bullets: usize,
    pub numbers: usize,
    pub deep: usize,

    /// The highest level of heading that is used.
    pub top_level: usize,
    equations: Vec<Named>,
    /// Commands defined in what is written now, as LaTeX, and all so far.
    pub definitions: Vec<String>,
    pub defined: Vec<String>,
    /// Those that mean something else from here on: for each formula by
    /// itself, and after the block for all.
    pub changed: Vec<(String, String)>,
    pub bodies: String,
    nesting: usize, // of `blocks`
    pub footnotes: Footnotes,
}

pub fn is_block(tag: &Tag) -> bool {
    !matches!(
        tag,
        Tag::Emphasis
            | Tag::Strong
            | Tag::Strikethrough
            | Tag::Superscript
            | Tag::Subscript
            | Tag::Link { .. }
            | Tag::Image { .. }
    )
}

const fn level(level: HeadingLevel) -> usize {
    level as usize
}

/// What the parser says, with text that it cut into pieces in one.
fn events(source: &Source) -> Vec<(Event<'_>, Range<usize>)> {
    let mut all: Vec<(Event, Range<usize>)> = Vec::new();
    for (event, range) in Parser::new_ext(&source.text, options()).into_offset_iter() {
        match (&event, all.last_mut()) {
            (Event::Text(more), Some((Event::Text(text), whole))) => {
                *text = format!("{text}{more}").into();
                whole.end = range.end;
            }
            _ => all.push((event, range)),
        }
    }
    all
}

impl<'a> Writer<'a> {
    pub fn new(
        source: &'a Source,
        asked: &'a Asked<'a>,
        needs: &'a mut Needs,
        differences: &'a mut Differences,
    ) -> Self {
        let events = events(source);
        let footnotes = Footnotes::of(&events);
        let mut writer = Self {
            source,
            asked,
            needs,
            differences,
            events,
            at: 0,
            here: 0..0,
            quotes: Quotes::default(),
            in_line: 0,
            in_cell: false,
            in_strike: 0,
            in_footnote: false,
            bullets: 0,
            numbers: 0,
            deep: 0,
            top_level: 1,
            equations: source.equations().to_vec(),
            definitions: Vec::new(),
            defined: Vec::new(),
            changed: Vec::new(),
            bodies: String::new(),
            nesting: 0,
            footnotes,
        };
        writer.find_top_level();
        writer
    }

    pub fn peek(&self) -> Option<&(Event<'a>, Range<usize>)> {
        self.events.get(self.at)
    }

    pub fn next(&mut self) -> Option<(Event<'a>, Range<usize>)> {
        let next = self.events.get(self.at).cloned();
        self.at += 1;
        next
    }

    pub fn tell(&mut self, kind: DifferenceKind, word: &str, range: &Range<usize>) {
        let range = self.source.in_note(range);
        self.differences.add(kind, word, range.start, range.end);
    }

    pub fn differences_len(&self) -> usize {
        self.differences.len()
    }

    pub fn forget_since(&mut self, len: usize) {
        self.differences.truncate(len);
    }

    /// The name of an equation as LaTeX can read it; None when there is none.
    pub fn equation(&self, label: &str) -> Option<String> {
        let at = self
            .equations
            .iter()
            .position(|known| known.label == label)?;
        if self.equations[at].is_latex {
            return Some(label.to_string());
        }
        let is_easy = |c: char| c.is_ascii_alphanumeric() || ":_-.+/".contains(c);
        Some(match label.chars().all(is_easy) {
            true => label.to_string(),
            false => format!("eq:no-{}", at + 1),
        })
    }

    // -----------------------------------------------------------------------
    // The whole text

    fn find_top_level(&mut self) {
        let levels = self.events[self.at..].iter().filter_map(|(event, _)| {
            let Event::Start(Tag::Heading { level: l, .. }) = event else {
                return None;
            };
            Some(level(*l))
        });
        self.top_level = levels.min().unwrap_or(1);
    }

    /// The heading that the note begins with, when it is the only one of its
    /// level and above all others: the title, and no part of the text.
    pub fn own_title(&mut self) -> Option<String> {
        if matches!(self.peek(), Some((Event::Start(Tag::MetadataBlock(_)), _))) {
            while !matches!(self.next()?.0, Event::End(TagEnd::MetadataBlock(_))) {}
        }
        let Some((Event::Start(Tag::Heading { level: first, .. }), _)) = self.peek() else {
            return None;
        };
        let first = level(*first);
        let mut others = self.events[self.at + 1..].iter();
        let is_above = |(event, _): &(Event, _)| !matches!(event, Event::Start(Tag::Heading { level: l, .. }) if level(*l) <= first);
        if first > 1 || !others.all(is_above) {
            return None;
        }
        self.next();
        self.in_line += 1;
        let title = self.inlines();
        self.in_line -= 1;
        self.next();
        self.find_top_level();
        Some(title).filter(|title| !title.is_empty())
    }

    pub fn all(&mut self) -> String {
        let text = self.blocks();
        let mut lost: Vec<_> = self.footnotes.texts.iter().collect();
        lost.retain(|(name, _)| !self.footnotes.uses.contains_key(*name));
        let lost: Vec<_> = lost
            .into_iter()
            .map(|(name, at)| (name.clone(), self.events[*at - 1].1.clone()))
            .collect();
        for (name, range) in lost {
            self.tell(DifferenceKind::LostFootnotes, &name, &range);
        }
        text
    }

    /// Everything as words on one line.
    pub fn one_line(&mut self) -> String {
        self.in_line += 1;
        let mut words: Vec<String> = Vec::new();
        while self.peek().is_some() {
            let start = self.at;
            words.push(self.inlines());
            if self.at == start {
                self.next(); // the start or the end of a block
            }
        }
        words.retain(|part| !part.is_empty());
        on_one_line(&words.join(" "))
    }

    /// The blocks up to the end of what they are in.
    pub fn blocks(&mut self) -> String {
        self.nesting += 1;
        let mut out = String::new();
        while let Some((event, _)) = self.peek() {
            if matches!(event, Event::End(_)) {
                break;
            }
            let start = self.at;
            let block = self.block();
            debug_assert!(self.at > start, "a block takes at least one event");
            // A list or quote would keep them to itself.
            if self.nesting == 1 && !self.definitions.is_empty() {
                if !out.is_empty() {
                    out.push_str("\n\n");
                }
                out.push_str(&std::mem::take(&mut self.definitions).join("\n"));
            }
            let after = match self.nesting {
                1 => std::mem::take(&mut self.changed),
                _ => Vec::new(),
            };
            let after: Vec<_> = after.into_iter().map(|(_, tex)| tex).collect();
            if block.is_empty() {
                if !after.is_empty() {
                    out.push_str(if out.is_empty() { "" } else { "\n\n" });
                    out.push_str(&after.join("\n"));
                }
                continue;
            }
            if !out.is_empty() {
                // An empty line before a formula only makes a hole there.
                let is_formula = [
                    "\\[",
                    "\\begin{equation}",
                    "\\begin{align",
                    "\\begin{gather",
                    "\\begin{flalign",
                    "\\begin{multline",
                    "\\begin{eqnarray",
                    "\\begin{subequations}",
                ]
                .iter()
                .any(|start| block.starts_with(start));
                out.push_str(if is_formula { "\n" } else { "\n\n" });
            }
            out.push_str(&block);
            if !after.is_empty() {
                out.push_str("\n\n");
                out.push_str(&after.join("\n"));
            }
        }
        self.nesting -= 1;
        out
    }

    fn block(&mut self) -> String {
        self.quotes = Quotes::default();
        let Some((event, range)) = self.peek().cloned() else {
            return String::new();
        };
        let tag = match event {
            Event::Start(tag) if is_block(&tag) => tag,
            Event::Rule => {
                self.next();
                return "\\begin{center}\n\\rule{0.5\\linewidth}{0.5pt}\n\\end{center}".into();
            }
            Event::Html(html) => {
                self.next();
                self.html_block(&html, &range);
                return String::new();
            }
            // The words of an item without empty lines, right in it.
            _ => return self.paragraph(),
        };
        self.next();
        let tex = match tag {
            Tag::Paragraph => match self.figure() {
                Some(figure) => return figure, // took the end along
                None => self.paragraph(),
            },
            Tag::Heading { level: l, .. } => self.heading(level(l)),
            Tag::BlockQuote(_) => self.quote(),
            Tag::CodeBlock(kind) => self.code(&kind, &range),
            Tag::HtmlBlock => {
                let mut html = String::new();
                while let Some((Event::Html(more) | Event::Text(more), _)) = self.peek() {
                    html += more;
                    self.next();
                }
                self.html_block(&html, &range);
                String::new()
            }
            Tag::List(first) => self.list(first),
            Tag::Table(alignments) => return self.table(&alignments),
            Tag::FootnoteDefinition(_) | Tag::MetadataBlock(_) => {
                self.skip();
                return String::new();
            }
            _ => self.blocks(),
        };
        self.next(); // its end
        tex
    }

    /// Past the end of what has begun.
    fn skip(&mut self) {
        let mut depth = 1;
        while depth > 0 {
            match self.next() {
                Some((Event::Start(_), _)) => depth += 1,
                Some((Event::End(_), _)) => depth -= 1,
                Some(_) => {}
                None => return,
            }
        }
    }

    fn html_block(&mut self, html: &str, range: &Range<usize>) {
        let html = html.trim();
        if !html.is_empty() && !(html.starts_with("<!--") && html.ends_with("-->")) {
            let first = html.lines().next().unwrap_or_default();
            self.tell(DifferenceKind::Html, first, range);
        }
    }
}
