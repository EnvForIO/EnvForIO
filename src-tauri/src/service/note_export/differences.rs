//! What an exported file does not have as the note has it, for the dialog to
//! say before anything is written. Counted while the file is made, so it is
//! never a guess.

use serde::Serialize;
use specta::Type;

use crate::domain::notes::links;

const MOST_WORDS: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Type)]
pub enum DifferenceKind {
    /// LaTeX of the note that reads or writes files, or starts programs, when
    /// someone makes the PDF. First, as the note may be someone else's.
    FileCommands,
    /// Links to notes become their words.
    NoteLinks,
    /// Links to ideas, papers, projects and files do too.
    OtherLinks,
    /// Numbers that lead to their run become plain numbers; `words` has them.
    RunLinks,
    /// ==Marked== text loses its mark.
    Marks,
    /// Diagrams that cannot be drawn stay as their code.
    Diagrams,
    /// Large ones, whose words will be small on a page.
    SmallDiagrams,
    Html,
    /// A footnote no text refers to.
    LostFootnotes,
    /// Those at the top of the note, YAML; counted in lines.
    Properties,
    /// A formula with a bracket too many or too few stays as its text.
    BadFormulas,
    /// LaTeX in the note that is not complete.
    BadLatex,
    /// `\def\be{\begin{equation}}`: LaTeX gives a number to what is written
    /// with it, and the editor does not.
    HiddenNumbers,
    WebImages,
    MissingImages,
    /// Of a kind or name LaTeX cannot read.
    OddImages,
    /// Not copied: the file points to them where they are.
    ImagesStay,
    /// Cited, and not in the library.
    MissingPapers,
    MissingEquations,
    /// Signs the usual fonts of LaTeX do not have, such as emoji.
    OddSigns,
}

/// A part of the note's text, counted as the editor does (UTF-16).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct Place {
    pub from: u32,
    pub to: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Difference {
    pub kind: DifferenceKind,
    pub count: u32,
    /// The first few it is about, each once.
    pub words: Vec<String>,
    /// The first of them in the note.
    pub place: Option<Place>,
}

#[derive(Debug, Default)]
pub struct Differences {
    found: Vec<(DifferenceKind, String, usize, usize)>, // with bytes in the note
}

impl Differences {
    pub fn add(&mut self, kind: DifferenceKind, word: &str, from: usize, to: usize) {
        self.found.push((kind, word.trim().to_string(), from, to));
    }

    pub fn len(&self) -> usize {
        self.found.len()
    }

    /// Forgets what was added since there were `len`.
    pub fn truncate(&mut self, len: usize) {
        self.found.truncate(len);
    }

    /// One line for each kind, in the order of the kinds.
    pub fn listed(mut self, note: &str) -> Vec<Difference> {
        self.found.sort_by_key(|(kind, _, from, _)| (*kind, *from));
        let mut all: Vec<Difference> = Vec::new();
        for (kind, word, from, to) in self.found {
            if all.last().is_none_or(|last| last.kind != kind) {
                all.push(Difference {
                    kind,
                    count: 0,
                    words: Vec::new(),
                    place: place(note, from, to),
                });
            }
            let Some(last) = all.last_mut() else { continue };
            last.count += 1;
            let is_new = !word.is_empty() && !last.words.contains(&word);
            if is_new && last.words.len() < MOST_WORDS {
                last.words.push(word);
            }
        }
        all
    }
}

/// Where the note cites `key` first.
pub fn place_of_key(note: &str, key: &str) -> Option<Place> {
    let mut parts = links::cites(note).into_iter().flat_map(|cite| cite.parts);
    let at = parts.find(|part| part.key == key)?.at;
    place(note, at.start, at.end)
}

fn place(note: &str, from: usize, to: usize) -> Option<Place> {
    let units = |end: usize| Some(note.get(..end)?.encode_utf16().count() as u32);
    Some(Place {
        from: units(from)?,
        to: units(to.max(from))?,
    })
}
