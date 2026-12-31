//! Pictures: a figure when one has a paragraph for itself. What LaTeX cannot
//! show is named in its place, and the dialog says why.

use std::ops::Range;

use pulldown_cmark::{Event, Tag, TagEnd};

use super::inline::Line;
use super::needs::Package;
use super::signs;
use super::writer::Writer;
use super::Picture;
use crate::service::note_export::differences::DifferenceKind;
use crate::service::note_export::source::{Piece, Thing};

impl Writer<'_> {
    pub fn image(&mut self, line: &mut Line, path: &str, alt: &str, range: &Range<usize>) {
        if let Some(tex) = self.picture(path, range) {
            return line.push(&tex);
        }
        // What is not there is named, so nobody has to search for it.
        let mut words = String::new();
        if !alt.trim().is_empty() {
            self.text(&mut words, alt.trim());
            words.push_str(": ");
        }
        line.push(&words);
        if path.starts_with("http") {
            return self.address(line, path, path);
        }
        let mut name = String::new();
        signs::push_code(&mut name, path, self.needs);
        line.push(&format!("\\texttt{{{name}}}"));
    }

    /// The command that shows it, or None with the reason told.
    pub fn picture(&mut self, path: &str, range: &Range<usize>) -> Option<String> {
        let why = match (self.asked.picture)(path) {
            Picture::Web => DifferenceKind::WebImages,
            Picture::Missing => DifferenceKind::MissingImages,
            Picture::At(at) if is_readable(&at) => {
                self.needs.package(Package::Graphicx);
                self.tell(DifferenceKind::ImagesStay, path, range);
                return Some(format!(
                    "\\includegraphics[width=0.8\\linewidth,height=0.4\\textheight,keepaspectratio]{{{at}}}"
                ));
            }
            Picture::At(_) => DifferenceKind::OddImages,
        };
        self.tell(why, path, range);
        None
    }

    /// Whether what comes next is a paragraph with only a picture in it: that
    /// one becomes a figure, its words the caption.
    pub fn figure(&mut self) -> Option<String> {
        let start = self.at;
        let found = self.lone_picture();
        if found.is_none() {
            self.at = start;
        }
        let (path, alt, range) = found?;
        let Some(tex) = self.picture(&path, &range) else {
            let mut line = Line::default();
            // Told already; only the words are missing.
            let told = self.differences_len();
            self.image(&mut line, &path, &alt, &range);
            self.forget_since(told);
            return Some(line.tex);
        };
        if alt.trim().is_empty() || self.in_footnote {
            return Some(format!("\\begin{{center}}\n{tex}\n\\end{{center}}"));
        }
        let mut caption = String::new();
        self.text(&mut caption, alt.trim());
        Some(format!(
            "\\begin{{figure}}[ht]\n\\centering\n{tex}\n\\caption{{{caption}}}\n\\end{{figure}}"
        ))
    }

    pub fn lone_picture(&mut self) -> Option<(String, String, Range<usize>)> {
        let (event, range) = self.next()?;
        let found = match event {
            Event::Start(Tag::Image { dest_url, .. }) => {
                let path = self.source.plain(&dest_url);
                (path, self.plain_inside(), range)
            }
            Event::Text(text) => {
                let source = self.source;
                match source.pieces(&text)[..] {
                    [Piece::Thing(Thing::Image { path, alt })] => {
                        (path.clone(), alt.clone(), range)
                    }
                    _ => return None,
                }
            }
            _ => return None,
        };
        matches!(self.next(), Some((Event::End(TagEnd::Paragraph), _))).then_some(found)
    }
}

/// Whether LaTeX can show a picture in this file.
fn is_readable(path: &str) -> bool {
    let extension = path.rsplit_once('.').map(|(_, e)| e.to_lowercase());
    let is_known = extension.is_some_and(|e| matches!(&*e, "png" | "jpg" | "jpeg" | "pdf" | "eps"));
    is_known && !path.contains(['%', '#', '{', '}', '\\', '"', '~', '^', '$', '\n'])
}
