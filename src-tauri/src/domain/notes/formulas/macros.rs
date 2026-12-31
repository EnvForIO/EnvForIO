//! Commands that a note defines for its formulas, as a paper does:
//!
//! ```text
//! \newcommand{\E}[2][]{\mathbb{E}_{#1}[#2]}   \renewcommand, \providecommand
//! \DeclareMathOperator*{\argmax}{arg\,max}    \def\R{\mathbb{R}}
//! ```
//!
//! Here only where each one is and what it is called: the editor alone draws
//! with them. The same rules as `note-editor/math/macros.ts`.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum How {
    New,
    Renew,
    Provide,
    Operator { has_star: bool },
    Def,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Definition<'a> {
    pub how: How,
    pub name: &'a str, // "R"
    /// `[2][]` of `\newcommand`, `#1#2` of `\def`.
    pub arguments: &'a str,
    pub body: &'a str,
    pub end: usize,
}

enum Read<'a> {
    Is(Definition<'a>),
    /// Goes on behind the text.
    Open,
    No,
}

/// Past spaces and comments.
fn skip(text: &str, mut at: usize) -> usize {
    while let Some(c) = text[at..].chars().next() {
        if c == '%' {
            at = text[at..].find('\n').map_or(text.len(), |n| at + n + 1);
        } else if c.is_whitespace() {
            at += c.len_utf8();
        } else {
            break;
        }
    }
    at
}

/// The end of the group that begins at `at`.
fn group_end(text: &str, at: usize) -> Option<usize> {
    let (open, close) = match text[at..].starts_with('[') {
        true => ('[', ']'),
        false => ('{', '}'),
    };
    let mut depth = 0;
    let mut i = at;
    while let Some(c) = text[i..].chars().next() {
        match c {
            '\\' => i += text[i + 1..].chars().next().map_or(0, char::len_utf8),
            '%' => i += text[i..].find('\n')? - 1,
            c if c == open => depth += 1,
            c if c == close => {
                depth -= 1;
                if depth == 0 {
                    return Some(i + 1);
                }
            }
            _ => {}
        }
        i += c.len_utf8();
    }
    None
}

fn letters(text: &str) -> &str {
    let end = text.find(|c: char| !c.is_ascii_alphabetic());
    &text[..end.unwrap_or(text.len())]
}

/// `{\R}` or `\R`: the name, and where it ends.
fn name(text: &str, at: usize) -> Option<(&str, usize)> {
    let is_in_braces = text[at..].starts_with('{');
    let mut i = at + usize::from(is_in_braces);
    if is_in_braces {
        i += text[i..].len() - text[i..].trim_start().len();
    }
    let name = letters(text[i..].strip_prefix('\\')?);
    i += 1 + name.len();
    if is_in_braces {
        i += text[i..].len() - text[i..].trim_start().len();
        if !text[i..].starts_with('}') {
            return None;
        }
        i += 1;
    }
    (!name.is_empty()).then_some((name, i))
}

fn definition(text: &str, start: usize) -> Read<'_> {
    let Some(rest) = text[start..].strip_prefix('\\') else {
        return Read::No;
    };
    let command = letters(rest);
    let mut i = start + 1 + command.len();
    let has_star = text[i..].starts_with('*');
    let how = match command {
        "newcommand" => How::New,
        "renewcommand" => How::Renew,
        "providecommand" => How::Provide,
        "DeclareMathOperator" => How::Operator { has_star },
        "def" | "gdef" => How::Def,
        _ => return Read::No,
    };
    if how != How::Def {
        i += usize::from(has_star);
    }
    i = skip(text, i);
    if i == text.len() {
        return Read::Open;
    }
    let Some((name, end)) = name(text, i) else {
        return Read::No;
    };
    i = skip(text, end);
    let from = i;
    match how {
        How::Def => {
            let mut count = 0;
            while let Some(digit) = text[i..].strip_prefix('#') {
                count += 1;
                if !digit.starts_with(|c: char| c.to_digit(10) == Some(count)) {
                    return Read::No;
                }
                i += 2;
                i += text[i..].len() - text[i..].trim_start().len();
            }
        }
        How::Operator { .. } => {}
        _ if text[i..].starts_with('[') => {
            let Some(close) = text[i..].find(']') else {
                return Read::No;
            };
            let count = text[i + 1..i + close].trim();
            if count.len() != 1 || !count.starts_with(|c: char| c.is_ascii_digit()) {
                return Read::No;
            }
            i = skip(text, i + close + 1);
            if text[i..].starts_with('[') {
                match group_end(text, i) {
                    Some(end) => i = skip(text, end),
                    None => return Read::Open,
                }
            }
        }
        _ => {}
    }
    let arguments = text[from..i].trim();
    i = skip(text, i);
    if i == text.len() {
        return Read::Open;
    }
    if !text[i..].starts_with('{') {
        return Read::No;
    }
    match group_end(text, i) {
        None => Read::Open,
        Some(end) => Read::Is(Definition {
            how,
            name,
            arguments,
            body: &text[i + 1..end - 1],
            end,
        }),
    }
}

