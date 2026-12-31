//! What to rewrite when headings of a note get other words, so that the links
//! to them still lead there. Only what is behind the `#` changes, and only in
//! links that led to one of them, or past it to one below, and do not any
//! more. All in one go: headings can have changed their words with each other.

use std::collections::BTreeSet;

use super::headings::{find as find_heading, link_to, linkable, slug, way, Heading};
use super::links::{find, Found, Kind, Link};
use super::moves::Relinked;
use super::places::escaped;

/// The headings of a note before and after some of them were changed.
#[derive(Debug, Clone)]
pub struct Retitled<'a> {
    pub before: &'a [Heading],
    pub after: &'a [Heading],
    /// For each of `before` its place in `after`; None when it is gone.
    pub now: Vec<Option<usize>>,
}

/// A link that does not lead where it led.
struct Astray {
    to: usize, // in `before`
    /// What it has to say behind its `#`; None when no words lead there.
    written: Option<String>,
}

impl Retitled<'_> {
    /// None for a link that still leads where it led, or led nowhere.
    fn astray(&self, link: &Link, text: &str) -> Option<Astray> {
        let section = link.section(text)?;
        let led = way(self.before, &section)?;
        let to = *led.last()?;
        let is = self.now[to]?; // gone: there is nothing to lead to
        let now: Option<Vec<usize>> = led.iter().map(|index| self.now[*index]).collect();
        let still = way(self.after, &section);
        let is_fine = match &now {
            Some(_) => still == now,
            None => still.is_some_and(|way| way.last() == Some(&is)),
        };
        if is_fine {
            return None;
        }
        let written = self.written(link, &section, &led, is);
        Some(Astray { to, written })
    }

    fn written(&self, link: &Link, section: &str, led: &[usize], is: usize) -> Option<String> {
        let (old, new) = (&self.before[*led.last()?].words, &self.after[is].words);
        let is_address = matches!(link.kind, Kind::Markdown { .. });
        if is_address && section == slug(old) && section != *old {
            return Some(slug(new));
        }
        let parts = section.split('#').map(str::trim);
        let parts: Vec<&str> = parts.filter(|part| !part.is_empty()).collect();
        // Past a changed one to one below it: the way stays as it is written.
        if old == new && parts.len() == led.len() {
            let parts = parts.iter().zip(led).map(|(part, index)| {
                let now = self.now[*index].map(|now| &self.after[now].words);
                match now.filter(|now| **now != self.before[*index].words) {
                    Some(now) => linkable(now),
                    None => part.to_string(),
                }
            });
            let parts: Vec<String> = parts.filter(|part| !part.is_empty()).collect();
            let written = parts.join("#");
            if find_heading(self.after, &written) == Some(is) {
                return Some(written);
            }
        }
        link_to(self.after, is)
    }
}

/// For one note: `leads` tells the links to the note the headings are in.
pub fn retitle(
    change: &Retitled,
    text: &str,
    found: &Found,
    leads: impl Fn(&Link) -> bool,
) -> Relinked {
    let new = |link: &&Link| {
        let astray = Some(link).filter(|l| leads(l));
        let astray = astray.and_then(|l| change.astray(l, text))?;
        Some(astray.written.map(|written| match link.kind {
            Kind::Markdown { angle: false } => escaped(&written),
            _ => written,
        }))
    };
    let mut result = Relinked {
        is_unsure: found.unsure.iter().any(|link| new(&link).is_some()),
        ..Relinked::default()
    };
    let mut out = String::new();
    let mut done = 0;
    for link in &found.links {
        let (Some(written), Some(at)) = (new(&link), link.heading.clone()) else {
            continue;
        };
        let Some(written) = written else {
            result.is_unsure = true;
            continue;
        };
        if at.start < done {
            continue;
        }
        let before = &text[link.goal()];
        let target = &text[link.at.start..at.start];
        let swap = (before.to_string(), format!("{target}{written}"));
        result.swaps.push(swap);
        out.push_str(&text[done..at.start]);
        out.push_str(&written);
        done = at.end;
    }
    if done == 0 {
        return result;
    }
    out.push_str(&text[done..]);
    // Read again, there must be the same links to the same notes.
    let again = find(&out).links;
    let is_same = |(before, now): (&Link, &Link)| {
        before.target == now.target && before.heading.is_some() == now.heading.is_some()
    };
    if again.len() != found.links.len() || !found.links.iter().zip(&again).all(is_same) {
        return Relinked {
            is_unsure: true,
            ..Relinked::default()
        };
    }
    result.text = Some(out);
    result
}

/// How many links in it `retitle` would change, or would have to; the
/// headings they lead to are put `into` the others.
pub fn count(
    change: &Retitled,
    text: &str,
    links: &[Link],
    leads: impl Fn(&Link) -> bool,
    into: &mut BTreeSet<usize>,
) -> usize {
    let astray = links.iter().filter(|link| leads(link));
    let astray = astray.filter_map(|link| change.astray(link, text));
    astray.map(|astray| into.insert(astray.to)).count()
}

