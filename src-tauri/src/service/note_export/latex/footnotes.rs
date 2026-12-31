//! Footnotes: their text goes where they are first used, as LaTeX wants it.
//! In a table and in struck text it would be lost, so there it waits.

use std::collections::HashMap;
use std::ops::Range;

use pulldown_cmark::{Event, Tag};

use super::inline::Line;
use super::writer::Writer;

#[derive(Default)]
pub struct Footnotes {
    /// Where the text of each begins in the events.
    pub texts: HashMap<String, usize>,
    /// How often each is referred to.
    pub uses: HashMap<String, usize>,
    /// The number each has got, by its first use.
    numbers: HashMap<String, usize>,
    /// Their texts, where they cannot stand yet: LaTeX loses those in a table.
    waiting: Option<Vec<String>>,
}

impl Footnotes {
    pub fn of(events: &[(Event, Range<usize>)]) -> Self {
        let mut footnotes = Self::default();
        for (n, (event, _)) in events.iter().enumerate() {
            match event {
                Event::Start(Tag::FootnoteDefinition(name)) => {
                    footnotes.texts.entry(name.to_string()).or_insert(n + 1);
                }
                Event::FootnoteReference(name) => {
                    *footnotes.uses.entry(name.to_string()).or_default() += 1;
                }
                _ => {}
            }
        }
        footnotes
    }
}

impl Writer<'_> {
    pub fn footnote(&mut self, tex: &mut Line, name: &str) {
        let Some(&start) = self.footnotes.texts.get(name) else {
            return self.text(&mut tex.tex, &format!("[^{name}]"));
        };
        let known = self.footnotes.numbers.len() + 1;
        if let Some(number) = self.footnotes.numbers.get(name) {
            tex.push(&format!("\\textsuperscript{{\\ref{{fn:{number}}}}}"));
            return;
        }
        self.footnotes.numbers.insert(name.to_string(), known);
        // Read its text there, and come back.
        let back = std::mem::replace(&mut self.at, start);
        let was_in = std::mem::replace(&mut self.in_footnote, true);
        let line = std::mem::take(&mut self.in_line);
        let cell = std::mem::take(&mut self.in_cell);
        let strike = std::mem::take(&mut self.in_strike);
        let waiting = self.footnotes.waiting.take();
        let (bullets, numbers) = (self.bullets, self.numbers);
        let quotes = std::mem::take(&mut self.quotes);
        let text = self.blocks();
        self.quotes = quotes;
        (self.bullets, self.numbers) = (bullets, numbers);
        self.footnotes.waiting = waiting;
        self.in_strike = strike;
        self.in_cell = cell;
        self.in_line = line;
        self.in_footnote = was_in;
        self.at = back;

        let is_used_again = self.footnotes.uses.get(name).is_some_and(|uses| *uses > 1);
        let label = match is_used_again {
            true => format!("\\label{{fn:{known}}}"),
            false => String::new(),
        };
        let text = format!("{label}{text}");
        if was_in {
            // One in another: LaTeX would put it nowhere.
            tex.push(&format!(" ({text})"));
        } else if let Some(waiting) = &mut self.footnotes.waiting {
            waiting.push(text);
            tex.push("\\footnotemark{}");
        } else {
            tex.push(&format!("\\footnote{{{text}}}"));
        }
    }

    /// From here on footnotes only leave their number.
    pub fn hold_footnotes(&mut self, holds: bool) -> Option<Vec<String>> {
        match holds && self.footnotes.waiting.is_none() {
            true => self.footnotes.waiting.replace(Vec::new()).or(Some(vec![])),
            false => None,
        }
    }

    /// Their texts, after what could not have them. `held` is what
    /// `hold_footnotes` gave.
    pub fn let_footnotes_go(&mut self, held: Option<Vec<String>>) -> String {
        if held.is_none() {
            return String::new(); // someone around this holds them
        }
        let texts = self.footnotes.waiting.take().unwrap_or_default();
        if texts.is_empty() {
            return String::new();
        }
        let mut out = format!("\\addtocounter{{footnote}}{{-{}}}", texts.len());
        for text in texts {
            out += &format!("\\stepcounter{{footnote}}\\footnotetext{{{text}}}");
        }
        out
    }
}