/// The definition that begins at `at`.
pub fn definition_at(text: &str, at: usize) -> Option<Definition<'_>> {
    match definition(text, at) {
        Read::Is(definition) => Some(definition),
        _ => None,
    }
}

/// How much of `text` are definitions, from its beginning on: 0 when it does
/// not begin with one, None when the last one goes on behind the text.
pub fn definitions_end(text: &str) -> Option<usize> {
    let mut end = 0;
    loop {
        match definition(text, skip(text, end)) {
            Read::Is(definition) => end = definition.end,
            Read::Open => return None,
            Read::No => return Some(end),
        }
    }
}

/// Whether a command of `tex` is defined in `text` before `at`.
pub fn is_defined_before(text: &str, at: usize, tex: &str) -> bool {
    let used = super::telling::commands(tex);
    let mut signs = text[..at].match_indices('\\');
    signs.any(|(at, _)| definition_at(text, at).is_some_and(|d| used.contains(&d.name)))
}

/// Takes the definitions out of a formula: what is left, and what they are.
pub fn take_definitions(tex: &str) -> (String, Vec<String>) {
    let mut rest = String::new();
    let mut found = Vec::new();
    let mut done = 0;
    let mut at = 0;
    while let Some(c) = tex[at..].chars().next() {
        if c == '%' {
            match tex[at..].find('\n') {
                Some(end) => at += end,
                None => break,
            }
        } else if c != '\\' {
            at += c.len_utf8();
        } else if let Some(definition) = definition_at(tex, at) {
            rest.push_str(&tex[done..at]);
            rest.push(' ');
            found.push(tex[at..definition.end].to_string());
            done = definition.end;
            at = done;
        } else {
            at += 1 + tex[at + 1..].chars().next().map_or(0, char::len_utf8);
        }
    }
    rest.push_str(&tex[done..]);
    (rest, found)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn definitions_of_every_kind() {
        let text = r"\newcommand{\E}[2][]{\mathbb{E}_{#1}[#2]} \def\R#1{a}% b
\DeclareMathOperator*{\argmax}{arg\,max}rest";
        assert_eq!(definitions_end(text), Some(text.len() - 4));
        let first = definition_at(text, 0).unwrap();
        assert_eq!((first.name, first.arguments), ("E", "[2][]"));
        for (text, end) in [
            (r"\newcommand{\a}{b", None),
            (r"\newcommand", None),
            (r"\newcommand is for more", Some(0)),
            (r"\newcommand{\a}[x]{b}", Some(0)),
            (r"\def\a#2{b}", Some(0)),
            (r"\defeq{b}", Some(0)),
            ("a", Some(0)),
        ] {
            assert_eq!(definitions_end(text), end, "{text}");
        }
    }

    #[test]
    fn taken_out_of_a_formula() {
        let (tex, found) = take_definitions(r"a \def\b{c} \b \\def % \def\d{e}");
        assert_eq!(tex, r"a   \b \\def % \def\d{e}");
        assert_eq!(found, [r"\def\b{c}"]);
    }
}
