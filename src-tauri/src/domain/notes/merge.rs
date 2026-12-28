//! Two changes of one note, made at the same time in two programs, as one
//! text: a plain three-way merge by lines (diffy), as Git does.

/// `ours` and `theirs` were both made from `common`. None when they changed
/// the same place, or places that touch, so that someone has to look.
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
    fn the_same_place_is_left_to_the_user() {
        assert_eq!(merge("a\nb\nc", "a\nx\nc", "a\ny\nc"), None);
        assert_eq!(merge("a\n", "a\nmine\n", "a\ntheirs\n"), None);
        assert_eq!(merge("a\nb\n", "a\nb\nc\n", ""), None);
    }
}
