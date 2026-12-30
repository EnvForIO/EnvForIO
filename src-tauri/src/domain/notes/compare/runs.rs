//! Where two lists differ, with as few changes as possible (Myers, "An
//! O(ND) Difference Algorithm", 1986).

use std::collections::HashMap;
use std::hash::Hash;
use std::ops::Range;

/// More are not worth looking for: then all between the first and the last
/// difference counts as one. Needs 4 * n^2 bytes.
const MOST_CHANGES: usize = 1500;

/// A stretch that is the same in both, or what the old list has in place of
/// what the new one has; either can be empty then.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Run {
    pub is_same: bool,
    pub old: Range<usize>,
    pub new: Range<usize>,
}

/// The two lists from start to end; same and changed stretches take turns.
pub fn runs<T: Eq + Hash>(old: &[T], new: &[T]) -> Vec<Run> {
    // Numbers are quicker to compare than texts.
    let mut numbers = HashMap::new();
    let mut number = |item| {
        let next = numbers.len();
        *numbers.entry(item).or_insert(next)
    };
    let a: Vec<usize> = old.iter().map(&mut number).collect();
    let b: Vec<usize> = new.iter().map(&mut number).collect();

    let top = a.iter().zip(&b).take_while(|(x, y)| x == y).count();
    let (rest_a, rest_b) = (&a[top..], &b[top..]);
    let ends = rest_a.iter().rev().zip(rest_b.iter().rev());
    let bottom = ends.take_while(|(x, y)| x == y).count();
    let (middle_a, middle_b) = (
        &rest_a[..rest_a.len() - bottom],
        &rest_b[..rest_b.len() - bottom],
    );

    let mut same: Vec<(usize, usize)> = (0..top).map(|i| (i, i)).collect();
    same.extend(
        common(middle_a, middle_b)
            .into_iter()
            .map(|(i, j)| (top + i, top + j)),
    );
    same.extend((0..bottom).map(|i| (a.len() - bottom + i, b.len() - bottom + i)));
    joined(&same, a.len(), b.len())
}

/// The pairs that are the same in both lists, in order.
fn common(a: &[usize], b: &[usize]) -> Vec<(usize, usize)> {
    if a.is_empty() || b.is_empty() {
        return Vec::new();
    }
    // `furthest[k]` is how far in `a` one gets on the diagonal x - y = k with
    // d changes; one row of it is kept for each d, to find the way back.
    let most = (a.len() + b.len()).min(MOST_CHANGES);
    let at = |k: isize, d: usize| usize::try_from(k + d as isize).expect("k is within -d..=d");
    let mut trace: Vec<Vec<u32>> = Vec::new();
    let mut found = false;
    for d in 0..=most {
        let mut row = vec![0u32; 2 * d + 1];
        let reach = d as isize;
        for k in (-reach..=reach).step_by(2) {
            let mut x = match trace.last() {
                None => 0,
                Some(before) => step(before, k, d).0,
            };
            let mut y = (x as isize - k) as usize;
            while x < a.len() && y < b.len() && a[x] == b[y] {
                x += 1;
                y += 1;
            }
            row[at(k, d)] = x as u32;
            if x >= a.len() && y >= b.len() {
                found = true;
                break;
            }
        }
        trace.push(row);
        if found {
            break;
        }
    }
    if !found {
        return Vec::new();
    }

    let mut pairs = Vec::new();
    let (mut x, mut y) = (a.len(), b.len());
    for d in (0..trace.len()).rev() {
        let k = x as isize - y as isize;
        let (from_x, from_k) = match d {
            0 => (0, 0),
            _ => step(&trace[d - 1], k, d),
        };
        while x > from_x && y > (from_x as isize - k).max(0) as usize {
            x -= 1;
            y -= 1;
            pairs.push((x, y));
        }
        if d > 0 {
            x = trace[d - 1][at(from_k, d - 1)] as usize;
            y = (x as isize - from_k) as usize;
        }
    }
    pairs.reverse();
    pairs
}

