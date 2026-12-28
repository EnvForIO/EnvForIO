//! How the papers of a library are tied: by citing each other (`citations`,
//! found in their full texts) and by what they are about (`likeness`, from
//! titles and abstracts). Nothing here needs a connection.

mod citations;
mod likeness;

use std::collections::{BTreeMap, HashSet};

pub use citations::Finder;
pub use likeness::Likeness;

/// Papers around the one in the centre.
const ON_MAP: usize = 36;
/// Lines each paper asks for to papers alike, besides its citations. More
/// make a ball of wool.
const EACH: usize = 2;
/// Two papers that cite each other have 0.1 in the middle, two picked at
/// random 0.01 (measured on a library of 600).
const ALIKE: f64 = 0.1;
/// Around a paper with few ties, the most alike are shown down to this, so
/// that it hardly ever stands alone.
const FAINT: f64 = 0.04;
const FEW: usize = 10;
const CITES: f64 = 0.5; // closeness that a citation is worth
const SHARED: f64 = 0.06; // and each paper tied to both, up to five

/// Papers are places in one list; `cites` has (citing, cited), each once.
pub struct Library<'a> {
    pub likeness: &'a Likeness,
    pub cites: &'a [(usize, usize)],
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Tie {
    pub a: usize,
    pub b: usize,
    pub weight: f64,
    pub cites: bool, // a cites b
}

impl Library<'_> {
    /// The lines between the papers of a map: every citation, and each paper
    /// to the few it is most alike.
    pub fn ties(&self, on_map: &[usize]) -> Vec<Tie> {
        let here: HashSet<usize> = on_map.iter().copied().collect();
        let mut ties = BTreeMap::new(); // sorted: the same map draws the same
        for &(a, b) in self.cites {
            if here.contains(&a) && here.contains(&b) && !ties.contains_key(&(b, a)) {
                let weight = rounded(0.5 + self.likeness.between(a, b).min(0.5));
                let cites = true;
                ties.insert(
                    (a, b),
                    Tie {
                        a,
                        b,
                        weight,
                        cites,
                    },
                );
            }
        }
        for &a in on_map {
            let alike = self.likeness.nearest(a, |b| here.contains(&b));
            for (b, likeness) in alike.into_iter().take(EACH) {
                let (a, b) = (a.min(b), a.max(b));
                if likeness < ALIKE || ties.contains_key(&(a, b)) || ties.contains_key(&(b, a)) {
                    continue;
                }
                let weight = rounded(likeness.min(0.5));
                let cites = false;
                ties.insert(
                    (a, b),
                    Tie {
                        a,
                        b,
                        weight,
                        cites,
                    },
                );
            }
        }
        ties.into_values().collect()
    }

    /// The lines of a map around its first paper: as `ties`, and whatever is
    /// tied to nothing else is tied to the centre, the reason it is there.
    pub fn ties_around(&self, on_map: &[usize]) -> Vec<Tie> {
        let mut ties = self.ties(on_map);
        let tied: HashSet<usize> = ties.iter().flat_map(|t| [t.a, t.b]).collect();
        let Some((&centre, others)) = on_map.split_first() else {
            return ties;
        };
        for &paper in others.iter().filter(|p| !tied.contains(p)) {
            ties.push(Tie {
                a: centre,
                b: paper,
                weight: rounded(self.likeness.between(centre, paper).min(0.5)),
                cites: false,
            });
        }
        ties
    }

    /// The papers closest to `centre` with their closeness, closest first
    /// and scaled so that the closest has 1.
    pub fn around(&self, centre: usize) -> Vec<(usize, f64)> {
        let mut tied: BTreeMap<usize, HashSet<usize>> = BTreeMap::new();
        for &(a, b) in self.cites {
            tied.entry(a).or_default().insert(b);
            tied.entry(b).or_default().insert(a);
        }
        let none = HashSet::new();
        let mine = tied.get(&centre).unwrap_or(&none);
        let mut scores: BTreeMap<usize, f64> = BTreeMap::new();
        for (paper, likeness) in self.likeness.nearest(centre, |_| true) {
            if likeness >= ALIKE || (likeness >= FAINT && scores.len() < FEW) {
                scores.insert(paper, likeness);
            }
        }
        for (&paper, theirs) in tied.iter().filter(|(p, _)| **p != centre) {
            let direct = if mine.contains(&paper) { CITES } else { 0.0 };
            let shared = mine.intersection(theirs).count().min(5) as f64 * SHARED;
            // One paper that both cite says little.
            if direct > 0.0 || shared > SHARED || scores.contains_key(&paper) {
                *scores.entry(paper).or_default() += direct + shared;
            }
        }
        let mut list: Vec<(usize, f64)> = scores.into_iter().collect();
        list.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
        list.truncate(ON_MAP);
        let best = list.first().map_or(1.0, |(_, s)| *s);
        list.iter().map(|(p, s)| (*p, rounded(s / best))).collect()
    }
}

/// Three decimals are enough to draw and to order by.
fn rounded(x: f64) -> f64 {
    (x * 1000.0).round() / 1000.0
}

#[cfg(test)]
mod tests;
