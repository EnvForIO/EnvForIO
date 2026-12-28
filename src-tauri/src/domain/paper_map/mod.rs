//! Which papers belong on the map of a paper, and how they are tied.
//!
//! Two papers are close when they cite the same works (bibliographic
//! coupling, https://doi.org/10.1002/asi.5090140103) or are cited together
//! (co-citation, https://doi.org/10.1002/asi.4630240406). Citing each other
//! counts only a little: a paper cites many works that are not about its topic.
//! Connected Papers names the same two ideas but not its formula, so a map
//! here is alike, not equal.

mod links;

use std::collections::{HashMap, HashSet};

pub use links::links;

/// Papers around the one in the centre.
const ON_MAP: usize = 36;
const BESIDE_MAP: usize = 10; // in each of the two lists
const RARE_REFS: usize = 25;
/// Added to the number of citing papers read: with only a handful of them,
/// two that happen to cite the same tool must not make it look close.
const FEW_CITERS: f64 = 10.0;
const DIRECT: f64 = 0.03;

/// A paper as far as closeness needs it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Work {
    pub id: String,
    pub title: String,
    pub year: Option<i64>,
    pub cited: i64,
    pub refs: Vec<String>, // ids of the works it cites, each once
}

fn overlap(a: &HashSet<&str>, b: &HashSet<&str>) -> usize {
    let (small, large) = if a.len() < b.len() { (a, b) } else { (b, a) };
    small.iter().filter(|r| large.contains(*r)).count()
}

/// Shared references as a cosine. One shared reference alone says nothing:
/// everybody cites Adam.
fn coupling(a: &HashSet<&str>, b: &HashSet<&str>) -> f64 {
    let shared = overlap(a, b);
    if shared < 2 {
        return 0.0;
    }
    shared as f64 / ((a.len() * b.len()) as f64).sqrt()
}

/// Three decimals: enough to order by, and the same after a trip through JSON.
fn rounded(x: f64) -> f64 {
    (x * 1000.0).round() / 1000.0
}

fn ref_set(work: &Work) -> HashSet<&str> {
    work.refs.iter().map(String::as_str).collect()
}

/// Titles compared by their letters and digits, in any script.
pub fn title_key(title: &str) -> String {
    title
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

// ---------------------------------------------------------------------------
// What to read next

/// The centre's least cited references: whoever cites one of these too works
/// on the same thing, which citing a textbook would not show.
pub fn rare_refs(centre: &Work, pool: &[Work]) -> Vec<String> {
    let refs = ref_set(centre);
    let mut found: Vec<&Work> = pool
        .iter()
        .filter(|w| refs.contains(w.id.as_str()) && w.cited > 1)
        .collect();
    found.sort_by(|a, b| a.cited.cmp(&b.cited).then_with(|| a.id.cmp(&b.id)));
    found.iter().take(RARE_REFS).map(|w| w.id.clone()).collect()
}

/// How many of `works` cite each id.
fn cited_by<'a>(works: impl IntoIterator<Item = &'a Work>) -> HashMap<&'a str, usize> {
    let mut counts = HashMap::new();
    for work in works {
        for id in ref_set(work) {
            *counts.entry(id).or_insert(0) += 1;
        }
    }
    counts
}

/// Most counted first; equal counts by id, so the order never changes.
fn ranked(counts: HashMap<&str, usize>, least: usize) -> Vec<(String, usize)> {
    let mut list: Vec<(String, usize)> = counts
        .into_iter()
        .filter(|(_, n)| *n >= least)
        .map(|(id, n)| (id.to_string(), n))
        .collect();
    list.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    list
}

/// The works most often cited together with the centre that are not read yet.
pub fn unread_co_cited(centre: &Work, citers: &[Work], pool: &[Work], most: usize) -> Vec<String> {
    let read: HashSet<&str> = pool.iter().map(|w| w.id.as_str()).collect();
    ranked(cited_by(citers), 2)
        .into_iter()
        .map(|(id, _)| id)
        .filter(|id| *id != centre.id && !read.contains(id.as_str()))
        .take(most)
        .collect()
}

