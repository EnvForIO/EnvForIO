//! The lines of a map: each paper to the few it is most alike.

use std::collections::{BTreeMap, HashMap, HashSet};

use super::{coupling, ref_set, rounded, Work};

/// Lines each paper asks for. More make a ball of wool, fewer let groups
/// fall apart.
const EACH: usize = 3;
/// For a paper alike to none: it is on the map because of the centre.
const LONE: f64 = 0.05;

/// Pairs of ids with their likeness (0..=1). `on_map` starts with the
/// centre. Being cited together is counted over `pool`, everything read.
pub fn links(on_map: &[&Work], pool: &[Work]) -> Vec<(String, String, f64)> {
    let places: HashMap<&str, usize> = on_map
        .iter()
        .enumerate()
        .map(|(i, w)| (w.id.as_str(), i))
        .collect();
    let n = on_map.len();
    let mut cited = vec![0_usize; n];
    let mut together = vec![vec![0_usize; n]; n]; // [smaller place][larger place]
    for work in pool {
        let mut here: Vec<usize> = ref_set(work)
            .iter()
            .filter_map(|r| places.get(r).copied())
            .collect();
        here.sort_unstable();
        for (k, &i) in here.iter().enumerate() {
            cited[i] += 1;
            for &j in &here[k + 1..] {
                together[i][j] += 1;
            }
        }
    }

    let refs: Vec<HashSet<&str>> = on_map.iter().map(|w| ref_set(w)).collect();
    let likeness = |a: usize, b: usize| {
        let (i, j) = (a.min(b), a.max(b));
        let co_cited = match together[i][j] {
            0 | 1 => 0.0,
            t => t as f64 / ((cited[i] * cited[j]) as f64).sqrt(),
        };
        (coupling(&refs[i], &refs[j]) + co_cited) / 2.0
    };

    let mut kept = BTreeMap::new(); // sorted: the same map draws the same
    for i in 0..n {
        let mut others: Vec<(usize, f64)> = (0..n)
            .filter(|&j| j != i)
            .map(|j| (j, likeness(i, j)))
            .filter(|(_, w)| *w > 0.0)
            .collect();
        others.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
        others.truncate(EACH);
        if others.is_empty() && i > 0 {
            others.push((0, LONE));
        }
        for (j, weight) in others {
            kept.insert((i.min(j), i.max(j)), weight);
        }
    }
    kept.into_iter()
        .map(|((i, j), w)| (on_map[i].id.clone(), on_map[j].id.clone(), rounded(w)))
        .collect()
}
