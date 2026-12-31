//! A note as LaTeX, written by EnvForIO itself: a small article, or only its
//! text to paste into a paper.
//!
//! - `acting.rs`   LaTeX that reads or writes files
//! - `signs.rs`    text, so that every sign prints
//! - `math.rs`     formulas; `defining.rs` commands of the note for them
//! - `needs.rs`    packages and fonts
//! - `writer.rs`   goes through the note; `blocks.rs` paragraphs, headings,
//!   lists and code
//! - `footnotes.rs`, `pictures.rs`, `diagrams.rs`
//! - `inline.rs`   what is within a line; `citing.rs` citations in it
//! - `table.rs`    tables
//! - `document.rs` what is around the text
//!
//! LaTeX in the note goes through as it is when it is complete; HTML does
//! not. Whatever the note has in it, every bracket and environment in the
//! result is closed (`tests.rs` tries at random).

mod acting;
mod blocks;
mod citing;
mod defining;
mod diagrams;
mod document;
mod footnotes;
mod inline;
mod math;
mod needs;
mod pictures;
mod signs;
mod table;
mod writer;

use std::cell::RefCell;

pub use self::diagrams::Diagram;
use super::differences::{Difference, DifferenceKind, Differences};
use super::papers::Papers;
use super::source::Source;
use needs::Needs;
use writer::Writer;

/// Where a picture of the note is.
#[derive(Debug, Clone, PartialEq)]
pub enum Picture {
    /// Never loaded: its server would learn who reads the note.
    Web,
    Missing,
    /// How the exported file has to write it.
    At(String),
}

pub struct Asked<'a> {
    /// The name of the note, its title when it has no other.
    pub name: &'a str,
    /// A document of its own, or only the text.
    pub is_whole: bool,
    /// The file with its papers, without ".bib". None when there is none.
    pub bib: Option<&'a str>,
    /// The key to write for a key of the note.
    pub papers: &'a Papers,
    pub picture: &'a dyn Fn(&str) -> Picture,
    /// The drawing of a diagram with this source. None when there is none.
    pub diagram: &'a dyn Fn(&str) -> Option<Diagram>,
}

#[derive(Debug)]
pub struct Latex {
    pub tex: String,
    pub differences: Vec<Difference>,
    /// Only XeLaTeX has the signs that are in it.
    pub needs_xelatex: bool,
}

pub fn latex(note: &str, asked: &Asked) -> Latex {
    let note = &note.replace("\r\n", "\n");
    let mut differences = Differences::default();
    let source = Source::read(note, &mut differences);
    let mut needs = Needs::default();
    let mut writer = Writer::new(&source, asked, &mut needs, &mut differences);
    let title = writer.own_title();
    let text = writer.all();
    let tex = document::document(&source, title, text, asked, &mut needs);
    let needs_xelatex = needs.xelatex();
    for c in &needs.odd {
        let at = note.find(*c);
        let end = at.map_or(0, |at| at + c.len_utf8());
        let sign = c.to_string();
        differences.add(DifferenceKind::OddSigns, &sign, at.unwrap_or(0), end);
    }
    for command in &needs.acting {
        let at = acting::place(note, command);
        differences.add(DifferenceKind::FileCommands, command, at.start, at.end);
    }
    Latex {
        tex,
        differences: differences.listed(note),
        needs_xelatex,
    }
}

/// The sources of the diagrams that the LaTeX of `note` has, each once.
pub fn diagrams(note: &str) -> Vec<String> {
    let found = RefCell::new(Vec::new());
    let asked = Asked {
        name: "",
        is_whole: false,
        bib: None,
        papers: &Papers::default(),
        picture: &|_| Picture::Missing,
        diagram: &|source| {
            let mut found = found.borrow_mut();
            if !found.iter().any(|known| known == source) {
                found.push(source.to_string());
            }
            None
        },
    };
    latex(note, &asked);
    found.into_inner()
}

/// One line of Markdown, such as a title from the properties of a note.
fn line(text: &str, needs: &mut Needs) -> String {
    let mut nothing = Differences::default(); // the text itself says it
    let source = Source::read(text, &mut nothing);
    let asked = Asked {
        name: "",
        is_whole: false,
        bib: None,
        papers: &Papers::default(),
        picture: &|_| Picture::Missing,
        diagram: &|_| None,
    };
    let mut writer = Writer::new(&source, &asked, needs, &mut nothing);
    writer.one_line()
}

#[cfg(test)]
mod tests;
