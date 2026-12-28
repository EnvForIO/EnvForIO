//! Which papers of the library a text cites: those whose title or arXiv id
//! stands in it. Spaces, hyphens and line breaks do not count, as a PDF puts
//! them anywhere.

use std::collections::{BTreeSet, HashMap};

use aho_corasick::AhoCorasick;

/// Shorter titles ("Introduction", "Deep learning") stand in texts that do
/// not cite them. Letters and digits.
const TELLING: usize = 16;

/// Finds many titles in one pass through a text.
pub struct Finder {
    words: AhoCorasick,
    papers: Vec<Vec<usize>>, // those with each of the words
}

/// The letters and digits of a text. Accents are left out rather than guessed
/// at: PDFs write them in several ways. Other scripts stay.
fn letters(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            'ﬀ' => out.push_str("ff"),
            'ﬁ' => out.push_str("fi"),
            'ﬂ' => out.push_str("fl"),
            'ﬃ' => out.push_str("ffi"),
            'ﬄ' => out.push_str("ffl"),
            c if c.is_ascii_alphanumeric() => out.push(c.to_ascii_lowercase()),
            c if c >= '\u{2e80}' && c.is_alphanumeric() => out.push(c),
            _ => {}
        }
    }
    out
}

impl Finder {
    /// `papers` are titles and arXiv ids ("1706.03762").
    pub fn new<'a>(papers: impl IntoIterator<Item = (&'a str, Option<&'a str>)>) -> Self {
        let mut known: HashMap<String, Vec<usize>> = HashMap::new();
        for (i, (title, arxiv_id)) in papers.into_iter().enumerate() {
            let title = letters(title);
            if title.chars().count() >= TELLING {
                known.entry(title).or_default().push(i);
            }
            if let Some(id) = arxiv_id {
                known
                    .entry(format!("arxiv{}", letters(id)))
                    .or_default()
                    .push(i);
            }
        }
        let (words, papers): (Vec<String>, Vec<Vec<usize>>) = known.into_iter().unzip();
        Self {
            // Only a library beyond anything real is too large for this.
            words: AhoCorasick::new(&words).expect("titles to look for"),
            papers,
        }
    }

    pub fn cited_in(&self, text: &str) -> BTreeSet<usize> {
        let text = letters(text);
        self.words
            .find_overlapping_iter(&text)
            .flat_map(|m| self.papers[m.pattern().as_usize()].iter().copied())
            .collect()
    }
}