#[cfg(test)]
mod tests {
    use super::super::headings::read;
    use super::*;

    /// `text` after the note "N" went from `before` to `after`.
    fn go(before: &str, after: &str, text: &str) -> String {
        let all = |text: &str| -> Vec<Heading> { read(text).into_iter().map(|h| h.0).collect() };
        let (before, after) = (all(before), all(after));
        let change = Retitled {
            now: (0..before.len()).map(Some).collect(),
            before: &before,
            after: &after,
        };
        let leads = |link: &Link| matches!(link.target.as_str(), "N" | "N.md");
        let made = retitle(&change, text, &find(text), leads);
        assert_eq!(
            count(
                &change,
                text,
                &find(text).links,
                leads,
                &mut BTreeSet::new()
            ),
            made.swaps.len()
        );
        made.text.unwrap_or_else(|| text.into())
    }

    #[test]
    fn only_links_to_that_heading_change() {
        let made = go(
            "# Data\n## Loss",
            "# Data\n## The loss | L",
            "[[N#Loss]] [[N#loss|words]] [[N#Data#Loss]] [[N]] [[N#Data]] [[M#Loss]] Loss \
             `[[N#Loss]]` [a](N.md#Loss) [a](N.md#loss) [a](<N.md#Loss>)",
        );
        assert_eq!(
            made,
            "[[N#The loss L]] [[N#The loss L|words]] [[N#The loss L]] [[N]] [[N#Data]] [[M#Loss]] Loss \
             `[[N#Loss]]` [a](N.md#The%20loss%20L) [a](N.md#the-loss--l) [a](<N.md#The loss L>)"
        );
    }

    #[test]
    fn links_past_it_keep_their_way() {
        let (before, after) = ("# A\n## Loss\n# B\n## Loss", "# A\n## Loss\n# C\n## Loss");
        assert_eq!(
            go(before, after, "[[N#B#Loss]] [[N#A#Loss]]"),
            "[[N#C#Loss]] [[N#A#Loss]]"
        );
    }

    #[test]
    fn of_two_with_the_same_words() {
        // The first gets others: links meant that one, not the second.
        assert_eq!(go("# A\n# A", "# B\n# A", "[[N#A]]"), "[[N#B]]");
        // The second: links meant the first.
        assert_eq!(go("# A\n# A", "# A\n# B", "[[N#A]]"), "[[N#A]]");
        // It gets the words of one before it.
        let (before, after) = ("# A\n# B\n## C", "# A\n# B\n## A");
        assert_eq!(go(before, after, "[[N#C]]"), "[[N#B#A]]");
    }

    #[test]
    fn several_at_once() {
        let (before, after) = ("# A\n## Loss\n# B", "# C\n## Cost\n# D");
        assert_eq!(
            go(before, after, "[[N#A]] [[N#Loss]] [[N#A#Loss|x]] [[N#B]]"),
            "[[N#C]] [[N#Cost]] [[N#Cost|x]] [[N#D]]"
        );
        // They change their words with each other.
        assert_eq!(
            go("# A\n# B", "# B\n# A", "[[N#A]] [[N#B]]"),
            "[[N#B]] [[N#A]]"
        );
        assert_eq!(
            go(
                "# A\n## Loss\n# B\n## Loss",
                "# B\n## Loss\n# A\n## Loss",
                "[[N#B#Loss]]"
            ),
            "[[N#A#Loss]]"
        );
    }

    #[test]
    fn a_heading_that_is_gone_or_cannot_be_linked_to() {
        let all = |words: &[&str]| -> Vec<Heading> {
            let words = words.iter().map(|words| words.to_string());
            words.map(|words| Heading { level: 1, words }).collect()
        };
        let (before, after) = (all(&["A", "B", "C"]), all(&["Same", "Same"]));
        let change = Retitled {
            before: &before,
            after: &after,
            now: vec![None, Some(0), Some(1)],
        };
        let text = "[[N#A]] [[N#B]] [[N#C]]";
        let mut headings = BTreeSet::new();
        assert_eq!(
            count(&change, text, &find(text).links, |_| true, &mut headings),
            2
        );
        assert_eq!(headings.into_iter().collect::<Vec<_>>(), [1, 2]);
        let made = retitle(&change, text, &find(text), |_| true);
        assert_eq!(made.text.as_deref(), Some("[[N#A]] [[N#Same]] [[N#C]]"));
        assert!(made.is_unsure); // the second of two is named to the user
    }

    #[test]
    fn signs_that_a_link_does_not_have_change_nothing() {
        assert_eq!(go("# A b", "# A, b!", "[[N#A b]]"), "[[N#A b]]");
    }
}
