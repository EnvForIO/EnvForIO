//! The page with the old and the new words in it, and what changed counted.

use super::lines::paired;
use super::runs::runs;
use super::table;
use super::tokens::{is_edited, pieces, prefix, words};
use super::units::{units, Kind, Unit};
use super::{How, PagePart, Piece, Summary};

#[derive(Default)]
struct Page {
    parts: Vec<PagePart>,
    summary: Summary,
    after_blank: bool, // the last line put on it was empty
}

pub fn compare(old: &str, new: &str) -> (Vec<PagePart>, Summary) {
    let (a, b) = (units(old), units(new));
    let mut page = Page::default();
    for run in runs(&a, &b) {
        if run.is_same {
            for unit in &b[run.new] {
                page.line(vec![piece(How::Same, unit.text)]);
                page.after_blank = unit.is_blank();
            }
            continue;
        }
        let belong = |x: &Unit, y: &Unit| {
            x.kind == y.kind
                && (x.kind != Kind::Line
                    || (prefix(x.text) == prefix(y.text) && is_edited(x.text, y.text)))
        };
        for pair in paired(&a[run.old], &b[run.new], belong) {
            match pair {
                (Some(x), Some(y)) => page.changed(x, y),
                (Some(x), None) => page.whole(How::Removed, x),
                (None, Some(y)) => page.whole(How::Added, y),
                (None, None) => {}
            }
        }
    }
    (page.parts, page.summary)
}

fn piece(how: How, text: &str) -> Piece {
    Piece {
        how,
        text: text.to_string(),
    }
}

impl Page {
    /// Puts a line below the last one.
    fn line(&mut self, line: Vec<Piece>) {
        let is_first = !matches!(self.parts.last(), Some(PagePart::Text { .. }));
        if is_first {
            self.parts.push(PagePart::Text { pieces: Vec::new() });
        }
        let Some(PagePart::Text { pieces }) = self.parts.last_mut() else {
            unreachable!("just added")
        };
        let end = (!is_first).then(|| piece(How::Same, "\n"));
        for next in end.into_iter().chain(line) {
            match pieces.last_mut().filter(|last| last.how == next.how) {
                Some(last) => last.text.push_str(&next.text),
                None => pieces.push(next),
            }
        }
    }

    fn count(&mut self, pieces: &[Piece]) {
        for piece in pieces {
            match piece.how {
                How::Same => {}
                How::Removed => self.summary.words_removed += words(&piece.text),
                How::Added => self.summary.words_added += words(&piece.text),
            }
        }
    }

    /// A line or block that only one of the two has.
    fn whole(&mut self, how: How, unit: &Unit) {
        let is_new = how == How::Added;
        match unit.kind {
            Kind::Line if unit.is_blank() => {
                // Needed between paragraphs, but one is enough.
                if !self.after_blank {
                    self.line(vec![piece(How::Same, "")]);
                }
                self.after_blank = true;
                return;
            }
            Kind::Line => {
                // The marks before it are no words of the line.
                let start = prefix(unit.text);
                let mut line = vec![piece(how, &unit.text[start.len()..])];
                self.count(&line);
                if !start.is_empty() {
                    line.insert(0, piece(How::Same, start));
                }
                self.line(line);
            }
            kind => {
                match kind {
                    Kind::Table if is_new => self.summary.tables_added += 1,
                    Kind::Table => self.summary.tables_removed += 1,
                    Kind::Formula => self.summary.formulas += 1,
                    _ => self.summary.code += 1,
                }
                let text = unit.text.to_string();
                self.parts.push(PagePart::Block { how, text });
            }
        }
        self.after_blank = false;
    }

    /// A line or block that was edited.
    fn changed(&mut self, old: &Unit, new: &Unit) {
        let block = |how, unit: &Unit| PagePart::Block {
            how,
            text: unit.text.to_string(),
        };
        match new.kind {
            Kind::Line => {
                let both = pieces(old.text, new.text);
                self.count(&both);
                self.line(both);
            }
            Kind::Table => {
                let part = table::compare(old.text, new.text, &mut self.summary);
                self.parts.push(part);
            }
            kind => {
                match kind {
                    Kind::Formula => self.summary.formulas += 1,
                    _ => self.summary.code += 1,
                }
                self.parts.push(block(How::Removed, old));
                self.parts.push(block(How::Added, new));
            }
        }
        self.after_blank = false;
    }
}
