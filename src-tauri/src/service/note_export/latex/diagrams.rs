//! Diagrams: a picture that the window has drawn, with the source as a
//! comment before it. One that could not be drawn stays as its code.

use std::ops::Range;

use super::needs::Package;
use super::writer::Writer;
use crate::service::note_export::differences::DifferenceKind;

/// A diagram that is a file beside the LaTeX.
#[derive(Debug, Clone, PartialEq)]
pub struct Diagram {
    pub file: String,
    pub width: u32, // px of CSS, as in the note
    pub height: u32,
}

/// LaTeX counts to 16,383 pt. No page is this wide.
const WIDEST: f64 = 10_000.0;
const PT: f64 = 0.75; // of a px: 14 px are the 10.5 pt of a paper
/// Room on a page of an article, pt; and the part of its height for one.
const PAGE: (f64, f64) = (345.0, 550.0);
const HIGHEST: f64 = 0.8;
/// Of its size; in less the words of a diagram are below 6 pt.
const READABLE: f64 = 0.57;

/// Whether this is the name of a block of code that Mermaid draws. The same
/// rule as in `note-editor/diagrams/widget.ts`.
pub fn is_diagram(name: &str) -> bool {
    let end = |c: char| c.is_whitespace() || c == '{';
    let first = name.split(end).next().unwrap_or_default();
    first.eq_ignore_ascii_case("mermaid")
}

const FROM: &str = "% Drawn from this source, in Mermaid:";
const LINE: &str = "%| ";

/// All of it on one line, as in a heading: without the sources of diagrams in
/// a footnote there, as a comment would take what comes behind it.
pub fn on_one_line(tex: &str) -> String {
    let mut lines: Vec<&str> = Vec::new();
    let mut is_source = false;
    for line in tex.split('\n') {
        // Its own lines only: a "%" of the text has a backslash.
        is_source &= line.starts_with(LINE.trim_end());
        if let Some(before) = line.strip_suffix(FROM) {
            is_source = true;
            lines.extend(Some(before).filter(|before| !before.is_empty()));
        } else if !is_source {
            lines.push(line);
        }
    }
    lines.join(" ")
}

impl Writer<'_> {
    /// None, with the reason told, when there is no drawing of it.
    pub fn diagram(&mut self, source: &str, range: &Range<usize>) -> Option<String> {
        let Some(Diagram {
            file,
            width,
            height,
        }) = (self.asked.diagram)(source)
        else {
            self.tell(DifferenceKind::Diagrams, "", range);
            return None;
        };
        self.needs.package(Package::Graphicx);
        let (wide, high) = (f64::from(width) * PT, f64::from(height) * PT);
        if (PAGE.0 / wide).min(PAGE.1 * HIGHEST / high) < READABLE {
            self.tell(DifferenceKind::SmallDiagrams, "", range);
        }
        let wide = wide.min(WIDEST);
        // LaTeX ends a line at \r, too. The bar keeps other programs from
        // taking a line for a comment that is meant for them.
        let lines = source.trim_end().split(['\n', '\r']);
        let lines: String = lines
            .map(|line| format!("{LINE}{line}").trim_end().to_string() + "\n")
            .collect();
        Some(format!(
            "{FROM}\n{lines}\\begin{{center}}\n\
             \\includegraphics[width=\\ifdim {wide}pt<\\linewidth {wide}pt\\else\\linewidth\\fi,\
             height={HIGHEST}\\textheight,keepaspectratio]{{{file}}}\n\\end{{center}}"
        ))
    }
}
