//! Which items of Zotero are one paper, and which paper in EnvForIO that is.

use std::collections::{HashMap, HashSet};

/// What a paper or an item can be recognised by.
#[derive(Debug, Clone, Default)]
pub struct Ids {
    pub key: Option<String>, // Zotero's; every item has one
    pub doi: Option<String>,
    pub arxiv_id: Option<String>,
    pub pdf_key: Option<String>, // of an item
}

/// For each item the place of the first one that is the same paper, by DOI
/// or arXiv id; its own where it is the first. The same paper also when only
/// a third one connects them (one has the DOI, one the arXiv id, one both).
pub fn works(items: &[Ids]) -> Vec<usize> {
    fn first(of: &mut [usize], mut i: usize) -> usize {
        while of[i] != i {
            of[i] = of[of[i]];
            i = of[i];
        }
        i
    }
    let mut of: Vec<usize> = (0..items.len()).collect();
    let mut seen: HashMap<(&str, &str), usize> = HashMap::new();
    for (i, item) in items.iter().enumerate() {
        for (kind, id) in [("doi", &item.doi), ("arxiv", &item.arxiv_id)] {
            let Some(id) = id else { continue };
            let other = *seen.entry((kind, id)).or_insert(i);
            let (a, b) = (first(&mut of, i), first(&mut of, other));
            of[a.max(b)] = a.min(b);
        }
    }
    (0..items.len()).map(|i| first(&mut of, i)).collect()
}

/// Which paper (by its id) is which item (by its key): the item it was
/// before; else the one that this item, then a file without details, is now
/// the PDF of; else the one with its DOI, else with its arXiv id. Where
/// Zotero has a paper several times the first item counts, and where two
/// papers would be one item the other paper stays as it is.
pub fn pair(papers: &[(i64, Ids)], items: &[Ids], works: &[usize]) -> Vec<(i64, String)> {
    type Rule = [fn(&Ids) -> Option<&str>; 2]; // of a paper, of an item
    let key = |i: usize| items[i].key.clone().unwrap_or_default();
    let rules: [Rule; 4] = [
        [|p| p.key.as_deref(), |i| i.key.as_deref()],
        [|p| p.key.as_deref(), |i| i.pdf_key.as_deref()],
        [|p| p.doi.as_deref(), |i| i.doi.as_deref()],
        [|p| p.arxiv_id.as_deref(), |i| i.arxiv_id.as_deref()],
    ];
    let mut pairs: HashMap<i64, String> = HashMap::new();
    let mut used: HashSet<usize> = HashSet::new(); // works
    for (rule, [of_paper, of_item]) in rules.iter().enumerate() {
        let mut found: HashMap<&str, usize> = HashMap::new();
        for (i, item) in items.iter().enumerate() {
            if let Some(value) = of_item(item) {
                found.entry(value).or_insert(i);
            }
        }
        for (id, ids) in papers {
            let Some(&i) = of_paper(ids).and_then(|value| found.get(value)) else {
                continue;
            };
            let known = rule == 0; // stays, also if another paper is a copy of it
            if pairs.contains_key(id) || (used.contains(&works[i]) && !known) {
                continue;
            }
            used.insert(works[i]);
            pairs.insert(*id, key(if known { i } else { works[i] }));
        }
    }
    pairs.into_iter().collect()
}
