//! Two changes of one note, made at the same time in two programs, as one
//! text: a plain three-way merge by lines (diffy), as Git does.

use std::collections::HashMap;

/// With more lines changed, comparing takes long, and there is hardly a place
/// left that only one of two has changed.
const MOST_CHANGED: usize = 4000;

/// Whether that many lines are other ones.
pub fn is_too_far(a: &str, b: &str) -> bool {
    let mut lines: HashMap<&str, i32> = HashMap::new();
    a.split('\n')
        .for_each(|line| *lines.entry(line).or_default() += 1);
    b.split('\n')
        .for_each(|line| *lines.entry(line).or_default() -= 1);
    let changed: u32 = lines.values().map(|count| count.unsigned_abs()).sum();
    changed as usize > MOST_CHANGED
}

/// `ours` and `theirs` were both made from `common`. None when they changed
/// the same place, or places that touch, or most of the text, so that someone
/// has to look.
pub fn merge(common: &str, ours: &str, theirs: &str) -> Option<String> {
    if theirs == common || ours == theirs {
        return Some(ours.to_string());
    }
    if ours == common {
        return Some(theirs.to_string());
    }
    // An emptied file is no edit to follow into: more likely half a save.
    if theirs.trim().is_empty() || ours.trim().is_empty() {
        return None;
    }
    if is_too_far(common, ours) || is_too_far(common, theirs) {
        return None;
    }
    diffy::merge(common, ours, theirs).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn changes_in_different_places_are_both_kept() {
        let common = "# Run\none\ntwo\nthree\nfour\n";
        let ours = "# Run 14\none\ntwo\nthree\nfour\n";
        let theirs = "# Run\none\ntwo\nthree\nfour\nfive\n";
        let both = "# Run 14\none\ntwo\nthree\nfour\nfive\n";
        assert_eq!(merge(common, ours, theirs).as_deref(), Some(both));
        assert_eq!(merge(common, theirs, ours).as_deref(), Some(both));
        // Without a line end at the end, and with a line taken out.
        assert_eq!(
            merge("a\nb\nc\nd\ne", "A\nb\nc\nd\ne", "a\nb\nc\ne").as_deref(),
            Some("A\nb\nc\ne")
        );
    }

    #[test]
    fn one_side_only_is_no_question() {
        assert_eq!(merge("a", "a", "b").as_deref(), Some("b"));
        assert_eq!(merge("a", "b", "a").as_deref(), Some("b"));
        assert_eq!(merge("a", "b", "b").as_deref(), Some("b"));
    }

    #[test]
    fn a_text_that_is_all_new_takes_no_time() {
        let line = |i: usize| format!("line {i} with some words\n");
        let common: String = (0..60_000).map(line).collect();
        let theirs = common.replace("line", "* line");
        let ours = common.replacen("words", "words typed", 1);
        let started = std::time::Instant::now();
        assert_eq!(merge(&common, &ours, &theirs), None);
        assert!(started.elapsed().as_secs() < 5);
        // A short one may be.
        assert!(!is_too_far("a", "b") && is_too_far(&common, &theirs));
    }

    #[test]
    fn the_same_place_is_left_to_the_user() {
        assert_eq!(merge("a\nb\nc", "a\nx\nc", "a\ny\nc"), None);
        assert_eq!(merge("a\n", "a\nmine\n", "a\ntheirs\n"), None);
        assert_eq!(merge("a\nb\n", "a\nb\nc\n", ""), None);
    }
}
