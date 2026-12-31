//! A text with some parts put in place of others, that still knows where
//! each part was.

use std::ops::Range;

#[derive(Debug, Default)]
pub struct Patched {
    pub text: String,
    /// Where a copied piece begins here, and where it began before.
    pieces: Vec<(usize, usize)>,
}

impl Patched {
    /// `parts` are in order and do not overlap.
    pub fn new(before: &str, parts: &[(Range<usize>, String)]) -> Self {
        let mut patched = Self::default();
        let mut done = 0;
        for (range, new) in parts {
            patched.piece(done, &before[done..range.start]);
            patched.piece(range.start, new);
            done = range.end;
        }
        patched.piece(done, &before[done..]);
        patched
    }

    fn piece(&mut self, was_at: usize, text: &str) {
        self.pieces.push((self.text.len(), was_at));
        self.text.push_str(text);
    }

    /// Where the byte `at` was before. In a new part: where that began, or
    /// near it.
    pub fn before(&self, at: usize) -> usize {
        let next = self.pieces.partition_point(|(here, _)| *here <= at);
        let (here, was_at) = self.pieces[next.saturating_sub(1)];
        let end = self.pieces.get(next).map_or(usize::MAX, |(_, was)| *was);
        (was_at + (at - here)).min(end)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_where_things_were() {
        let parts = [(2..5, "X".to_string()), (5..6, "long".to_string())];
        let patched = Patched::new("abCDEFgh", &parts);
        assert_eq!(patched.text, "abXlonggh");
        let at = |sign| patched.before(patched.text.find(sign).unwrap());
        assert_eq!([at('b'), at('X'), at('l'), at('h')], [1, 2, 5, 7]);
        assert_eq!(patched.before(patched.text.len()), 8);
    }
}
