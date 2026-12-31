//! What to offer after `@`.

use std::collections::HashSet;

use super::library::{Library, Paper};
use crate::domain::find::words::{is_unspaced, plain};
use crate::entity::citation::CitationHits;

const MOST_SHOWN: usize = 7;

/// "晓明 陈", as Zotero's two fields give it, is written 陈晓明.
fn han_name(name: &str) -> Option<String> {
    let (given, family) = name.rsplit_once(' ')?;
    let is_han = name.chars().all(|c| c == ' ' || is_unspaced(c));
    is_han.then(|| format!("{family}{}", given.replace(' ', "")))
}

/// Everything a paper is searched by, in small letters without accents.
pub fn words_of(paper: &Paper, in_zotero: &[String], key: &str) -> String {
    let mut text = format!("{}\n{}\n", paper.title, paper.authors);
    text.extend(paper.authors.lines().filter_map(han_name));
    if let Some(year) = paper.year {
        text.push_str(&format!("\n{year}"));
    }
    for key in in_zotero.iter().map(String::as_str).chain([key]) {
        text.push('\n');
        text.push_str(key);
    }
    plain(&text)
}

/// How well it fits, the best first: the first author, any author, the start
/// of the title, else somewhere.
fn place(paper: &Paper, first_word: &str) -> u8 {
    let begins = |name: &str| {
        let family = name.split_whitespace().last().unwrap_or_default();
        plain(family).starts_with(first_word)
            || han_name(name).is_some_and(|name| name.starts_with(first_word))
            || (paper.is_whole(name) && plain(name).starts_with(first_word))
    };
    let mut authors = paper.authors.lines();
    if authors.next().is_some_and(begins) {
        0
    } else if authors.any(begins) {
        1
    } else if plain(&paper.title).starts_with(first_word) {
        2
    } else {
        3
    }
}

impl Library {
    /// The papers with every word of `search`. Without one, those the note
    /// cites already (`used`) and then the newest.
    pub fn suggest(&self, search: &str, used: &[String]) -> CitationHits {
        let search = plain(search);
        let words: Vec<&str> = search.split_whitespace().collect();
        let used: HashSet<*const Paper> = match words.is_empty() {
            true => used
                .iter()
                .filter_map(|key| self.find(key))
                .map(|found| std::ptr::from_ref(found.paper))
                .collect(),
            false => HashSet::new(),
        };
        let mut hits: Vec<usize> = (0..self.papers.len())
            .filter(|i| words.iter().all(|word| self.words(*i).contains(word)))
            .collect();
        let total = u32::try_from(hits.len()).unwrap_or(u32::MAX);
        hits.sort_by_cached_key(|i| {
            let paper = &self.papers[*i];
            let place = match words.first() {
                Some(word) => place(paper, word),
                None => u8::from(!used.contains(&std::ptr::from_ref(paper))),
            };
            (place, -paper.year.unwrap_or(0), *i)
        });
        CitationHits {
            papers: hits
                .iter()
                .take(MOST_SHOWN)
                .map(|i| self.cited(*i))
                .collect(),
            total,
        }
    }
}
