//! Citations: `\cite[see][p.~4]{key}`, plain LaTeX that every journal's class
//! has. References to equations get their number from LaTeX.

use super::inline::Line;
use super::signs;
use super::writer::Writer;
use crate::service::note_export::source::{Cited, Part};

impl Writer<'_> {
    pub fn cited(&mut self, line: &mut Line, cited: &Cited) {
        // Papers next to each other with nothing said of them go together.
        let mut together: Vec<&str> = Vec::new();
        let mut parts: Vec<String> = Vec::new();
        for part in &cited.parts {
            let key = self.asked.papers.key(&part.key);
            let is_alone = part.before.is_empty() && part.after.is_empty();
            if part.equation.is_none() && is_easy(key) && is_alone {
                signs::see(key, self.needs);
                if !together.contains(&key) {
                    together.push(key);
                }
                continue;
            }
            parts.extend(cite_all(&mut together));
            parts.push(self.cite(part, cited.in_brackets));
        }
        parts.extend(cite_all(&mut together));
        line.push(&parts.join(", "));
    }

    fn cite(&mut self, cite: &Part, in_brackets: bool) -> String {
        let key = self.asked.papers.key(&cite.key);
        let mut out = String::new();
        if !cite.before.is_empty() {
            self.text(&mut out, &cite.before);
            out.push('~');
        }
        if let Some(label) = &cite.equation {
            if !in_brackets {
                out.push_str("Equation~");
            }
            match self.equation(label) {
                Some(label) => out.push_str(&format!("\\eqref{{{label}}}")),
                None => out.push_str("(?)"),
            }
            if !cite.after.is_empty() {
                out.push_str(", ");
                self.text(&mut out, &cite.after);
            }
            return out;
        }
        if !is_easy(key) {
            // LaTeX could not find it: its name shows what is missing.
            self.text(&mut out, &format!("@{key} {}", cite.after));
            return out.trim_end().to_string();
        }
        signs::see(key, self.needs);
        if cite.after.is_empty() {
            return out + &format!("\\cite{{{}}}", key);
        }
        let mut after = String::new();
        self.text(&mut after, &pages(&cite.after));
        if after.contains(['[', ']']) {
            after = format!("{{{after}}}");
        }
        out + &format!("\\cite[{after}]{{{}}}", key)
    }
}

fn cite_all(keys: &mut Vec<&str>) -> Option<String> {
    let all = std::mem::take(keys);
    (!all.is_empty()).then(|| format!("\\cite{{{}}}", all.join(",")))
}

/// Whether LaTeX can look for it.
fn is_easy(key: &str) -> bool {
    !key.contains(['%', '#', '~', '\\', '{', '}', ',', '"', '^', '$', '&'])
}

/// "pp. 4-6" with a line that is never broken before the number, and the
/// dash of a range.
fn pages(text: &str) -> String {
    let mut out = String::new();
    let mut signs = text.chars().peekable();
    while let Some(c) = signs.next() {
        let is_before_digit = signs.peek().is_some_and(char::is_ascii_digit);
        match c {
            ' ' if is_before_digit && out.ends_with('.') => out.push('\u{a0}'),
            '-' if is_before_digit && out.ends_with(|c: char| c.is_ascii_digit()) => {
                out.push('–');
            }
            c => out.push(c),
        }
    }
    out
}
