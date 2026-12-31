//! What is within a line, or a paragraph of them.

use pulldown_cmark::{Event, Tag};

use super::needs::Package;
use super::writer::{is_block, Writer};
use super::{math, signs};
use crate::domain::notes::without_md;
use crate::service::note_export::differences::DifferenceKind;
use crate::service::note_export::source::{Piece, Thing};
use crate::service::note_export::tex;

/// The LaTeX of a paragraph while it is written.
#[derive(Default)]
pub struct Line {
    pub tex: String,
}

impl Line {
    pub fn push(&mut self, tex: &str) {
        self.tex.push_str(tex);
    }

    /// Something that has its lines for itself.
    pub fn push_block(&mut self, tex: &str) {
        self.new_line();
        self.push(tex);
        self.push("\n");
    }

    /// Never an empty line: that would end the paragraph.
    pub fn new_line(&mut self) {
        while self.tex.ends_with(' ') {
            self.tex.pop();
        }
        if !self.tex.is_empty() && !self.tex.ends_with('\n') {
            self.push("\n");
        }
    }

    fn break_line(&mut self) {
        while self.tex.ends_with([' ', '\n']) {
            self.tex.pop();
        }
        let last = self.tex.lines().last().unwrap_or_default();
        if last == "\\]" || last.starts_with("\\end{") {
            return self.push("\n"); // a new line begins there anyway
        }
        match self.tex.is_empty() {
            true => self.push("\\mbox{}\\\\\n"), // else there is no line to end
            false => self.push("\\\\\n"),
        }
    }
}

