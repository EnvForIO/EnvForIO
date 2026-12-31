//! A note as a file for others: LaTeX or Markdown, with the papers it cites
//! in a .bib beside it. EnvForIO writes both itself.
//!
//! - `source/`         what is in a note: Markdown, and what goes beyond it
//! - `latex/`          the LaTeX writer; `tex.rs` LaTeX as text
//! - `markdown.rs`     the copy as Markdown
//! - `differences.rs`  what will be different, counted while it is made
//! - `papers.rs`        the papers it cites
//! - `drawings.rs`     diagrams as pictures beside the LaTeX
//! - `target.rs`       writing the files: all, or none
//! - `choices.rs`      what was chosen the last time
//!
//! The note itself is only read. Looking and exporting make the same file,
//! so what the dialog says is what one gets.

pub mod choices;
mod differences;
mod drawings;
mod latex;
mod markdown;
pub mod papers;
mod source;
mod target;
mod tex;

use std::cell::RefCell;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use specta::Type;

use self::differences::{Difference, DifferenceKind};
pub use self::drawings::DrawnDiagram;
use self::drawings::Names;
pub use self::latex::diagrams;
use self::latex::{Asked, Diagram, Picture};
use self::papers::Papers;
use crate::errors::{AppError, AppResult};
use crate::service::notes::Notes;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum ExportFormat {
    #[default]
    Latex,
    Markdown,
}