// ---------------------------------------------------------------------------
// Choosing

/// The papers closest to the centre with their closeness, closest first and
/// scaled so the closest has 1. `citers` is a sample of the papers citing it.
pub fn choose<'a>(centre: &Work, pool: &'a [Work], citers: &[Work]) -> Vec<(&'a Work, f64)> {
    let refs = ref_set(centre);
    let together = cited_by(citers);
    let score = |w: &Work| {
        let theirs = ref_set(w);
        let co_cited = match together.get(w.id.as_str()) {
            Some(&n) if n >= 2 => {
                // As a cosine, so a paper everybody cites is not close to
                // everything. The gain for a little-cited one is capped: from
                // a sample its share is only a rough guess.
                let fame = (centre.cited.max(1) as f64 / w.cited.max(1) as f64).sqrt();
                n as f64 / (citers.len() as f64 + FEW_CITERS) * fame.min(2.0)
            }
            _ => 0.0,
        };
        let direct = refs.contains(w.id.as_str()) || theirs.contains(centre.id.as_str());
        coupling(&refs, &theirs) + co_cited + if direct { DIRECT } else { 0.0 }
    };
    let mut scored: Vec<(&Work, f64)> = pool
        .iter()
        .map(|w| (w, score(w)))
        .filter(|(_, s)| *s > 0.0)
        .collect();
    scored.sort_by(|(a, x), (b, y)| {
        y.total_cmp(x)
            .then_with(|| b.cited.cmp(&a.cited))
            .then_with(|| a.id.cmp(&b.id))
    });

    // OpenAlex can hold a preprint and its publication as two works.
    let mut titles = HashSet::from([title_key(&centre.title), String::new()]);
    scored.retain(|(w, _)| w.id != centre.id && titles.insert(title_key(&w.title)));
    scored.truncate(ON_MAP);
    let best = scored.first().map_or(1.0, |(_, s)| *s);
    scored
        .into_iter()
        .map(|(w, s)| (w, rounded(s / best)))
        .collect()
}

// ---------------------------------------------------------------------------
// Beside the map

/// The works most papers on the map cite, with how many do. The centre is
/// left out: that its neighbours cite it is no news.
pub fn earlier(centre: &Work, on_map: &[&Work]) -> Vec<(String, usize)> {
    let mut list = ranked(cited_by(on_map.iter().copied()), 3);
    list.retain(|(id, _)| *id != centre.id);
    list.truncate(BESIDE_MAP);
    list
}

/// Papers newer than the centre that cite the most papers on the map,
/// with how many: surveys and what the field became.
pub fn later(centre: &Work, on_map: &[&Work], candidates: &[Work]) -> Vec<(String, usize)> {
    let ids: HashSet<&str> = on_map.iter().map(|w| w.id.as_str()).collect();
    let mut titles: HashSet<String> = on_map.iter().map(|w| title_key(&w.title)).collect();
    titles.insert(String::new());
    let mut found: Vec<(&Work, usize)> = candidates
        .iter()
        .filter(|w| !ids.contains(w.id.as_str()) && w.year >= centre.year)
        .map(|w| (w, overlap(&ids, &ref_set(w))))
        .filter(|(_, n)| *n >= 3)
        .collect();
    found.sort_by(|(a, x), (b, y)| {
        y.cmp(x)
            .then_with(|| b.cited.cmp(&a.cited))
            .then_with(|| a.id.cmp(&b.id))
    });
    found.retain(|(w, _)| titles.insert(title_key(&w.title)));
    found.truncate(BESIDE_MAP);
    found.into_iter().map(|(w, n)| (w.id.clone(), n)).collect()
}

#[cfg(test)]
mod tests;