impl Writer<'_> {
    /// All up to the end of what it is in, or to the next block.
    pub fn inlines(&mut self) -> String {
        let mut line = Line::default();
        while let Some((event, range)) = self.peek() {
            let (event, range) = (event.clone(), range.clone());
            if matches!(event, Event::End(_))
                || matches!(&event, Event::Start(tag) if is_block(tag))
            {
                break;
            }
            if matches!(event, Event::Rule | Event::Html(_)) {
                break;
            }
            self.next();
            match event {
                Event::Text(text) => {
                    self.here = range;
                    self.words(&mut line, &text);
                }
                Event::Code(code) => {
                    let mut tex = String::new();
                    signs::push_code(&mut tex, &self.source.plain(&code), self.needs);
                    line.push(&format!("\\texttt{{{tex}}}"));
                }
                Event::SoftBreak => line.new_line(),
                Event::HardBreak if self.in_line > 0 => line.push(" "),
                Event::HardBreak => line.break_line(),
                Event::InlineHtml(html) => self.html(&mut line, &html, &range),
                Event::FootnoteReference(name) => self.footnote(&mut line, &name),
                Event::Start(tag) => self.span(&mut line, tag, &range),
                _ => {}
            }
        }
        let mut tex = line.tex;
        // Nothing to break any more.
        while let Some(less) = tex.trim_end().strip_suffix("\\\\") {
            let less = less.strip_suffix("\\mbox{}").unwrap_or(less);
            tex = less.to_string();
        }
        tex.trim_end().to_string()
    }

    fn span(&mut self, line: &mut Line, tag: Tag, range: &std::ops::Range<usize>) {
        let command = match &tag {
            Tag::Emphasis => "emph",
            Tag::Strong => "textbf",
            Tag::Strikethrough => "sout",
            Tag::Link { dest_url, .. } => {
                let url = self.source.plain(dest_url);
                let words = self.inside();
                return self.link(line, &url, &words, range);
            }
            Tag::Image { dest_url, .. } => {
                let path = self.source.plain(dest_url);
                let alt = self.plain_inside();
                return self.image(line, &path, &alt, range);
            }
            _ => {
                let words = self.inside();
                return line.push(&words);
            }
        };
        // H~2~O: only two of them strike out.
        if command == "sout" && !self.source.text[range.clone()].starts_with("~~") {
            let words = self.inside();
            return line.push(&format!("\\textasciitilde{{}}{words}\\textasciitilde{{}}"));
        }
        self.in_line += 1;
        let waiting = self.hold_footnotes(command == "sout");
        self.in_strike += usize::from(command == "sout");
        let words = self.inside();
        self.in_strike -= usize::from(command == "sout");
        self.in_line -= 1;
        if command == "sout" {
            self.needs.package(Package::Ulem);
        }
        if !words.is_empty() {
            line.push(&format!("\\{command}{{{words}}}"));
        }
        let notes = self.let_footnotes_go(waiting);
        line.push(&notes);
    }

    /// The words up to the end of the span that has begun.
    fn inside(&mut self) -> String {
        let words = self.inlines();
        self.next(); // its end
        words
    }

    pub fn plain_inside(&mut self) -> String {
        let mut words = String::new();
        let mut depth = 0;
        while let Some((event, _)) = self.next() {
            match event {
                Event::Start(_) => depth += 1,
                Event::End(_) if depth == 0 => break,
                Event::End(_) => depth -= 1,
                Event::Text(text) | Event::Code(text) => words += &self.source.plain(&text),
                Event::SoftBreak | Event::HardBreak => words.push(' '),
                _ => {}
            }
        }
        words
    }

    /// `text` with nothing but words in it.
    pub fn text(&mut self, out: &mut String, text: &str) {
        signs::push_text(out, text, &mut self.quotes, self.needs);
    }

    fn words(&mut self, line: &mut Line, text: &str) {
        let source = self.source;
        for piece in source.pieces(text) {
            match piece {
                Piece::Text(text) if line.tex.is_empty() || line.tex.ends_with('\n') => {
                    self.text(&mut line.tex, text.trim_start());
                }
                Piece::Text(text) => self.text(&mut line.tex, text),
                Piece::Thing(thing) => self.thing(line, thing),
            }
        }
    }

    fn thing(&mut self, line: &mut Line, thing: &Thing) {
        match thing {
            Thing::Formula {
                tex,
                label,
                is_block,
            } => {
                let tex = signs::formula(tex, self.needs);
                if *is_block && self.in_line == 0 {
                    let label = label.as_deref().and_then(|label| self.equation(label));
                    let formula = math::block(&tex, label.as_deref());
                    line.push_block(&self.as_defined_here(&formula, true));
                    return;
                }
                let style = if *is_block { "\\displaystyle " } else { "" };
                let formula = format!("{style}{}", math::inner(&tex));
                line.push(&format!("${}$", self.as_defined_here(&formula, false)));
            }
            Thing::Latex { tex, is_block }
                if tex::is_for_a_block(tex) && (!is_block || self.in_line > 0) =>
            {
                self.text(&mut line.tex, tex);
            }
            Thing::Reference { command, label } => {
                self.needs.latex(&format!("\\{command}"));
                let label = self.equation(label).unwrap_or_else(|| label.clone());
                line.push(&format!("\\{command}{{{label}}}"));
            }
            Thing::Definition(tex) => self.define(tex),
            Thing::Latex { tex, is_block } if *is_block && math::is_formula(tex) => {
                let tex = signs::formula(tex, self.needs);
                match self.in_line {
                    0 => line.push_block(&self.as_defined_here(&tex, true)),
                    _ => line.push(&math::alone(&tex, true).unwrap_or_default()),
                }
            }
            Thing::Latex { tex, is_block } => {
                self.needs.latex(tex);
                signs::see(tex, self.needs);
                if let Some(formula) = math::alone(tex, self.in_line > 0) {
                    self.needs.formula(tex);
                    return line.push(&formula);
                }
                match *is_block && self.in_line == 0 {
                    true => line.push_block(tex),
                    false => line.push(&tex::without_comments(tex)),
                }
                // `\LaTeX is` would lose its space.
                if tex.ends_with(|c: char| c.is_ascii_alphabetic()) && tex.len() < 30 {
                    line.push("{}");
                }
            }
            Thing::Words(words) => self.text(&mut line.tex, words),
            Thing::Image { path, alt } => {
                let here = self.here.clone();
                self.image(line, path, alt, &here);
            }
            Thing::Cited(cited) => match self.in_strike > 0 {
                true => {
                    // ulem cannot strike through a command with brackets.
                    let mut inner = Line::default();
                    self.cited(&mut inner, cited);
                    line.push(&format!("\\mbox{{{}}}", inner.tex));
                }
                false => self.cited(line, cited),
            },
            Thing::Address(address) => {
                let url = match address.contains("://") {
                    true => address.clone(),
                    false => format!("https://{address}"),
                };
                self.address(line, &url, address);
            }
            Thing::Mark => {}
        }
    }

    /// An address that is its own text.
    pub fn address(&mut self, line: &mut Line, url: &str, shown: &str) {
        let is_easy = |c: char| c.is_ascii_alphanumeric() || "-._:/?=&+,;@()!*'".contains(c);
        if url == shown && url.chars().all(is_easy) {
            self.needs.package(Package::Hyperref);
            return line.push(&format!("\\url{{{url}}}"));
        }
        let url = signs::address(url, self.needs);
        let mut words = String::new();
        self.text(&mut words, shown);
        line.push(&format!("\\href{{{url}}}{{{words}}}"));
    }

    fn link(&mut self, line: &mut Line, url: &str, words: &str, range: &std::ops::Range<usize>) {
        let scheme = url.split_once(':').map(|(scheme, _)| scheme.to_lowercase());
        let is_outside = scheme
            .as_deref()
            .is_some_and(|s| matches!(s, "http" | "https" | "mailto" | "doi" | "zotero"));
        if is_outside {
            if self.source.text[range.clone()].starts_with('<') {
                return self.address(line, url, url);
            }
            let url = signs::address(url, self.needs);
            return line.push(&format!("\\href{{{url}}}{{{words}}}"));
        }
        line.push(words);
        // `<me@example.org>`, and headings in the note itself, lose nothing.
        if url.starts_with('#') || self.source.text[range.clone()].starts_with('<') {
            return;
        }
        let path = url.split(['#', '?']).next().unwrap_or(url);
        let is_note = without_md(path).is_some() && scheme.is_none();
        let kind = match is_note {
            true => DifferenceKind::NoteLinks,
            false => DifferenceKind::OtherLinks,
        };
        self.tell(kind, path, range);
    }

    fn html(&mut self, line: &mut Line, html: &str, range: &std::ops::Range<usize>) {
        let tag = html.to_ascii_lowercase();
        if tag.starts_with("<br") {
            match (self.in_cell, self.in_line) {
                (true, _) if line.tex.is_empty() => line.push("\\leavevmode\\newline "),
                (true, _) => line.push("\\newline "),
                (_, 0) => line.break_line(),
                _ => line.push(" "),
            }
        } else if !tag.starts_with("<!--") && !tag.starts_with("</") {
            self.tell(DifferenceKind::Html, html, range);
        }
    }
}
