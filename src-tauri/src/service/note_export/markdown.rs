//! A note as a Markdown file of its own: the text as it is. Only this
//! changes, so that the copy says the same in its new place:
//!
//! - the paths of its pictures
//! - an old key of a paper that is cited by its new one, too
//! - a space around a citation that touches Chinese or Japanese words, which
//!   EnvForIO reads without one and Pandoc does not

use std::ops::Range;

use super::differences::{Difference, DifferenceKind, Differences};
use super::latex::Picture;
use super::papers::Papers;
use crate::domain::find::words::is_unspaced;
use crate::domain::notes::links::{self, Kind};
use crate::domain::notes::places::escaped;

pub struct Markdown {
    pub text: String,
    pub differences: Vec<Difference>,
}

pub fn markdown(note: &str, papers: &Papers, picture: &dyn Fn(&str) -> Picture) -> Markdown {
    let mut differences = Differences::default();
    let mut edits: Vec<(Range<usize>, String)> = cites(note, papers);
    for link in links::find(note).links {
        if !note[link.whole.clone()].starts_with('!') || link.target.is_empty() {
            continue; // `![[#Heading]]` is a part of the note itself
        }
        let (from, to) = (link.whole.start, link.whole.end);
        let Picture::At(path) = picture(&link.target) else {
            differences.add(DifferenceKind::MissingImages, &link.target, from, to);
            continue;
        };
        if path == link.target {
            continue; // it goes along
        }
        differences.add(DifferenceKind::ImagesStay, &link.target, from, to);
        edits.push(match link.kind {
            Kind::Markdown { angle: true } => (link.at, path),
            Kind::Markdown { angle: false } => (link.at, escaped(&path)),
            Kind::Wiki => {
                let words = (link.label != link.at).then_some(&note[link.label.clone()]);
                let words = words.unwrap_or_default();
                (link.whole, format!("![{words}]({})", escaped(&path)))
            }
            Kind::Cite => continue,
        });
    }
    // From the end, so that the places before stay right.
    edits.sort_by_key(|(range, _)| (range.start, range.end));
    let mut text = note.to_string();
    for (range, new) in edits.into_iter().rev() {
        text.replace_range(range, &new);
    }
    Markdown {
        text,
        differences: differences.listed(note),
    }
}

fn cites(note: &str, papers: &Papers) -> Vec<(Range<usize>, String)> {
    let mut edits = Vec::new();
    for cite in links::cites(note) {
        for part in &cite.parts {
            let key = papers.key(&part.key);
            if key != part.key {
                let written = match note[part.at.clone()].starts_with("@{") {
                    true => format!("@{{{key}}}"),
                    false => format!("@{key}"),
                };
                edits.push((part.at.clone(), written));
            }
        }
        if cite.is_bracketed {
            continue;
        }
        let start = cite.whole.start;
        if note[..start].ends_with(is_unspaced) {
            edits.push((start..start, " ".into()));
        }
        let end = cite.parts.last().map_or(cite.whole.end, |part| part.at.end);
        // `@{key}` ends by itself.
        if !note[..end].ends_with('}') && note[end..].starts_with(is_unspaced) {
            edits.push((end..end, " ".into()));
        }
    }
    edits
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_ways_to_pictures_change() {
        let note = "a $x_1$ [[b]] [@c] ![p](a%20b.png)\n![[plot.png|My plot]] ![](<c d.png>)\n\
                    `![](x.png)` ![w](https://a.b/c.png) ![](gone.png)";
        let picture = |path: &str| match path {
            "gone.png" => Picture::Missing,
            path => Picture::At(format!("../n/{path}")),
        };
        let made = markdown(note, &Papers::default(), &picture);
        assert_eq!(
            made.text,
            "a $x_1$ [[b]] [@c] ![p](../n/a%20b.png)\n![My plot](../n/plot.png) ![](<../n/c d.png>)\n\
             `![](x.png)` ![w](https://a.b/c.png) ![](gone.png)"
        );
        let kinds: Vec<_> = made.differences.iter().map(|d| (d.kind, d.count)).collect();
        assert_eq!(
            kinds,
            [
                (DifferenceKind::MissingImages, 1),
                (DifferenceKind::ImagesStay, 3)
            ]
        );
    }

    #[test]
    fn citations_that_pandoc_reads_too() {
        let mut papers = Papers::default();
        papers.renamed.insert("old".into(), "new".into());
        let text = |note| markdown(note, &papers, &|_| Picture::Missing).text;
        assert_eq!(
            text("正如@chen2023指出，见[@陈2023；]和@old。`是@old的`"),
            "正如 @chen2023 指出，见[@陈2023；]和 @new。`是@old的`"
        );
        assert_eq!(
            text("[@old; @{old}, p. 4] a @old."),
            "[@new; @{new}, p. 4] a @new."
        );
        assert_eq!(text("正如 @{chen2023}指出"), "正如 @{chen2023}指出");
        assert_eq!(text("由@eq:a可知 @b [p. 1]的"), "由 @eq:a 可知 @b [p. 1]的");
    }
}
