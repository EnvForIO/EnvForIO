//! Splits a style sheet as a browser does (CSS Syntax 3, section 4), and
//! leaves out on the way all that would load something: the app's own look
//! never comes from the web, so a sheet copied from there must not call home.
//!
//! What stays is `url(data:…)`, `url(#…)` and fonts of the computer, `local()`.
//! `@import` and `@namespace`, every other address, and `image-set`, which
//! takes an address as a plain text, are replaced by a space.
//!
//! NOTE: names are compared after their escapes are read: `\75rl(` is `url(`.

use super::check::{wrong, Fault};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Name { is_custom: bool }, // is_custom: begins with --
    At,
    Open(char), // also the bracket of a function
    Close(char),
    Colon,
    Semicolon,
    Space, // comments too
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Token {
    pub kind: Kind,
    pub line: u32, // from 1, where it begins
}

pub struct Split {
    /// The sheet without what would load something.
    pub css: String,
    pub tokens: Vec<Token>,
    /// The line of the first thing left out.
    pub left_out: Option<u32>,
}

/// Functions that load what they are given, whatever it is.
const LOADERS: [&str; 5] = ["src", "image-set", "-webkit-image-set", "image", "element"];
const LOADING_RULES: [&str; 2] = ["import", "namespace"];

// ---------------------------------------------------------------------------
// Reading piece by piece. None: the end came before the piece was whole.

struct Reader {
    text: Vec<char>,
    at: usize,
    line: u32,
}

impl Reader {
    fn peek(&self, ahead: usize) -> Option<char> {
        self.text.get(self.at + ahead).copied()
    }

    fn next(&mut self) -> Option<char> {
        let c = self.peek(0)?;
        self.at += 1;
        self.line += u32::from(c == '\n');
        Some(c)
    }

    fn starts(&self, with: &str) -> bool {
        let mut signs = with.chars().enumerate();
        signs.all(|(i, c)| self.peek(i) == Some(c))
    }

    fn is_escape(&self) -> bool {
        self.peek(0) == Some('\\') && self.peek(1).is_some_and(|c| c != '\n')
    }

    /// What an escape stands for; `at` is on its backslash.
    fn escape(&mut self) -> char {
        self.next();
        let (mut code, mut digits) = (0, 0);
        while let Some(digit) = self.peek(0).and_then(|c| c.to_digit(16)) {
            if digits == 6 {
                break;
            }
            code = code * 16 + digit;
            digits += 1;
            self.next();
        }
        if digits == 0 {
            return self.next().unwrap_or('\u{fffd}');
        }
        if self.peek(0).is_some_and(|c| matches!(c, ' ' | '\n' | '\t')) {
            self.next();
        }
        let sign = char::from_u32(code).filter(|c| *c != '\0');
        sign.unwrap_or('\u{fffd}')
    }

    fn is_name(&self) -> bool {
        let is_sign = |c: char| c.is_ascii_alphanumeric() || matches!(c, '-' | '_') || c > '\x7f';
        self.is_escape() || self.peek(0).is_some_and(is_sign)
    }

    /// A name, or a number with its unit, which is enough here; small letters.
    fn name(&mut self) -> String {
        let mut name = String::new();
        while self.is_name() {
            if self.is_escape() {
                name.push(self.escape());
            } else {
                name.extend(self.next());
            }
        }
        name.to_ascii_lowercase()
    }

    fn space(&mut self) {
        while self.peek(0).is_some_and(|c| matches!(c, ' ' | '\n' | '\t')) {
            self.next();
        }
    }

    /// A text in quotes; `at` is on the first of them.
    fn string(&mut self) -> Option<String> {
        let quote = self.next();
        let mut text = String::new();
        loop {
            match self.peek(0) {
                None | Some('\n') => return None,
                Some('\\') if self.is_escape() => text.push(self.escape()),
                Some('\\') => {
                    // It goes on in the next line.
                    self.next();
                    self.next();
                }
                c if c == quote => {
                    self.next();
                    return Some(text);
                }
                _ => text.extend(self.next()),
            }
        }
    }

    fn comment(&mut self) -> Option<()> {
        self.at += 2;
        while !self.starts("*/") {
            self.next()?;
        }
        self.at += 2;
        Some(())
    }

    /// The address in `url(…)`; `at` is after the bracket, then past its end.
    fn address(&mut self) -> Option<String> {
        self.space();
        if matches!(self.peek(0), Some('"' | '\'')) {
            let address = self.string()?;
            return self.brackets().map(|()| address);
        }
        let mut address = String::new();
        loop {
            match self.peek(0)? {
                ')' => {
                    self.next();
                    return Some(address);
                }
                _ if self.is_escape() => address.push(self.escape()),
                _ => address.extend(self.next()),
            }
        }
    }

