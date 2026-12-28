//! Where somebody stopped writing in a text: the words before the end of
//! the last change. They are kept and looked for again, not a position: the
//! text may be changed elsewhere in the meantime.

use super::context::{after_marks, line_around, readable};
use super::links;

const LONGEST_MARK: usize = 200; // characters
const LONGEST_SHOWN: usize = 90;

/// Where a text was left.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Left {
    /// The part of the text just before that place, to find it again.
    pub mark: String,
    /// The same as a reader sees it, and short.
    pub words: String,
}

/// The part of `after` just before the end of what was changed; "" when
/// there are no words.
pub fn mark(before: &str, after: &str) -> String {
    // From the end first: at "aab" for "ab" the new letter is the first.
    let same_end: usize = after
        .chars()
        .rev()
        .zip(before.chars().rev())
        .take_while(|(a, b)| a == b)
        .map(|(a, _)| a.len_utf8())
        .sum();
    mark_at(after, after.len() - same_end)
}

/// Where `text` was left: at its `mark`, or at its end when that is not in
/// it any more, or not known. None for a text without words.
pub fn left(text: &str, mark: &str) -> Option<Left> {
    let is_known = !mark.is_empty() && text.contains(mark);
    let mark = match is_known {
        true => mark.to_string(),
        false => mark_at(text, text.len()),
    };
    let line = mark[after_marks(&mark)..].trim();
    if line.is_empty() {
        return None;
    }
    let words = readable(line, &links::find(line).links).replace("**", "");
    Some(Left {
        words: last_words(&words, LONGEST_SHOWN),
        mark,
    })
}

/// The line up to `at`, or the nearest one above it that has words.
fn mark_at(text: &str, at: usize) -> String {
    let mut end = at;
    loop {
        let line = &text[line_around(text, end).start..end];
        if line.contains(char::is_alphanumeric) {
            let line = line.trim_end();
            let cut = line.char_indices().rev().nth(LONGEST_MARK - 1);
            return line[cut.map_or(0, |(i, _)| i)..].to_string();
        }
        match text[..end].rfind('\n') {
            Some(above) => end = above,
            None => return String::new(),
        }
    }
}

/// At most `count` characters from the end, from the start of a word.
fn last_words(text: &str, count: usize) -> String {
    let Some((cut, _)) = text.char_indices().rev().nth(count - 1).filter(|c| c.0 > 0) else {
        return text.to_string();
    };
    let rest = &text[cut..];
    // A text without spaces (Chinese, a formula) is cut where it is.
    let word = rest.find(' ').map_or(0, |i| i + 1);
    format!("…{}", &rest[word..])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_words_before_the_end_of_the_change() {
        let before = "# Method\n\nThe weight falls.\n\nLast paragraph.\n";
        let after = "# Method\n\nThe weight falls. So we still have\n\nLast paragraph.\n";
        assert_eq!(mark(before, after), "The weight falls. So we still have");
        // A whole new note, with an empty line at its end.
        assert_eq!(
            mark("", "One\n\n- [ ] ask **Lin**\n\n"),
            "- [ ] ask **Lin**"
        );
        // Only something taken away: the words before it.
        assert_eq!(mark("one two three", "one three"), "one");
        assert_eq!(mark("gone", ""), "");
        assert_eq!(mark("甲", "甲乙"), "甲乙");
    }

    #[test]
    fn reads_as_a_reader_sees_it() {
        let text = "Intro\n- [ ] ask **Lin** about [[Seeds|the seeds]]\n\nEnd";
        let found = left(text, "- [ ] ask **Lin** about [[Seeds|the seeds]]").unwrap();
        assert_eq!(found.words, "ask Lin about the seeds");
        // Rewritten by another program meanwhile: its end.
        assert_eq!(left(text, "no longer there").unwrap().words, "End");
        assert_eq!(left("\n---\n", ""), None);
    }

    #[test]
    fn long_lines_keep_their_end() {
        let long = "word ".repeat(100) + "the end";
        let found = left(&long, "").unwrap();
        assert!(found.words.starts_with("…word ") && found.words.ends_with("the end"));
        assert!(found.words.chars().count() <= LONGEST_SHOWN);
        assert_eq!(found.mark.chars().count(), LONGEST_MARK);
    }
}
