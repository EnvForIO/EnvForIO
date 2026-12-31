//! Whether a text still has all the words of another one, each in its place.
//! For the version history: a text that lives on in the next one need not be
//! kept on its own.
//!
//! Careful rather than clever: a line counts as held only when one stretch
//! was typed into it. Two words of a taken-out sentence that happen to stand
//! somewhere in a new one are not that sentence.

/// Spaces do not count, so a table that a formatter lined up is the same one.
fn squeezed(line: &str) -> Vec<char> {
    let words: Vec<&str> = line.split_whitespace().collect();
    words.join(" ").chars().collect()
}

/// Chinese and most of Japanese have no spaces between words, so a sentence can
/// go on at any place. Not in a number, nor in a word in Katakana.
fn is_loose(c: char) -> bool {
    let is_number = "〇零一二三四五六七八九十百千万萬亿億兆两兩半".contains(c);
    let is_ours = matches!(u32::from(c),
        0x3001..=0x3002 | 0x3040..=0x309f | 0x3400..=0x9fff | 0xf900..=0xfaff | 0x20000..=0x323af);
    (is_ours && !is_number) || "，；：？！".contains(c)
}

/// Whether what ends with `before` and what begins with `after` stay as they
/// are when they stand together. None is the edge of the line.
fn is_apart(before: Option<char>, after: Option<char>) -> bool {
    let is_edge = |c: Option<char>| c.is_none_or(|c| c == ' ' || is_loose(c));
    is_edge(before) || is_edge(after)
}

/// Whether `new` is `old` with at most one stretch typed into it, between
/// words. "1" is not in "10" or "1.5", nor "not" in "note": a value that is
/// changed is another one, and nobody can tell that from typing on.
fn is_grown(old: &[char], new: &[char]) -> bool {
    if new.len() < old.len() {
        return false;
    }
    let same = |(a, b): &(&char, &char)| a == b;
    let start = old.iter().zip(new).take_while(same).count();
    let (behind, last) = (old.iter().rev(), new.iter().rev());
    let end = behind.zip(last).take_while(same).count();
    if old.len() == new.len() {
        return start == old.len();
    }
    (old.len().saturating_sub(end)..=start).any(|at| {
        let typed = &new[at..new.len() - (old.len() - at)];
        let before = at.checked_sub(1).map(|i| old[i]);
        let after = old.get(at).copied();
        // A sentence may end, or go on, right after its last word.
        let is_stop = ".,;:".contains(typed[0]) && typed.get(1).is_none_or(|c| *c == ' ');
        is_apart(before, after)
            && (is_apart(before, Some(typed[0])) || is_stop)
            && is_apart(typed.last().copied(), after)
    })
}

/// Lines under headings and in tables, which a formatter may write anew. All
/// others say something, also those of signs only.
fn is_rule(line: &str) -> bool {
    line.chars()
        .all(|c| c.is_whitespace() || "-=*_|:".contains(c))
}

/// Whether every line of `old` that says something is in `new`, in order.
pub fn holds(new: &str, old: &str) -> bool {
    if new == old {
        return true;
    }
    let mut lines = new.lines().map(squeezed);
    let mut said = old.lines().filter(|line| !is_rule(line));
    said.all(|line| {
        let line = squeezed(line);
        lines.any(|new| is_grown(&line, &new))
    })
}

#[cfg(test)]
mod tests {
    use super::holds;

    #[test]
    fn what_goes_on_is_held() {
        for (new, old) in [
            ("one two", "one two"),
            ("one\n\ntwo\nthree", "one\ntwo"),
            ("the big model works", "the model works"),
            ("lr 1, or 2", "lr 1"),
            ("so it is.", "so it is"),
            ("👍 → ✗ again", "👍 → ✗"),
            ("so hello", "hello"),
            ("我们用大模型", "我们用模型"),
            ("新的模型", "模型"),
            ("結果を送りますか", "結果を送ります"),
            ("| a   | b |\n| --- | - |\n| c | d |", "|  a | b |\n|-|-|"),
            ("a", ""),
            ("", "\n---\n"),
        ] {
            assert!(holds(new, old), "{old:?} in {new:?}");
        }
    }

    #[test]
    fn what_is_gone_or_another_word_is_not() {
        for (new, old) in [
            ("one", "one two"),
            ("two\none", "one\ntwo"),
            ("the bad model", "the good model"),
            ("banana", "a"),
            ("a big one", "one a"),
            ("foo x bar", "foobar"),
            // Its words are all there, but not the sentence.
            ("the old model is slow and works", "the model works"),
            ("我们比较后才用新模型", "我们用模型"),
            ("one", "one\none"),
            ("hello", "hel"),
            ("note", "not"),
            ("lr 10 is best", "lr 1 is best"),
            ("lr 0.15", "lr 0.1"),
            ("lr 0.1.2", "lr 0.1"),
            ("lr 0.5 or 3.1", "lr 0.1"),
            ("10.5", "0.5"),
            ("-5", "5"),
            ("5.2", "5"),
            ("1,000", "1"),
            ("5%", "5"),
            ("x_1", "x"),
            ("共10个", "共1个"),
            ("共三十个", "共三个"),
            ("データベース", "データ"),
            ("more", "👍 → ✗"),
            ("👍👎", "👍"),
        ] {
            assert!(!holds(new, old), "{old:?} in {new:?}");
        }
    }
}
