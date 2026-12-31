//! LaTeX as text: whether a piece of it is complete, so that it can stand in
//! a document without breaking what comes after it.

use crate::domain::notes::formulas::macros::definition_at;

/// Environments whose inside is not LaTeX.
const VERBATIM: &[&str] = &[
    "verbatim",
    "verbatim*",
    "Verbatim",
    "lstlisting",
    "minted",
    "comment",
];

/// What ends a paragraph or a document, or changes how LaTeX reads what
/// follows: never by itself in a note's text.
const NEVER: &[&str] = &[
    "begin",
    "end",
    "verb",
    "lstinline",
    "mintinline",
    "catcode",
    "documentclass",
    "endinput",
    "bye",
    "begingroup",
    "endgroup",
    "bgroup",
    "egroup",
    "csname",
    "endcsname",
    "else",
    "fi",
    "or",
    "loop",
    "repeat",
    "makeatletter",
    "makeatother",
];

/// Commands that stand alone. All others count only with a `{...}`: a
/// `C:\Users` is no command.
const ALONE: &[&str] = &[
    "LaTeX",
    "TeX",
    "newpage",
    "clearpage",
    "pagebreak",
    "linebreak",
    "noindent",
    "smallskip",
    "medskip",
    "bigskip",
    "tableofcontents",
    "appendix",
    "qquad",
    "quad",
    "hfill",
    "vfill",
    "dots",
    "ldots",
];

#[derive(PartialEq)]
enum Open<'a> {
    Brace,
    /// `\[` or `\(`
    Formula(char),
    Environment(&'a str),
}

/// Whether every bracket and environment in `tex` is closed in it, in order,
/// and nothing at its end would take in what follows.
pub fn is_whole(tex: &str) -> bool {
    // "^^69nput" is another way to write "input": nobody could see what it is.
    if tex.contains("^^") {
        return false;
    }
    let mut open: Vec<Open> = Vec::new();
    let mut in_math = false;
    let mut at = 0;
    while let Some(c) = tex[at..].chars().next() {
        let rest = &tex[at..];
        at += c.len_utf8();
        match c {
            '{' => open.push(Open::Brace),
            '}' if open.pop() != Some(Open::Brace) => return false,
            '$' => in_math = !in_math,
            '%' => match rest.find('\n') {
                Some(end) => at += end,
                None => return false, // hides what follows
            },
            '\\' => {
                let Some(name) = command(rest) else {
                    // \{ or \\, which count for nothing; or nothing at all.
                    let Some(sign) = rest[1..].chars().next() else {
                        return false;
                    };
                    at += sign.len_utf8();
                    match sign {
                        '[' | '(' => open.push(Open::Formula(sign)),
                        ']' if open.pop() != Some(Open::Formula('[')) => return false,
                        ')' if open.pop() != Some(Open::Formula('(')) => return false,
                        _ => {}
                    }
                    continue;
                };
                at += name.len();
                match name {
                    "begin" | "end" => {
                        let Some(length) = environment(name, &tex[at..], &mut open) else {
                            return false;
                        };
                        at += length;
                    }
                    "iff" => {}
                    _ if NEVER.contains(&name) || name.starts_with("if") => return false,
                    _ => {}
                }
            }
            _ => {}
        }
    }
    open.is_empty() && !in_math
}

/// Goes on after `\begin` or `\end`: how far, or None when it does not fit.
fn environment<'a>(command: &str, rest: &'a str, open: &mut Vec<Open<'a>>) -> Option<usize> {
    let name = braced(rest)?;
    let length = name.len() + 2;
    if name == "document" {
        return None;
    }
    if command == "end" {
        return (open.pop() == Some(Open::Environment(name))).then_some(length);
    }
    if VERBATIM.contains(&name) {
        let close = format!("\\end{{{name}}}");
        return Some(length + rest[length..].find(&close)? + close.len());
    }
    open.push(Open::Environment(name));
    Some(length)
}

/// Whether it can only stand on lines of its own: code, or what LaTeX moves
/// to another place of the page.
pub fn is_for_a_block(tex: &str) -> bool {
    let mut names =
        VERBATIM
            .iter()
            .chain(&["table", "table*", "figure", "figure*", "subequations"]);
    names.any(|name| tex.contains(&format!("\\begin{{{name}}}")))
}

/// The name of the command `text` begins with, "alpha" of `\alpha x`.
pub fn command(text: &str) -> Option<&str> {
    let name = text.strip_prefix('\\')?;
    let end = name
        .find(|c: char| !c.is_ascii_alphabetic())
        .unwrap_or(name.len());
    (end > 0).then(|| &name[..end])
}

/// "x" of `{x}...`.
pub fn braced(text: &str) -> Option<&str> {
    let inner = text.strip_prefix('{')?;
    let name = &inner[..inner.find('}')?];
    (!name.contains(['{', '\\', '\n', '%'])).then_some(name)
}

/// The end of the bracket `text` begins with, `[...]` or `{...}`.
fn group(text: &str) -> Option<usize> {
    let (open, close) = match text.chars().next()? {
        '{' => ('{', '}'),
        '[' => ('[', ']'),
        _ => return None,
    };
    let mut depth = 0;
    let mut signs = text.char_indices();
    while let Some((at, c)) = signs.next() {
        if c == '\\' {
            signs.next();
        } else if c == open {
            depth += 1;
        } else if c == close {
            depth -= 1;
            if depth == 0 {
                return Some(at + 1);
            }
        }
    }
    None
}

