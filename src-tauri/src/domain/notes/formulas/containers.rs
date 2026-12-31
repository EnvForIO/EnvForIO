//! Where a line's own text begins in lists, quotes and footnotes, as the
//! editor's parser has it (`@lezer/markdown`): each of them takes some columns
//! of its lines, and a line with fewer is not in it any more.

#[derive(Debug, Clone, Copy)]
pub enum Container {
    Quote,
    /// Columns that its further lines are indented by.
    Item(usize),
}

/// A place in a line, and its column: a tab goes to the next fourth one.
#[derive(Debug, Clone, Copy)]
pub struct Cursor<'a> {
    line: &'a str,
    pub at: usize,
    pub column: usize,
    /// The column at which the text of the innermost list or quote begins.
    pub base: usize,
}

pub const CODE: usize = 4; // columns
const FOOTNOTE: usize = 4;

impl<'a> Cursor<'a> {
    pub fn new(line: &'a str) -> Self {
        Self {
            line,
            at: 0,
            column: 0,
            base: 0,
        }
    }

    pub fn rest(&self) -> &'a str {
        &self.line[self.at..]
    }

    pub fn is_blank(&self) -> bool {
        self.rest().trim().is_empty()
    }

    fn step(&mut self) {
        let is_tab = self.rest().starts_with('\t');
        self.column += if is_tab { 4 - self.column % 4 } else { 1 };
        self.at += self.rest().chars().next().map_or(0, char::len_utf8);
    }

    pub fn past_spaces(mut self) -> Self {
        while self.rest().starts_with([' ', '\t']) {
            self.step();
        }
        self
    }

    fn to_column(mut self, column: usize) -> Self {
        while self.column < column && self.rest().starts_with([' ', '\t']) {
            self.step();
        }
        self
    }

    /// Behind the `>`.
    fn into_quote(self) -> Option<Self> {
        let mut at = self.past_spaces();
        if !at.rest().starts_with('>') {
            return None;
        }
        at.step();
        if at.rest().starts_with([' ', '\t']) {
            at.step();
        }
        at.base = at.column;
        Some(at)
    }

    /// Where the line goes on in `container`; None when it is not in it.
    pub fn inside(self, container: Container) -> Option<Self> {
        match container {
            Container::Quote => self.into_quote(),
            Container::Item(_) if self.is_blank() => Some(self),
            Container::Item(width) => {
                let base = self.base + width;
                (self.past_spaces().column >= base).then(|| {
                    let mut at = self.to_column(base);
                    at.base = base;
                    at
                })
            }
        }
    }

    /// A list, quote or footnote that begins here.
    pub fn begins(self) -> Option<(Container, Self)> {
        let mut at = self.past_spaces();
        if at.column >= self.base + CODE {
            return None;
        }
        if at.rest().starts_with('>') {
            return Some((Container::Quote, at.into_quote()?));
        }
        let rest = at.rest();
        let digits = rest.bytes().take_while(u8::is_ascii_digit).count();
        let marker = match rest[digits..].chars().next()? {
            '-' | '*' | '+' if digits == 0 && !is_rule(rest) => 1,
            '.' | ')' if (1..=9).contains(&digits) => digits + 1,
            '[' if digits == 0 => return at.begins_footnote(),
            _ => return None,
        };
        let behind = &rest[marker..];
        if !behind.trim().is_empty() && !behind.starts_with([' ', '\t']) {
            return None;
        }
        for _ in 0..marker {
            at.step();
        }
        let text = at.past_spaces();
        let is_far = at.is_blank() || text.column > at.column + CODE;
        let base = if is_far { at.column + 1 } else { text.column };
        let mut inner = at.to_column(base);
        inner.base = base;
        Some((Container::Item(base - self.base), inner))
    }

    /// `[^1]: `
    fn begins_footnote(mut self) -> Option<(Container, Self)> {
        let label = self.rest().strip_prefix("[^")?;
        let end = label.find(|c: char| c.is_whitespace() || "^[]".contains(c))?;
        if end == 0 || !label[end..].starts_with("]:") {
            return None;
        }
        self.at += 2 + end + 2;
        self.column += 4 + label[..end].chars().count();
        let mut text = self.past_spaces();
        text.base = text.column;
        Some((Container::Item(FOOTNOTE), text))
    }
}

/// `* * *`
fn is_rule(line: &str) -> bool {
    let signs: Vec<char> = line.chars().filter(|c| !c.is_whitespace()).collect();
    signs.len() > 2 && signs.iter().all(|c| *c == signs[0])
}
