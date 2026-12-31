//! A text as words to compare: small letters without accents, ligatures as
//! the letters they stand for. In scripts without spaces each character is a
//! word, so that a part of a sentence is found there too.
//!
//! The index and the marks on what was found both come from here, so they
//! cannot disagree.

use std::ops::Range;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Word {
    pub at: Range<usize>, // in the text, bytes
    pub text: String,
}

const ACCENTED: &str =
    "àáâãäåçèéêëìíîïñòóôõöøùúûüýÿāăąćĉċčďđēĕėęěĝğġģĥħĩīĭįıĵķĺļľŀłńņňōŏőŕŗřśŝşšţťŧũūŭůűųŵŷźżžſ";
const PLAIN: &str =
    "aaaaaaceeeeiiiinoooooouuuuyyaaaccccddeeeeegggghhiiiiijklllllnnnooorrrsssstttuuuuuuwyzzzs";

/// Chinese, Japanese and what is written like them.
pub fn is_unspaced(c: char) -> bool {
    let is_in = matches!(c, '\u{2e80}'..='\u{9fff}' | '\u{f900}'..='\u{faff}' | '\u{20000}'..);
    is_in && c.is_alphanumeric()
}

/// Nothing to a reader: a hyphen for the end of a line only, an accent on
/// its own, a mark of the text's direction.
fn is_silent(c: char) -> bool {
    matches!(c, '\u{ad}' | '\u{200b}'..='\u{200f}' | '\u{300}'..='\u{36f}' | '\u{feff}')
}

fn push(word: &mut String, c: char) {
    match c {
        'ﬀ' => word.push_str("ff"),
        'ﬁ' => word.push_str("fi"),
        'ﬂ' => word.push_str("fl"),
        'ﬃ' => word.push_str("ffi"),
        'ﬄ' => word.push_str("ffl"),
        'ß' => word.push_str("ss"),
        'æ' | 'Æ' => word.push_str("ae"),
        'œ' | 'Œ' => word.push_str("oe"),
        c if c.is_ascii() => word.push(c.to_ascii_lowercase()),
        c => {
            for c in c.to_lowercase().filter(|c| !is_silent(*c)) {
                let plain = ACCENTED.chars().position(|a| a == c);
                word.push(plain.and_then(|i| PLAIN.chars().nth(i)).unwrap_or(c));
            }
        }
    }
}

/// `text` with small letters and without accents, all else as it is: to look
/// for a part of it.
pub fn plain(text: &str) -> String {
    if text.is_ascii() {
        return text.to_ascii_lowercase();
    }
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match is_unspaced(c) {
            true => out.push(c),
            false => push(&mut out, c),
        }
    }
    out
}

/// Calls `found` with each word and where it stands, without keeping any.
pub fn each_word(text: &str, mut found: impl FnMut(Range<usize>, &str)) {
    let mut word = String::new();
    let mut at = 0..0; // of `word`
    let mut close = |word: &mut String, at: Range<usize>| {
        if !word.is_empty() {
            found(at, word);
            word.clear();
        }
    };
    for (i, c) in text.char_indices() {
        let end = i + c.len_utf8();
        if c.is_alphanumeric() {
            if is_unspaced(c) {
                close(&mut word, at.clone());
                push(&mut word, c);
                close(&mut word, i..end);
                continue;
            }
            if word.is_empty() {
                at.start = i;
            }
            push(&mut word, c);
            at.end = end;
        } else if !is_silent(c) {
            close(&mut word, at.clone());
        }
    }
    close(&mut word, at);
}

pub fn words(text: &str) -> Vec<Word> {
    let mut words = Vec::new();
    each_word(text, |at, word| {
        let text = word.to_string();
        words.push(Word { at, text });
    });
    words
}

/// The words with a space between them, for the index.
pub fn spaced(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    each_word(text, |_, word| {
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(word);
    });
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_as_they_are_compared() {
        assert_eq!(ACCENTED.chars().count(), PLAIN.chars().count());
        assert_eq!(
            spaced("Müller's semi-supervised loss, 72.9%"),
            "muller s semi supervised loss 72 9"
        );
        assert_eq!(
            spaced("ﬁne conﬁ\u{ad}dence, Łukasz"),
            "fine confidence lukasz"
        );
        assert_eq!(spaced("U-Net多头注意"), "u net 多 头 注 意");
        assert_eq!(spaced(" … "), "");
    }

    #[test]
    fn know_where_they_stand() {
        let text = "Größe «x»";
        let found: Vec<&str> = words(text).iter().map(|w| &text[w.at.clone()]).collect();
        assert_eq!(found, ["Größe", "x"]);
    }
}