/// The end of the LaTeX command `text` begins with, all its brackets
/// included. None when it is no command, or not complete.
pub fn raw_command(text: &str) -> Option<usize> {
    let name = command(text)?;
    // A `\tag` is only for formulas, and half a definition for nothing.
    let is_definition = name.ends_with("command") || name.starts_with("DeclareMath");
    if is_definition && definition_at(text, 0).is_none() {
        return None;
    }
    if NEVER.contains(&name) || name.starts_with("if") || name == "tag" {
        return None;
    }
    let mut end = 1 + name.len();
    end += usize::from(text[end..].starts_with('*'));
    let mut has_braces = false;
    while let Some(length) = group(&text[end..]) {
        let is_brace = text[end..].starts_with('{');
        // After its braces a `[` is one of the note, as in `\emph{a}[^1]`.
        if !is_brace && has_braces && !text[end + length..].starts_with('{') {
            break;
        }
        has_braces |= is_brace;
        end += length;
    }
    let command = &text[..end];
    let is_one = has_braces || ALONE.contains(&name);
    let is_safe =
        !command.contains("\n\n") && (!command.contains('#') || name.ends_with("command"));
    (is_one && is_safe && is_whole(command)).then_some(end)
}

/// The end of the environment `text` begins with.
pub fn raw_environment(text: &str) -> Option<usize> {
    let name = braced(text.strip_prefix("\\begin")?)?;
    let close = format!("\\end{{{name}}}");
    let mut from = 0;
    // The first end that leaves nothing open: one of the same name may be in it.
    while let Some(found) = text[from..].find(&close) {
        from += found + close.len();
        if is_whole(&text[..from]) {
            return Some(from);
        }
    }
    None
}

/// `%` and `#` as signs: in a formula they are never meant as the beginning
/// of a comment or the place of an argument.
pub fn as_signs(tex: &str) -> String {
    let mut out = String::with_capacity(tex.len());
    let mut is_escaped = false;
    for c in tex.chars() {
        if matches!(c, '%' | '#') && !is_escaped {
            out.push('\\');
        }
        is_escaped = c == '\\' && !is_escaped;
        out.push(c);
    }
    out
}

/// Without `% comments`, so that its lines can become one.
pub fn without_comments(tex: &str) -> String {
    let mut out = String::with_capacity(tex.len());
    let (mut is_escaped, mut in_comment) = (false, false);
    for c in tex.chars() {
        in_comment = c != '\n' && (in_comment || (c == '%' && !is_escaped));
        is_escaped = c == '\\' && !is_escaped;
        if !in_comment {
            out.push(c);
        }
    }
    out
}

/// A formula without `\label`, `\tag` and `\nonumber`, for where it has the
/// number of another one, or can have none.
pub fn without_names(tex: &str) -> String {
    let mut out = String::with_capacity(tex.len());
    let mut at = 0;
    while let Some(c) = tex[at..].chars().next() {
        let rest = &tex[at..];
        let mut length = c.len_utf8();
        if c == '%' {
            length = rest.find('\n').unwrap_or(rest.len());
        } else if let Some(name) = command(rest) {
            let behind = 1 + name.len();
            let star = usize::from(rest[behind..].starts_with('*'));
            let taken = match name {
                "label" => group(&rest[behind..]).map(|end| behind + end),
                "tag" => group(&rest[behind + star..]).map(|end| behind + star + end),
                "nonumber" | "notag" => Some(behind),
                _ => None,
            };
            if let Some(taken) = taken {
                out.push(' ');
                at += taken;
                continue;
            }
            length = behind;
        } else if c == '\\' {
            length += rest[1..].chars().next().map_or(0, char::len_utf8);
        }
        out.push_str(&rest[..length]);
        at += length;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whole_or_not() {
        for tex in [
            "",
            "a_{i}",
            r"\{ \\",
            r"\begin{a}\begin{b}{x}\end{b}\end{a}",
            r"\text{for $x$}",
            "a % }\nb",
            r"\begin{verbatim} } $ \end{verbatim}",
            r"a \iff b",
            r"\[ a \\[1em] \]",
        ] {
            assert!(is_whole(tex), "{tex}");
        }
        for tex in [
            "{",
            "}",
            r"\frac{a}{b",
            r"\begin{a}",
            r"\end{a}",
            r"\begin{a}{\end{a}}",
            r"a \",
            "50 % x",
            "$",
            r"\iffalse{}",
            r"a \] b",
            r"\[ a \)",
            r"\begin{document}\end{document}",
        ] {
            assert!(!is_whole(tex), "{tex}");
        }
    }

    #[test]
    fn a_command_with_its_brackets() {
        let raw = |text: &'static str| raw_command(text).map(|end| &text[..end]);
        assert_eq!(raw(r"\textsc{a_b} c"), Some(r"\textsc{a_b}"));
        assert_eq!(raw(r"\citep[p. 4]{x}[y]"), Some(r"\citep[p. 4]{x}"));
        let new = r"\newcommand{\x}[1]{a #1}";
        assert_eq!(raw(new), Some(new));
        assert_eq!(raw(r"\vspace*{1em}"), Some(r"\vspace*{1em}"));
        assert_eq!(raw(r"\LaTeX is"), Some(r"\LaTeX"));
        for text in [
            r"\Users\me",
            r"\textsc{a",
            r"\verb{a}",
            r"\end{x}",
            r"\{",
            r"\foo{a % b}",
        ] {
            assert_eq!(raw(text), None, "{text}");
        }
    }

    #[test]
    fn an_environment_with_one_like_it_inside() {
        let text = r"\begin{a}\begin{a}x\end{a}y\end{a} z";
        assert_eq!(raw_environment(text), Some(text.len() - 2));
        assert_eq!(raw_environment(r"\begin{a} b"), None);
    }

    #[test]
    fn percent_signs() {
        assert_eq!(as_signs(r"5 % \% \\# #"), r"5 \% \% \\\# \#");
        assert_eq!(without_comments("a % b\nc \\% d"), "a \nc \\% d");
    }
}
