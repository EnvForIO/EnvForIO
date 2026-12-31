//! Paragraphs, headings, quotes, lists and code.

use std::ops::Range;

use pulldown_cmark::{CodeBlockKind, Event, Tag};

use super::diagrams::{is_diagram, on_one_line};
use super::needs::Package;
use super::signs;
use super::writer::Writer;
use crate::service::note_export::tex;

/// LaTeX stops at a fifth list in a list, and at a seventh of all kinds.
const MOST_ALIKE: usize = 4;
const MOST_DEEP: usize = 6;

const HEADINGS: [&str; 6] = [
    "section",
    "subsection",
    "subsubsection",
    "paragraph",
    "subparagraph",
    "subparagraph",
];

impl Writer<'_> {
    /// Its words; what is held back of a formula alone stands by itself.
    pub fn paragraph(&mut self) -> String {
        let start = self.at;
        let tex = self.inlines();
        if self.at == start {
            self.next(); // nothing that is known: never stand still
        }
        tex
    }

    pub fn heading(&mut self, level: usize) -> String {
        let start = self.at;
        self.in_line += 1;
        let words = on_one_line(&self.inlines());
        self.in_line -= 1;
        let command = HEADINGS[(level - self.top_level.min(level)).min(5)];
        if words.is_empty() {
            return words;
        }
        // A footnote would come again in the table of contents.
        let end = self.at;
        let has_footnote = |(event, _): &(Event, _)| matches!(event, Event::FootnoteReference(_));
        if !self.events[start..end].iter().any(has_footnote) {
            return format!("\\{command}{{{words}}}");
        }
        let mut short = String::new();
        for n in start..end {
            if let (Event::Text(text) | Event::Code(text), _) = &self.events[n] {
                let plain = self.source.plain(text);
                self.text(&mut short, &plain);
            }
        }
        format!("\\{command}[{{{short}}}]{{{words}}}")
    }

    pub fn quote(&mut self) -> String {
        if self.deep >= MOST_DEEP {
            return self.blocks();
        }
        self.deep += 1;
        let text = self.blocks();
        self.deep -= 1;
        match text.is_empty() {
            true => text,
            false => format!("\\begin{{quote}}\n{text}\n\\end{{quote}}"),
        }
    }

    pub fn list(&mut self, first: Option<u64>) -> String {
        let (name, open) = match first {
            Some(_) => ("enumerate", &mut self.numbers),
            None => ("itemize", &mut self.bullets),
        };
        *open += 1;
        let alike = *open;
        self.deep += 1;
        let fits = alike <= MOST_ALIKE && self.deep <= MOST_DEEP;
        let mut items: Vec<String> = Vec::new();
        while let Some((Event::Start(Tag::Item), _)) = self.peek() {
            self.next();
            let mut mark = String::new();
            if let Some((Event::TaskListMarker(is_done), _)) = self.peek().cloned() {
                self.next();
                self.needs.package(Package::Amssymb);
                mark = format!("[$\\{}$]", if is_done { "boxtimes" } else { "square" });
            }
            let text = self.blocks();
            self.next();
            items.push(match fits {
                true => {
                    // Else a bracket would be the sign of the item.
                    let guard = if mark.is_empty() && text.starts_with('[') {
                        "{}"
                    } else {
                        ""
                    };
                    format!("\\item{mark} {guard}{text}").trim_end().to_string()
                }
                // Too deep for LaTeX: as paragraphs, still in their order.
                false => match (first, mark.is_empty()) {
                    (_, false) => format!("{} {text}", mark.trim_matches(['[', ']'])),
                    (Some(first), _) => format!("{}. {text}", first + items.len() as u64),
                    (None, _) => format!("\\textbullet{{}} {text}"),
                },
            });
        }
        self.deep -= 1;
        match first {
            Some(_) => self.numbers -= 1,
            None => self.bullets -= 1,
        }
        if !fits || items.is_empty() {
            return items.join("\n\n");
        }
        let start = match first {
            Some(first) if first != 1 => {
                let counter = ["enumi", "enumii", "enumiii", "enumiv"][alike - 1];
                format!("\\setcounter{{{counter}}}{{{}}}\n", first as i64 - 1)
            }
            _ => String::new(),
        };
        format!(
            "\\begin{{{name}}}\n{start}{}\n\\end{{{name}}}",
            items.join("\n")
        )
    }

    pub fn code(&mut self, kind: &CodeBlockKind, range: &Range<usize>) -> String {
        let mut code = String::new();
        while let Some((Event::Text(text), _)) = self.peek() {
            code += text;
            self.next();
        }
        let name = match kind {
            CodeBlockKind::Fenced(name) => name.trim(),
            CodeBlockKind::Indented => "",
        };
        // Pandoc's way to say that this is LaTeX.
        if matches!(name, "{=latex}" | "{=tex}") && tex::is_whole(&code) {
            self.needs.latex(&code);
            signs::see(&code, self.needs);
            return code.trim().to_string();
        }
        if is_diagram(name) {
            if let Some(picture) = self.diagram(code.trim_end_matches('\n'), range) {
                return picture;
            }
        }
        let code = signs::verbatim(code.trim_end_matches('\n'), self.needs);
        if !self.in_footnote && !code.contains("\\end{verbatim") {
            return format!("\\begin{{verbatim}}\n{code}\n\\end{{verbatim}}");
        }
        // Where `verbatim` cannot stand: line by line.
        let mut lines = Vec::new();
        for line in code.lines() {
            let mut tex = String::new();
            signs::push_code(&mut tex, line, self.needs);
            let words = tex.trim_start_matches(' ');
            let indent = "~".repeat(tex.len() - words.len());
            lines.push(format!("\\texttt{{{indent}{words}}}"));
        }
        format!("\\noindent {}", lines.join("\\\\\n"))
    }
}
