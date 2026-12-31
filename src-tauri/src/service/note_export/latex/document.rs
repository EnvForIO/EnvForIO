//! What is around the text: the packages, the title and the papers. Without
//! a document of its own they are comments, to copy what is not there yet.

use serde_yaml_ng::Value;

use super::needs::Needs;
use super::{line, Asked};
use crate::service::note_export::source::Source;

/// The title and names from the properties at the top of a note.
#[derive(Default)]
struct Top {
    title: Option<String>,
    authors: Vec<String>,
    date: Option<String>,
    summary: Option<String>,
}

impl Top {
    fn of(source: &Source) -> Self {
        let yaml = source.top.as_deref().unwrap_or_default();
        let Ok(Value::Mapping(all)) = serde_yaml_ng::from_str(yaml) else {
            return Self::default(); // not every program writes them well
        };
        let get = |name: &str| all.get(name);
        let authors = match get("author").or_else(|| get("authors")) {
            Some(Value::Sequence(all)) => all.iter().filter_map(words).collect(),
            Some(one) => words(one).into_iter().collect(),
            None => Vec::new(),
        };
        Self {
            title: get("title").and_then(words),
            authors,
            date: get("date").and_then(words),
            summary: get("abstract").and_then(words),
        }
    }
}

fn words(value: &Value) -> Option<String> {
    let text = match value {
        Value::String(text) => text.trim().to_string(),
        Value::Number(number) => number.to_string(),
        // `- name: Ada`
        Value::Mapping(all) => return all.get("name").and_then(words),
        _ => return None,
    };
    (!text.is_empty()).then_some(text)
}

/// `title`: the heading that is the title of the note, as LaTeX.
pub fn document(
    source: &Source,
    title: Option<String>,
    text: String,
    asked: &Asked,
    needs: &mut Needs,
) -> String {
    let top = Top::of(source);
    // Signs in it can need a package, so it comes before those.
    let (title, text) = match (top.title.map(|title| line(&title, needs)), title) {
        // A heading that says something else is no title.
        (Some(first), Some(heading)) if first != heading => {
            (first, format!("\\section*{{{heading}}}\n\n{text}"))
        }
        (Some(title), _) | (None, Some(title)) => (title, text),
        (None, None) => (line(&escaped(asked.name), needs), text),
    };
    let authors: Vec<_> = top.authors.iter().map(|name| line(name, needs)).collect();
    let date = top.date.map_or(String::new(), |date| line(&date, needs));
    let summary = top.summary.map(|text| line(&text, needs));

    let mut out: Vec<String> = Vec::new();
    if !asked.is_whole {
        out.push(format!("% {}", title.replace('\n', " ")));
        if needs.xelatex() {
            out.push("% This text needs XeLaTeX.".into());
        }
        out.extend(
            needs
                .lines()
                .iter()
                .map(|line| format!("% {}", line.replace('\n', "\n% "))),
        );
        if let Some(bib) = asked.bib {
            out.push(format!("% The papers are in {bib}.bib"));
        }
        out.push(String::new());
        out.push(text);
        return out.join("\n") + "\n";
    }

    if needs.xelatex() {
        out.push("% !TeX program = xelatex".into());
    }
    out.push("\\documentclass{article}".into());
    out.extend(needs.lines());
    out.push(String::new());
    out.push(format!("\\title{{{title}}}"));
    out.push(format!("\\author{{{}}}", authors.join(" \\and ")));
    out.push(format!("\\date{{{date}}}"));
    out.push("\n\\begin{document}\n\\maketitle\n".into());
    if let Some(summary) = summary {
        out.push(format!(
            "\\begin{{abstract}}\n{summary}\n\\end{{abstract}}\n"
        ));
    }
    out.push(text);
    if let Some(bib) = asked.bib {
        out.push(format!(
            "\n\\bibliographystyle{{plain}}\n\\bibliography{{{bib}}}"
        ));
    }
    out.push("\n\\end{document}".into());
    out.join("\n") + "\n"
}

/// The name of a file is no Markdown.
fn escaped(name: &str) -> String {
    let mut out = String::new();
    for c in name.chars() {
        if c.is_ascii_punctuation() {
            out.push('\\');
        }
        out.push(c);
    }
    out
}
