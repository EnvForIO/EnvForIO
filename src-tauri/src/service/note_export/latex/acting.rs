//! LaTeX that does more than print: it reads or writes files, or starts a
//! program, when someone makes the PDF. It goes through like all LaTeX of a
//! note, but the dialog names it: the note may be someone else's.

use std::ops::Range;

use pulldown_cmark::{CodeBlockKind, Event, Parser, Tag};

use crate::service::note_export::source::options;
use crate::service::note_export::tex;

const COMMANDS: &[&str] = &[
    "input",
    "include",
    "includeonly",
    "InputIfFileExists",
    "IfFileExists",
    "import",
    "subimport",
    "includefrom",
    "subincludefrom",
    "subfile",
    "openin",
    "openout",
    "newread",
    "newwrite",
    "read",
    "readline",
    "write",
    "ShellEscape",
    "directlua",
    "latelua",
    "luaexec",
    "luadirect",
    "special",
    "pdffiledump",
    "pdfliteral",
    "pdfcatalog",
    "pdfobj",
    "XeTeXpicfile",
    "XeTeXpdffile",
    "includepdf",
    "includesvg",
    "lstinputlisting",
    "inputminted",
    "verbatiminput",
    "verbatimtabinput",
    "VerbatimInput",
    "VerbatimOut",
    "attachfile",
    "embedfile",
    "movie",
    "media",
    "csvreader",
    "csvautotabular",
    "scantokens",
    "bibliography",
    "addbibresource",
    "externaldocument",
    "tempfile",
    "usepackage",
    "RequirePackage",
];

const ENVIRONMENTS: &[&str] = &[
    "filecontents",
    "VerbatimOut",
    "verbatimwrite",
    "luacode",
    "asy",
];

/// Links that open a file or a program of the reader.
const LINKS: &[&str] = &["run:", "file:"];

/// What of this is in `tex`, as it is written there.
pub fn acting(tex: &str) -> Vec<String> {
    let mut found = Vec::new();
    for (at, _) in tex.match_indices('\\') {
        let rest = &tex[at..];
        let Some(name) = tex::command(rest) else {
            continue;
        };
        if COMMANDS.contains(&name) {
            found.push(format!("\\{name}"));
        }
        let inner = tex::braced(&rest[1 + name.len()..]);
        if name == "begin" {
            let plain = inner.map(|name| name.trim_end_matches('*'));
            let known = plain.filter(|name| ENVIRONMENTS.contains(name));
            found.extend(known.map(str::to_string));
        }
    }
    // Wherever it stands: \href[opt]{run:...}, or a command made from it.
    let small = tex.to_ascii_lowercase();
    for link in LINKS {
        let mut places = small.match_indices(link);
        let is_begin = |at: usize| small[..at].trim_end().ends_with('{');
        if places.any(|(at, _)| is_begin(at)) && small.contains("\\href") {
            found.push(link.to_string());
        }
    }
    found
}

/// Where `command` acts first: not where a text or code only names it.
pub fn place(note: &str, command: &str) -> Range<usize> {
    let mut code: Vec<Range<usize>> = Vec::new();
    for (event, range) in Parser::new_ext(note, options()).into_offset_iter() {
        match event {
            Event::Start(Tag::CodeBlock(CodeBlockKind::Fenced(name)))
                if matches!(name.trim(), "{=latex}" | "{=tex}") => {}
            Event::Code(_) | Event::Start(Tag::CodeBlock(_)) => code.push(range),
            _ => {}
        }
    }
    let is_one = |at: &usize| {
        let goes_on = |c: char| c.is_ascii_alphabetic() && command.starts_with('\\');
        !note[at + command.len()..].starts_with(goes_on)
            && !code.iter().any(|area| area.contains(at))
    };
    let mut all = note.match_indices(command).map(|(at, _)| at);
    let at = all.find(is_one).unwrap_or(0);
    at..at + command.len().min(note.len() - at)
}
