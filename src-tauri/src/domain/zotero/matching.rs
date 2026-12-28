//! Which paper in EnvForIO is which item in Zotero.

use std::collections::{HashMap, HashSet};

/// What a paper or an item can be recognised by.
#[derive(Debug, Clone, Default)]
pub struct Ids {
    pub key: Option<String>, // Zotero's; every item has one
    pub doi: Option<String>,
    pub arxiv_id: Option<String>,
}

/// Which paper (by its id) is which item (by its key): the item it was
/// before, else the one with its DOI, else the one with its arXiv id. Each
/// is matched once, so where Zotero has a paper twice the first item counts,
/// and where one item fits two papers the other paper stays as it is.
pub fn pair(papers: &[(i64, Ids)], items: &[Ids]) -> Vec<(i64, String)> {
    let rules: [fn(&Ids) -> Option<&str>; 3] = [
        |ids| ids.key.as_deref(),
        |ids| ids.doi.as_deref(),
        |ids| ids.arxiv_id.as_deref(),
    ];
    let mut pairs: HashMap<i64, String> = HashMap::new();
    let mut used: HashSet<&str> = HashSet::new();
    for rule in rules {
        let mut free: HashMap<&str, &str> = HashMap::new();
        for item in items {
            let Some(key) = item.key.as_deref().filter(|k| !used.contains(k)) else {
                continue;
            };
            if let Some(value) = rule(item) {
                free.entry(value).or_insert(key);
            }
        }
        for (id, ids) in papers {
            if pairs.contains_key(id) {
                continue;
            }
            if let Some(key) = rule(ids).and_then(|value| free.remove(value)) {
                used.insert(key);
                pairs.insert(*id, key.to_string());
            }
        }
    }
    pairs.into_iter().collect()
}
