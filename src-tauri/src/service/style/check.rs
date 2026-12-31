//! Whether a style sheet is whole. A browser is silent about mistakes: from a
//! missing } on, it takes the rest of the sheet for something else. So the
//! first mistake is named here, with its line, and the sheet is not used.
//!
//! Only its build is looked at: a property or value that no browser knows is
//! no mistake here, it does nothing.

use super::tokens::{split, Kind, Token};
use crate::errors::Said;

/// A text that says the line, `look.css.wrong.*` in `locales/`.
pub type Fault = Said;

pub fn wrong(what: &str, line: u32) -> Fault {
    Said::new(&format!("look.css.wrong.{what}")).with("line", line)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Checked {
    pub css: String,
    /// The line of the first address that was left out, see `tokens.rs`.
    pub left_out: Option<u32>,
}

pub fn check(sheet: &str) -> Result<Checked, Fault> {
    let found = split(sheet)?;
    build(&found.tokens)?;
    Ok(Checked {
        css: found.css,
        left_out: found.left_out,
    })
}

const PAIRS: [(char, char); 2] = [('(', ')'), ('[', ']')];

/// A { that is open.
struct Block {
    line: u32,
    is_at: bool, // of @media and such
}

fn build(tokens: &[Token]) -> Result<(), Fault> {
    let mut blocks: Vec<Block> = Vec::new();
    let mut brackets: Vec<(char, u32)> = Vec::new(); // ( and [ of this statement
    let mut statement: Vec<Token> = Vec::new(); // without what is in brackets
    let mut suspect = None; // a rule with another in it: maybe its } is missing
    for token in tokens {
        let line = token.line;
        match token.kind {
            Kind::Open('{') | Kind::Close('}') if !brackets.is_empty() => {
                return Err(wrong("bracket", brackets[0].1));
            }
            Kind::Open('{') => {
                let is_at = opens(&statement, !blocks.is_empty(), line)?;
                if let Some(outer) = blocks.last().filter(|outer| !outer.is_at && !is_at) {
                    suspect.get_or_insert(outer.line);
                }
                blocks.push(Block { line, is_at });
                statement.clear();
            }
            Kind::Close('}') => {
                if blocks.pop().is_none() {
                    outside(&statement)?;
                    return Err(wrong("tooMany", line));
                }
                declares(&statement)?;
                statement.clear();
            }
            Kind::Semicolon if brackets.is_empty() => {
                if blocks.is_empty() {
                    outside(&statement)?;
                } else {
                    declares(&statement)?;
                }
                statement.clear();
            }
            Kind::Open(c) => brackets.push((c, line)),
            Kind::Close(c) => {
                let open = brackets.pop();
                if !open.is_some_and(|(open, _)| PAIRS.contains(&(open, c))) {
                    return Err(wrong("bracket", open.map_or(line, |(_, line)| line)));
                }
                if brackets.is_empty() {
                    let kind = Kind::Other;
                    statement.push(Token { kind, line });
                }
            }
            _ if brackets.is_empty() => statement.push(*token),
            _ => {}
        }
    }
    if let Some((_, line)) = brackets.first() {
        return Err(wrong("bracket", *line));
    }
    if let Some(open) = blocks.last() {
        return Err(wrong("brace", suspect.unwrap_or(open.line)));
    }
    outside(&statement)
}

const CUSTOM: Kind = Kind::Name { is_custom: true };

fn words(statement: &[Token]) -> Vec<Token> {
    let is_word = |token: &&Token| token.kind != Kind::Space;
    statement.iter().filter(is_word).copied().collect()
}

/// What stands before a {. Gives whether it is a rule with an @.
fn opens(statement: &[Token], is_inside: bool, line: u32) -> Result<bool, Fault> {
    let words = words(statement);
    let Some(first) = words.first() else {
        return Err(wrong("noSelector", line));
    };
    // "color: red", and then a rule. In "a:hover" no space follows the colon.
    // The value of a custom property may stand in { }.
    let colon = statement.iter().position(|t| t.kind == Kind::Colon);
    let is_spaced =
        colon.is_some_and(|at| statement.get(at + 1).is_some_and(|t| t.kind == Kind::Space));
    let is_declared = matches!(first.kind, Kind::Name { is_custom: false })
        && words.get(1).is_some_and(|t| t.kind == Kind::Colon);
    if is_inside && is_declared && is_spaced {
        // Where its value begins.
        let value = words.get(2).unwrap_or(first);
        return Err(wrong("semicolon", value.line));
    }
    Ok(first.kind == Kind::At)
}

/// A statement in a block: "color: red", or one with an @.
fn declares(statement: &[Token]) -> Result<(), Fault> {
    let words = words(statement);
    let Some(first) = words.first().filter(|first| first.kind != Kind::At) else {
        return Ok(());
    };
    let is_custom = first.kind == CUSTOM;
    let is_whole = matches!(first.kind, Kind::Name { .. })
        && words.get(1).is_some_and(|t| t.kind == Kind::Colon)
        && (is_custom || words.len() > 2);
    if !is_whole {
        return Err(wrong("declaration", first.line));
    }
    // A second colon: the line after it was taken for a part of this one. Two
    // before it is the end of what should have a semicolon.
    let second = words.iter().skip(2).position(|t| t.kind == Kind::Colon);
    match second.filter(|_| !is_custom) {
        Some(at) => Err(wrong("semicolon", words[at.max(1)].line)),
        None => Ok(()),
    }
}

/// A statement in no block, which only one with an @ can be.
fn outside(statement: &[Token]) -> Result<(), Fault> {
    match words(statement).first() {
        Some(first) if first.kind != Kind::At => Err(wrong("outside", first.line)),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_whole_sheet_stays_as_it_is() {
        for sheet in [
            "",
            "/* only a comment { */\n",
            "@charset \"utf-8\";\n:root { --primary: #123456; --empty:; }",
            ".note-text h2, a:hover > b::after { color: red; content: \"}\\\"{\"; }",
            "@media (min-width: 40rem) { .a { color: red } .b{margin:0} }",
            ".a { color: red; &:hover { color: blue } .b:has(> i) { margin: 0 } }",
            "@font-face { font-family: X; src: local(\"Georgia\"); }",
            "@keyframes x { from { opacity: 0 } 50% { opacity: calc((1 + 2) / 3); } }",
            ".a { background: url( data:image/png;base64,AAAA ); mask: url('#shape') }",
            ".a { background: url(\"DATA:image/svg+xml;utf8,<svg a='b'/>\") }",
            "@layer a, b; .a[title=\"x;y\"]::before { grid-area: 1 / 2; }",
            ".a { --box: { color: red }; color: var(--box) }",
            "说明 { color: red }",
        ] {
            let found = check(sheet).unwrap_or_else(|e| panic!("{sheet}: {}", e.english()));
            assert_eq!(found.css, sheet);
            assert_eq!(found.left_out, None, "{sheet}");
        }
    }

    #[test]
    fn a_mistake_is_named_with_its_line() {
        for (sheet, what, line) in [
            ("\n/* never", "comment", 2),
            (".a { content: \"x; }\n", "quote", 1),
            (
                ".a h2 {\n  color: red;\n\n.a p {\n  margin: 0;\n}\n",
                "brace",
                1,
            ),
            ("@media print {\n.a { color: red }\n", "brace", 1),
            (
                "@media print {\n.a { color: red;\n.b { margin: 0 }\n}",
                "brace",
                2,
            ),
            (".a { color: red }\n}\n.b {}", "tooMany", 2),
            (".a {\n  color: red\n  margin: 0;\n}", "semicolon", 2),
            (".a {\n  color: red\n  .b { margin: 0 }\n}", "semicolon", 2),
            (".a {\n  color red;\n}", "declaration", 2),
            (".a {\n  color:;\n}", "declaration", 2),
            (".a {\n  12px;\n}", "declaration", 2),
            ("color: red;\n.a {}", "outside", 1),
            (".a { margin: 0 }\n.b", "outside", 2),
            (".a { margin: 0 }\n{ margin: 0 }", "noSelector", 2),
            (".a {\n  width: calc(1px + 2px;\n}", "bracket", 2),
            (".a {\n  width: 1px);\n}", "bracket", 2),
            (".a {\n  background: url(data:x\n}", "bracket", 2),
        ] {
            assert_eq!(check(sheet), Err(wrong(what, line)), "{sheet}");
            assert!(crate::language::has(&wrong(what, line).key), "{what}");
        }
    }

    #[test]
    fn nothing_is_loaded_from_anywhere() {
        for sheet in [
            "@import 'https://example.org/a.css';",
            "@import url(https://example.org/a;b.css) screen;",
            "@\\69mport \"//example.org/a.css\";",
            ".a { background: url(https://example.org/a.png) }",
            ".a { background: URL( 'http://example.org/a.png' ) }",
            ".a { background: \\75 rl(https://example.org/a.png) }",
            ".a { background: u\\72l(//example.org/a.png) }",
            ".a { background: url(/a.png) }",
            ".a { background: url(file:///c:/a.png) }",
            ".a { background: url(note-image://localhost/a.png) }",
            ".a { background: image-set(\"https://example.org/a.png\" 1x) }",
            ".a { background: -webkit-image-set(url(https://example.org/a.png) 1x) }",
            ".a { --x: \"https://example.org\"; background: image-set(var(--x) 1x) }",
            ".a { background: src(\"https://example.org/a.png\") }",
            ".a { --x: url(https://example.org/a.png) }",
            ".a { cursor: url(\"https://example.org/a.cur\"), auto }",
            "@font-face { font-family: X; src: url(https://example.org/a.woff2) }",
            "@media all { .a { mask: 5%url(https://example.org/a.svg) } }",
            ".a { --x: <!--url(https://example.org/a.svg) }",
            "@namespace url(https://example.org);",
            ".a { background: url(\"https://example.org/\\\")\" ) }",
            ".a { background: url(https://example.org/\\).png) }",
        ] {
            let found = check(sheet).unwrap_or_else(|e| panic!("{sheet}: {}", e.english()));
            assert_eq!(found.left_out, Some(1), "{sheet}");
            let left = found.css.replace("--x: \"https://example.org\"", "");
            assert!(!left.contains("example.org"), "{sheet}: {left}");
            assert!(!left.contains("rl("), "{sheet}: {left}");
            let again = split(&found.css).unwrap_or_else(|e| panic!("{}", e.english()));
            assert_eq!(again.left_out, None, "{sheet}");
        }
    }

    #[test]
    fn what_stood_around_an_address_does_not_grow_together() {
        let css = |sheet: &str| check(sheet).unwrap().css;
        assert_eq!(
            css(".a { background: red url(https://x.org/a.png) no-repeat }"),
            ".a { background: red   no-repeat }"
        );
        // As many lines as before.
        assert_eq!(css("@import 'a\\\nb';\n.a {}"), " \n\n.a {}");
    }

    #[test]
    fn line_ends_of_windows_count_once() {
        let sheet = ".a {\r\n  color: red;\r\n\r\n  margin\r\n}";
        assert_eq!(check(sheet), Err(wrong("declaration", 4)));
    }
}
