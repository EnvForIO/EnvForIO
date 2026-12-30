//! The lines of the file, as in a diff. Empty ones say nothing and are left
//! out.

use super::runs::runs;
use super::tokens::{is_edited, pieces};
use super::{How, LineRow, Piece};

/// Pairs to try in one place; with more, it was rewritten.
const MOST_PAIRS: usize = 40_000;

pub fn compare(old: &str, new: &str) -> Vec<LineRow> {
    let (a, b) = (filled(old), filled(new));
    let mut rows = Vec::new();
    for run in runs(&a, &b) {
        if run.is_same {
            rows.extend(b[run.new].iter().map(|line| whole(How::Same, line)));
            continue;
        }
        for (x, y) in paired(&a[run.old], &b[run.new], |x, y| is_edited(x, y)) {
            match (x, y) {
                (Some(x), Some(y)) => {
                    let both = pieces(x, y);
                    let without = |how| {
                        let kept = both.iter().filter(|piece| piece.how != how);
                        kept.cloned().collect()
                    };
                    rows.push(LineRow {
                        how: How::Removed,
                        pieces: without(How::Added),
                    });
                    rows.push(LineRow {
                        how: How::Added,
                        pieces: without(How::Removed),
                    });
                }
                (Some(x), None) => rows.push(whole(How::Removed, x)),
                (None, Some(y)) => rows.push(whole(How::Added, y)),
                (None, None) => {}
            }
        }
    }
    rows
}

fn filled(text: &str) -> Vec<&str> {
    text.split('\n').filter(|l| !l.trim().is_empty()).collect()
}

fn whole(how: How, line: &str) -> LineRow {
    LineRow {
        how,
        pieces: vec![Piece {
            how: How::Same,
            text: line.to_string(),
        }],
    }
}

/// The items of two lists in the order to show them, those that `belong`
/// together as pairs.
pub(super) fn paired<'a, T>(
    old: &'a [T],
    new: &'a [T],
    belong: impl Fn(&T, &T) -> bool,
) -> Vec<(Option<&'a T>, Option<&'a T>)> {
    let mut out = Vec::new();
    let mut left = old;
    let is_small = old.len().saturating_mul(new.len()) <= MOST_PAIRS;
    let mut alone = Vec::new(); // new ones, below the old ones they replace
    for y in new {
        let found = match is_small {
            true => left.iter().position(|x| belong(x, y)),
            false => None,
        };
        let Some(at) = found else {
            alone.push((None, Some(y)));
            continue;
        };
        out.extend(left[..at].iter().map(|x| (Some(x), None)));
        out.append(&mut alone);
        out.push((Some(&left[at]), Some(y)));
        left = &left[at + 1..];
    }
    out.extend(left.iter().map(|x| (Some(x), None)));
    out.append(&mut alone);
    out
}
