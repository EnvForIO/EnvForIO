//! How near two versions of a note are: to tell from which one a third was made.

use std::collections::HashMap;

use super::compare::runs::runs;

/// How often each line is there.
pub struct Lines<'a>(HashMap<&'a str, usize>);

impl<'a> Lines<'a> {
    pub fn of(text: &'a str) -> Self {
        let mut lines = HashMap::new();
        for line in text.split('\n') {
            *lines.entry(line).or_insert(0) += 1;
        }
        Self(lines)
    }

    pub fn count(&self, line: &str) -> usize {
        self.0.get(line).copied().unwrap_or(0)
    }

    /// Those of either that are there more or less often in the other.
    pub fn not_as_often_in<'b>(&'b self, other: &'b Self) -> impl Iterator<Item = &'a str> + 'b {
        let lines = self.0.keys().chain(other.0.keys()).copied();
        lines.filter(|line| self.count(line) != other.count(line))
    }
}

/// How many characters have to go and to come to make one text the other, word
/// by word. For texts made of each other it adds up: with a change elsewhere
/// each is as much further.
pub fn distance(a: &str, b: &str) -> usize {
    length_between(a, b, false)
}

/// The same with the end of a line as a part of its last word. So a line that
/// takes the place of another one has nothing in common with it, but one that
/// goes on has less than it should.
pub fn distance_of_lines(a: &str, b: &str) -> usize {
    length_between(a, b, true)
}

fn length_between(a: &str, b: &str, with_ends: bool) -> usize {
    let (a, b) = apart(a, b);
    let (a, b) = (words(a, with_ends), words(b, with_ends));
    let changed = runs(&a, &b).into_iter().filter(|run| !run.is_same);
    let length = |words: &[&str]| words.iter().map(|word| word.chars().count()).sum::<usize>();
    changed
        .map(|run| length(&a[run.old]) + length(&b[run.new]))
        .sum()
}

/// Without the lines that both begin and end with.
fn apart<'a>(a: &'a str, b: &'a str) -> (&'a str, &'a str) {
    let lines = |text: &'a str| text.split_inclusive('\n');
    let same = lines(a).zip(lines(b)).take_while(|(x, y)| x == y);
    let top: usize = same.map(|(line, _)| line.len()).sum();
    let (a, b) = (&a[top..], &b[top..]);
    let same = lines(a)
        .rev()
        .zip(lines(b).rev())
        .take_while(|(x, y)| x == y);
    let bottom: usize = same.map(|(line, _)| line.len()).sum();
    (&a[..a.len() - bottom], &b[..b.len() - bottom])
}

/// Words, and every other sign for itself; `with_ends`: but not the end of a
/// line.
fn words(text: &str, with_ends: bool) -> Vec<&str> {
    let mut words = Vec::new();
    let mut start = 0;
    let mut last = '\n';
    for (at, sign) in text.char_indices() {
        let goes_on = match sign {
            '\n' => with_ends && last != '\n',
            _ => sign.is_ascii_alphanumeric() && last.is_ascii_alphanumeric(),
        };
        if at > start && !goes_on {
            words.push(&text[start..at]);
            start = at;
        }
        last = sign;
    }
    if start < text.len() {
        words.push(&text[start..]);
    }
    words
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lines_that_are_there_twice_are_not_far() {
        let start = "a\nyes\n- [ ] do\na\nplan\nend";
        let twice = "a word\nyes\n- [x] do\na\na\nplan\nend";
        assert_eq!(distance(start, twice), " word".len() + 2 + "a\n".len());
        assert_eq!(distance(twice, start), 9);
        assert_eq!(distance(start, start), 0);
        let again = "x\nrun\nrun\nrun\ny";
        let changed = "x\nrun a\nrun\nrun b\ny";
        assert_eq!(distance(again, changed), 2 * " a".len());
        assert_eq!(distance("yes\n", "theirs\n"), 3 + 6);
        assert_eq!(distance_of_lines("yes\n", "theirs\n"), 4 + 7);
    }

    #[test]
    fn lines_are_counted() {
        let (a, b) = ("a\nb\nb", "b\na\nc");
        let (a, b) = (Lines::of(a), Lines::of(b));
        assert_eq!((a.count("b"), a.count("c")), (2, 0));
        let changed: Vec<&str> = a.not_as_often_in(&b).collect();
        assert!(changed.contains(&"b") && changed.contains(&"c") && !changed.contains(&"a"));
        assert_eq!(a.not_as_often_in(&Lines::of("b\na\nb")).count(), 0);
    }
}
