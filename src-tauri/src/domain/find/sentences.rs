//! Where sentences end. "et al. (2020)", "Fig. 3", "0.5" and "J. Smith" go
//! on; "in the first epochs.12 The student" does not.

use std::ops::Range;

const SHORT: &str =
    " fig figs eq eqs eqn sec secs sect tab tabs ref refs vs cf e.g i.e resp approx \
    ca no nos dr prof mr mrs ms st vol pp p ch chap app appx thm def lem prop cor alg suppl \
    w.r.t i.i.d a.k.a viz incl max min avg std dept univ inc ltd ";

/// Closes a sentence after its full stop.
fn closes(c: char) -> bool {
    matches!(c, '"' | '\'' | '”' | '’' | ')' | ']' | '»')
}

/// Whether the full stop after `before` belongs to a shortened word.
fn is_short(before: &str, next: &str) -> bool {
    let start = before
        .char_indices()
        .rev()
        .take_while(|(_, c)| c.is_alphabetic() || *c == '.')
        .last();
    let word = start.map_or("", |(i, _)| &before[i..]).to_lowercase();
    match word.as_str() {
        // "He et al. We follow them": only a new sentence begins so.
        "al" | "etc" => !next.starts_with(char::is_uppercase),
        "" => false,
        _ => word.chars().count() == 1 || SHORT.contains(&format!(" {word} ")),
    }
}

/// The end of a sentence whose last sign begins at `at`; None if it goes on.
fn end_at(text: &str, at: usize, sign: char) -> Option<usize> {
    let mut end = at + sign.len_utf8();
    if matches!(sign, '。' | '！' | '？') {
        return Some(end);
    }
    if !matches!(sign, '.' | '!' | '?') {
        return None;
    }
    // Then the numbers of notes: "epochs.12", "epochs.[3, 4]".
    let after_letter = text[..at].ends_with(|c: char| c.is_alphabetic() || closes(c));
    let is_note = |c: char| c.is_ascii_digit() || matches!(c, ',' | '–' | '-');
    let rest = &text[end..];
    let note = rest.len() - rest.trim_start_matches(is_note).len();
    if after_letter && note <= 8 {
        end += note;
    }
    let rest = &text[end..];
    end += rest.len() - rest.trim_start_matches(closes).len();

    let next = text[end..].trim_start();
    let is_spaced = next.len() < text.len() - end;
    if next.is_empty() {
        return Some(end);
    }
    let goes_on = !is_spaced
        || next.starts_with(|c: char| c.is_lowercase() || matches!(c, ',' | ';' | ')'))
        || (sign == '.' && is_short(&text[..at], next));
    (!goes_on).then_some(end)
}

/// The sentences of a text without line breaks, without the space around.
pub fn sentences(text: &str) -> Vec<Range<usize>> {
    let mut found = Vec::new();
    let mut start = 0;
    let mut close = |start: usize, end: usize| {
        let piece = &text[start..end];
        let from = start + piece.len() - piece.trim_start().len();
        let to = start + piece.trim_end().len();
        if from < to {
            found.push(from..to);
        }
    };
    for (at, sign) in text.char_indices() {
        if at < start {
            continue;
        }
        if let Some(end) = end_at(text, at, sign) {
            close(start, end);
            start = end;
        }
    }
    close(start, text.len());
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cut(text: &str) -> Vec<&str> {
        sentences(text).into_iter().map(|r| &text[r]).collect()
    }

    #[test]
    fn shortened_words_and_numbers_go_on() {
        for whole in [
            "He et al. (2016) use Fig. 3 and Eq. (4) at 0.5, i.e. half of it.",
            "See Sec. 2.1, resp. App. B, by J. Smith vs. Dr. K. Lee.",
            "The rate is approx. 3 mm, cf. Tab. A1.",
            "Is f(x) = max(0, x) + 1.5e-3 enough",
        ] {
            assert_eq!(cut(whole), [whole]);
        }
    }

    #[test]
    fn a_new_sentence_begins() {
        assert_eq!(
            cut("It works. Then it fails! Why? 3.2 Results follow."),
            ["It works.", "Then it fails!", "Why?", "3.2 Results follow."]
        );
        assert_eq!(
            cut("We follow Chen et al. The first epochs.12 The student (as ours.) Then on."),
            [
                "We follow Chen et al.",
                "The first epochs.12",
                "The student (as ours.)",
                "Then on."
            ]
        );
        assert_eq!(cut("前一句。后一句"), ["前一句。", "后一句"]);
        assert_eq!(cut("  "), [""; 0]);
    }
}
