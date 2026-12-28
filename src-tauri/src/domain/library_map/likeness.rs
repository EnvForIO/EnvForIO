//! How alike papers are in their words: titles and abstracts as weighted
//! words and pairs of words (TF-IDF), compared by the angle between them.
//! https://en.wikipedia.org/wiki/Tf%E2%80%93idf

use std::collections::{BTreeMap, HashMap};

/// Words that say nothing about the topic.
const EMPTY: &str =
    " the and for are was were with from that this these those which such has have \
    had been being its our their they can may not but also than then into over under between both \
    more most other using used use based propose proposed show shows shown results result method \
    methods approach paper study new two one via how when where while however ";

/// Once in a paper's title is worth this many times in its abstract.
const TITLE: f64 = 3.0;

pub struct Likeness {
    papers: Vec<Vec<(usize, f64)>>, // words with their weights, each paper of length 1
    having: Vec<Vec<(usize, f64)>>, // by word: the papers with it
}

/// Words, and in scripts without spaces pairs of characters.
fn words(text: &str) -> Vec<String> {
    let mut words = Vec::new();
    let text = text.to_lowercase();
    for part in text.split(|c: char| !c.is_alphanumeric()) {
        let chars: Vec<char> = part.chars().collect();
        if chars.iter().any(|c| *c >= '\u{2e80}') {
            words.extend(chars.windows(2).map(|w| w.iter().collect()));
        } else if chars.len() > 2 && !EMPTY.contains(&format!(" {part} ")) {
            words.push(part.to_string());
        }
    }
    words
}

fn count(counts: &mut BTreeMap<String, f64>, text: &str, worth: f64) {
    let words = words(text);
    let pairs = words.windows(2).map(|w| w.join(" "));
    for word in words.iter().cloned().chain(pairs) {
        *counts.entry(word).or_default() += worth;
    }
}

impl Likeness {
    /// Of all papers of the library, as (title, abstract).
    pub fn new<'a>(papers: impl IntoIterator<Item = (&'a str, &'a str)>) -> Self {
        let counts: Vec<BTreeMap<String, f64>> = papers
            .into_iter()
            .map(|(title, summary)| {
                let mut counts = BTreeMap::new();
                count(&mut counts, title, TITLE);
                count(&mut counts, summary, 1.0);
                counts
            })
            .collect();
        let mut spread: HashMap<&str, usize> = HashMap::new();
        for word in counts.iter().flat_map(BTreeMap::keys) {
            *spread.entry(word).or_default() += 1;
        }

        // A word of only one paper ties it to nothing, though it makes that
        // paper more its own: it counts for the length, not for the search.
        let mut places: HashMap<&str, usize> = HashMap::new();
        let mut weighted = Vec::with_capacity(counts.len());
        let total = counts.len() as f64;
        for counts in &counts {
            let mut own = Vec::new();
            let mut length = 0.0;
            for (word, n) in counts {
                let papers = spread[word.as_str()];
                let weight = (1.0 + n.ln()) * (total / papers as f64).ln();
                length += weight * weight;
                if papers > 1 && weight > 0.0 {
                    let next = places.len();
                    own.push((*places.entry(word).or_insert(next), weight));
                }
            }
            let length = length.sqrt().max(f64::MIN_POSITIVE);
            own.iter_mut().for_each(|(_, w)| *w /= length);
            own.sort_by_key(|(word, _)| *word);
            weighted.push(own);
        }
        let mut having = vec![Vec::new(); places.len()];
        for (paper, words) in weighted.iter().enumerate() {
            for &(word, weight) in words {
                having[word].push((paper, weight));
            }
        }
        Self {
            papers: weighted,
            having,
        }
    }

    /// 0 for nothing in common, 1 for the same words.
    pub fn between(&self, a: usize, b: usize) -> f64 {
        let theirs = &self.papers[b];
        let weight = |word| theirs.binary_search_by_key(&word, |(w, _)| *w);
        self.papers[a]
            .iter()
            .filter_map(|(word, w)| weight(*word).ok().map(|i| w * theirs[i].1))
            .sum()
    }

    /// The other papers that have something in common with one, most alike
    /// first.
    pub fn nearest(&self, paper: usize, wanted: impl Fn(usize) -> bool) -> Vec<(usize, f64)> {
        let mut sums = vec![0.0; self.papers.len()];
        for &(word, weight) in &self.papers[paper] {
            for &(other, theirs) in &self.having[word] {
                sums[other] += weight * theirs;
            }
        }
        let mut found: Vec<(usize, f64)> = sums
            .into_iter()
            .enumerate()
            .filter(|(other, sum)| *other != paper && *sum > 0.0 && wanted(*other))
            .collect();
        found.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
        found
    }
}