/// Where the d-th change begins on diagonal `k`, and the diagonal it comes
/// from: one of `a` left out, or one of `b` taken in.
fn step(before: &[u32], k: isize, d: usize) -> (usize, isize) {
    let last = d as isize - 1;
    let get = |k: isize| {
        let is_there = (-last..=last).contains(&k);
        is_there.then(|| before[(k + last) as usize] as usize)
    };
    match (get(k - 1), get(k + 1)) {
        (Some(left), Some(up)) if left < up => (up, k + 1),
        (Some(left), _) => (left + 1, k - 1),
        (None, Some(up)) => (up, k + 1),
        (None, None) => unreachable!("one of the two is within reach"),
    }
}

fn joined(same: &[(usize, usize)], old: usize, new: usize) -> Vec<Run> {
    let mut runs: Vec<Run> = Vec::new();
    let (mut i, mut j) = (0, 0);
    for &(x, y) in same.iter().chain([&(old, new)]) {
        if x > i || y > j {
            runs.push(Run {
                is_same: false,
                old: i..x,
                new: j..y,
            });
        }
        if x == old && y == new {
            break;
        }
        match runs.last_mut().filter(|run| run.is_same) {
            Some(run) => (run.old.end, run.new.end) = (x + 1, y + 1),
            None => runs.push(Run {
                is_same: true,
                old: x..x + 1,
                new: y..y + 1,
            }),
        }
        (i, j) = (x + 1, y + 1);
    }
    runs
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Checks that the runs cover both and say the truth; returns how much
    /// is the same.
    fn check(a: &[u8], b: &[u8]) -> usize {
        let (mut i, mut j, mut same) = (0, 0, 0);
        let mut last = None;
        for run in runs(a, b) {
            assert_eq!((run.old.start, run.new.start), (i, j));
            assert!(run.old.end > i || run.new.end > j);
            assert_ne!(last, Some(run.is_same), "{a:?} {b:?}");
            if run.is_same {
                assert_eq!(a[run.old.clone()], b[run.new.clone()]);
                same += run.old.len();
            }
            last = Some(run.is_same);
            (i, j) = (run.old.end, run.new.end);
        }
        assert_eq!((i, j), (a.len(), b.len()));
        same
    }

    /// The length of the longest common subsequence, the plain way.
    fn longest(a: &[u8], b: &[u8]) -> usize {
        let mut table = vec![vec![0; b.len() + 1]; a.len() + 1];
        for i in 0..a.len() {
            for j in 0..b.len() {
                table[i + 1][j + 1] = match a[i] == b[j] {
                    true => table[i][j] + 1,
                    false => table[i][j + 1].max(table[i + 1][j]),
                };
            }
        }
        table[a.len()][b.len()]
    }

    #[test]
    fn as_much_as_can_be_is_the_same() {
        assert_eq!(check(b"", b""), 0);
        assert_eq!(check(b"abc", b""), 0);
        assert_eq!(check(b"", b"abc"), 0);
        assert_eq!(check(b"abcabba", b"cbabac"), 4);
        let mut seed = 7u32;
        let mut roll = |sides: u32| {
            seed = seed.wrapping_mul(1_103_515_245).wrapping_add(12_345);
            (seed >> 16) % sides
        };
        for _ in 0..3000 {
            let mut list = || -> Vec<u8> { (0..roll(14)).map(|_| roll(4) as u8).collect() };
            let (a, b) = (list(), list());
            assert_eq!(check(&a, &b), longest(&a, &b), "{a:?} {b:?}");
        }
    }

    #[test]
    fn two_that_share_nothing_do_not_take_long() {
        let a: Vec<u32> = (0..100_000).collect();
        let b: Vec<u32> = (200_000..300_000).collect();
        let runs = runs(&a, &b);
        assert_eq!(runs.len(), 1);
        assert_eq!((runs[0].old.len(), runs[0].new.len()), (100_000, 100_000));
    }
}