impl ExportFormat {
    fn extension(self) -> &'static str {
        match self {
            Self::Latex => "tex",
            Self::Markdown => "md",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExportChoices {
    pub format: ExportFormat,
    /// LaTeX: a document of its own, not only the text to paste.
    pub is_whole: bool,
    /// The whole path of the file, without its extension.
    pub to: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExportFile {
    pub name: String,
    /// It takes the place of one that is there.
    pub replaces: bool,
}

/// What an export would write.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExportPreview {
    pub folder: String,
    /// The note's own first, then the .bib when it cites papers.
    pub files: Vec<ExportFile>,
    /// The names of its diagrams, as pictures. They replace only those of an
    /// earlier export.
    pub pictures: Vec<String>,
    pub differences: Vec<Difference>,
    pub needs_xelatex: bool,
}

/// An export before it is written.
struct Made {
    text: String,
    pictures: Vec<(PathBuf, usize)>, // which of the drawings goes where
    differences: Vec<Difference>,
    needs_xelatex: bool,
}

/// The note at `path`, which has `text` in the editor. Must not be called
/// while holding the database (see `service::notes`).
fn make(
    notes: &Notes,
    path: &str,
    text: &str,
    choices: &ExportChoices,
    papers: &Papers,
    drawings: &[DrawnDiagram],
) -> AppResult<Made> {
    let to = Path::new(&choices.to);
    let folder = to.parent().ok_or_else(|| AppError::fault("no folder"))?;
    let picture = |written: &str| {
        let is_web = |start: &str| written.to_ascii_lowercase().starts_with(start);
        if ["http:", "https:", "//", "data:"].into_iter().any(is_web) {
            return Picture::Web;
        }
        match notes.picture_file(path, written) {
            Some(file) => Picture::At(target::way_to(folder, &file)),
            None => Picture::Missing,
        }
    };
    if choices.format == ExportFormat::Markdown {
        let made = markdown::markdown(text, papers, &picture);
        return Ok(Made {
            text: made.text,
            pictures: Vec::new(),
            differences: made.differences,
            needs_xelatex: false,
        });
    }
    let bib = target::bib_name(&name_of(to));
    let tex = tex_name(to);
    let names = RefCell::new(Names {
        folder,
        name: &bib,
        tex: &tex,
        last: 0,
    });
    let pictures: RefCell<Vec<(PathBuf, usize)>> = RefCell::default();
    let diagram = |source: &str| {
        let at = drawings.iter().position(|d| d.source == source)?;
        let DrawnDiagram { width, height, .. } = drawings[at];
        let mut pictures = pictures.borrow_mut();
        let known = pictures.iter().find(|(_, of)| *of == at);
        let file = match known {
            Some((path, _)) => name_of(path),
            None => {
                let path = names.borrow_mut().next()?;
                pictures.push((path, at));
                name_of(&pictures.last()?.0)
            }
        };
        Some(Diagram {
            file,
            width,
            height,
        })
    };
    let made = latex::latex(
        text,
        &Asked {
            name: crate::domain::notes::note_name(path),
            is_whole: choices.is_whole,
            bib: (!papers.list.found.is_empty()).then_some(&*bib),
            papers,
            picture: &picture,
            diagram: &diagram,
        },
    );
    Ok(Made {
        text: made.tex,
        pictures: pictures.take(),
        differences: made.differences,
        needs_xelatex: made.needs_xelatex,
    })
}

fn name_of(path: &Path) -> String {
    let name = path.file_name().unwrap_or_default();
    name.to_string_lossy().into_owned()
}

fn tex_name(to: &Path) -> String {
    format!("{}.{}", name_of(to), ExportFormat::Latex.extension())
}

/// The note's file and its .bib.
fn files(choices: &ExportChoices) -> (PathBuf, PathBuf) {
    let to = Path::new(&choices.to);
    // Not `with_extension`: "v1.2" has a dot of its own.
    let name = name_of(to);
    let file = format!("{name}.{}", choices.format.extension());
    let bib = format!("{}.bib", target::bib_name(&name));
    (to.with_file_name(file), to.with_file_name(bib))
}

/// What exporting would do, without writing anything. `papers` are those of
/// `papers::keys(text)`, `drawings` those of `diagrams(text)` that could be made.
pub fn preview(
    notes: &Notes,
    path: &str,
    text: &str,
    choices: &ExportChoices,
    papers: &Papers,
    drawings: &[DrawnDiagram],
) -> AppResult<ExportPreview> {
    let made = make(notes, path, text, choices, papers, drawings)?;
    let papers = &papers.list;
    let mut differences = made.differences;
    if !papers.missing.is_empty() {
        let first = &papers.missing[0];
        let missing = Difference {
            kind: DifferenceKind::MissingPapers,
            count: papers.missing.len() as u32,
            words: papers.missing.iter().take(5).cloned().collect(),
            place: differences::place_of_key(text, first),
        };
        let first = differences.first().map(|d| d.kind);
        let at = usize::from(first == Some(DifferenceKind::FileCommands));
        differences.insert(at, missing);
    }
    let (file, bib) = files(choices);
    let mut all = vec![&file];
    if !papers.found.is_empty() {
        all.push(&bib);
    }
    let all = all.into_iter().map(|file| ExportFile {
        name: name_of(file),
        replaces: file.exists(),
    });
    Ok(ExportPreview {
        folder: file
            .parent()
            .unwrap_or(&file)
            .to_string_lossy()
            .into_owned(),
        files: all.collect(),
        pictures: made
            .pictures
            .iter()
            .map(|(path, _)| name_of(path))
            .collect(),
        differences,
        needs_xelatex: made.needs_xelatex,
    })
}

/// Writes the files and returns their paths, the note's own first.
pub fn export(
    notes: &Notes,
    path: &str,
    text: &str,
    choices: &ExportChoices,
    papers: &Papers,
    drawings: &[DrawnDiagram],
) -> AppResult<Vec<String>> {
    let made = make(notes, path, text, choices, papers, drawings)?;
    let papers = &papers.list;
    let (file, bib) = files(choices);
    if notes.is_note_file(&file) {
        return Err(AppError::refused("error.noteExport.isNote").with("file", name_of(&file)));
    }
    let tex = tex_name(Path::new(&choices.to));
    let mut all = Vec::new();
    for (path, of) in made.pictures.into_iter().rev() {
        all.push((path, drawings::bytes(&drawings[of], &tex)?));
    }
    let pictures: Vec<PathBuf> = all.iter().map(|(path, _)| path.clone()).collect();
    if !papers.found.is_empty() {
        all.push((bib, papers.bibtex.clone().into_bytes()));
    }
    all.push((file, made.text.into_bytes()));
    // The other names are the user's choice, and the dialog says what is there.
    target::write_all(&all, |path, old| {
        !pictures.iter().any(|picture| picture == path) || drawings::is_ours(old, &tex)
    })?;
    let paths = all.iter().rev();
    Ok(paths
        .map(|(path, _)| path.to_string_lossy().into_owned())
        .collect())
}

#[cfg(test)]
mod tests;