    /// Goes past the `)` that closes the bracket open here.
    fn brackets(&mut self) -> Option<()> {
        let mut depth = 1;
        while depth > 0 {
            match self.peek(0)? {
                '"' | '\'' => drop(self.string()?),
                '/' if self.starts("/*") => self.comment()?,
                _ if self.is_escape() => drop(self.escape()),
                c => {
                    depth += i32::from(c == '(') - i32::from(c == ')');
                    self.next();
                }
            }
        }
        Some(())
    }

    /// Goes to the end of a statement: past its `;`, or before a `}`.
    fn statement(&mut self) -> Option<()> {
        loop {
            match self.peek(0) {
                None | Some('}') => return Some(()),
                Some(';') => {
                    self.next();
                    return Some(());
                }
                Some('"' | '\'') => drop(self.string()?),
                Some('/') if self.starts("/*") => self.comment()?,
                Some('(') => {
                    self.next();
                    self.brackets()?;
                }
                _ if self.is_name() => {
                    // An address without quotes can have a ; in it.
                    if self.name() == "url" && self.peek(0) == Some('(') {
                        self.next();
                        self.address()?;
                    }
                }
                _ => drop(self.next()),
            }
        }
    }
}

// ---------------------------------------------------------------------------

fn is_harmless(address: &str) -> bool {
    let address = address.trim_start_matches(|c: char| c <= ' ');
    let start: String = address.chars().take(5).collect();
    start.starts_with('#') || start.eq_ignore_ascii_case("data:")
}

pub fn split(sheet: &str) -> Result<Split, Fault> {
    // As the standard has it, so that the end of a line is one sign.
    let text = sheet
        .replace("\r\n", "\n")
        .replace(['\r', '\x0c'], "\n")
        .replace('\0', "\u{fffd}");
    let mut reader = Reader {
        text: text.chars().collect(),
        at: 0,
        line: 1,
    };
    let mut found = Split {
        css: String::with_capacity(text.len()),
        tokens: Vec::new(),
        left_out: None,
    };
    while let Some(c) = reader.peek(0) {
        let (from, line) = (reader.at, reader.line);
        let unclosed = |what| move || wrong(what, line);
        let mut stays = true;
        let kind = match c {
            ' ' | '\n' | '\t' => {
                reader.space();
                Kind::Space
            }
            '/' if reader.starts("/*") => {
                reader.comment().ok_or_else(unclosed("comment"))?;
                Kind::Space
            }
            '"' | '\'' => {
                reader.string().ok_or_else(unclosed("quote"))?;
                Kind::Other
            }
            '@' => {
                reader.next();
                if LOADING_RULES.contains(&reader.name().as_str()) {
                    reader.statement().ok_or_else(unclosed("quote"))?;
                    stays = false;
                    Kind::Space
                } else {
                    Kind::At
                }
            }
            // `#url(` is no function, but `<!--url(` is a sign and then one.
            '#' => {
                reader.next();
                reader.name();
                Kind::Other
            }
            '<' if reader.starts("<!--") => {
                reader.at += 4;
                Kind::Other
            }
            _ if reader.is_name() => {
                let name = reader.name();
                let is_custom = name.starts_with("--");
                if reader.peek(0) != Some('(') {
                    Kind::Name { is_custom }
                } else {
                    reader.next();
                    if name == "url" {
                        let address = reader.address().ok_or_else(unclosed("bracket"))?;
                        stays = is_harmless(&address);
                        Kind::Other
                    } else if LOADERS.contains(&name.as_str()) {
                        reader.brackets().ok_or_else(unclosed("bracket"))?;
                        stays = false;
                        Kind::Other
                    } else {
                        Kind::Open('(')
                    }
                }
            }
            _ => {
                reader.next();
                match c {
                    '{' | '(' | '[' => Kind::Open(c),
                    '}' | ')' | ']' => Kind::Close(c),
                    ':' => Kind::Colon,
                    ';' => Kind::Semicolon,
                    _ => Kind::Other,
                }
            }
        };
        if stays {
            found.css.extend(&reader.text[from..reader.at]);
        } else {
            // A space, so that what stood around it does not grow together,
            // and as many lines as before.
            let lines = (reader.line - line) as usize;
            found.css.push(' ');
            found.css.push_str(&"\n".repeat(lines));
            found.left_out.get_or_insert(line);
        }
        found.tokens.push(Token { kind, line });
    }
    Ok(found)
}
