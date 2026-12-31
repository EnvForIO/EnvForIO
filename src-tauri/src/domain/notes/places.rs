//! Where a link leads, by the rules Obsidian follows, and how to write a
//! link that leads to a given file.
//!
//! `[[Name]]` finds, in this order: the file at that very path from the top;
//! one of that name in the linking note's folder or below it; the one with
//! the shortest path. `[text](path)` starts at the linking note's folder;
//! where nothing is there, it is read like a `[[link]]`, as Obsidian does.
//! Upper and lower case count as the same, as on Windows, and so do the two
//! ways to write a letter like é: as one sign, or as an e with an accent, as
//! names from a Mac are.

use std::collections::HashMap;

use icu_normalizer::ComposingNormalizerBorrowed;

use super::links::{Kind, Link};
use super::{file_name, folder_of, is_within, join, note_name, without_md};

/// What names are compared by. Never written anywhere.
pub fn folded(name: &str) -> String {
    let nfc = ComposingNormalizerBorrowed::new_nfc();
    nfc.normalize(&name.to_lowercase()).into_owned()
}

/// Every file by its path and by its name, both `folded`.
#[derive(Debug, Default)]
pub struct Places {
    paths: HashMap<String, Vec<String>>,
    names: HashMap<String, Vec<String>>, // notes without `.md`
}

impl Places {
    pub fn new<'a>(
        notes: impl Iterator<Item = &'a String>,
        files: impl Iterator<Item = &'a String>,
    ) -> Self {
        let mut places = Self::default();
        let notes = notes.map(|path| (path, note_name(path)));
        for (path, name) in notes.chain(files.map(|path| (path, file_name(path)))) {
            let slot = places.names.entry(folded(name)).or_default();
            slot.push(path.clone());
            let slot = places.paths.entry(folded(path)).or_default();
            slot.push(path.clone());
        }
        places
    }

    /// The file at a path, however its letters are cased and written.
    pub fn at(&self, path: &str) -> Option<&str> {
        let found = self.paths.get(&folded(path))?;
        // On Linux two files can differ in case only.
        let exact = found.iter().find(|p| *p == path);
        exact.or(found.first()).map(String::as_str)
    }

    /// The names of all files, `folded`, notes without `.md`.
    pub fn names(&self) -> impl Iterator<Item = &String> {
        self.names.keys()
    }

    fn note_or_file_at(&self, path: &str) -> Option<&str> {
        self.at(&format!("{path}.md")).or_else(|| self.at(path))
    }

    /// The file `link` in the note `from` leads to.
    pub fn resolve(&self, from: &str, link: &Link) -> Option<&str> {
        self.lookup(from, &link.kind, &link.target)
    }

    /// The file a `[[target]]` in the note `from` leads to.
    pub fn wiki(&self, from: &str, target: &str) -> Option<&str> {
        self.lookup(from, &Kind::Wiki, target)
    }

    /// The file a path in a Markdown link or image leads to, as written.
    pub fn written(&self, from: &str, path: &str) -> Option<&str> {
        let path = percent_encoding::percent_decode_str(path)
            .decode_utf8()
            .ok()?;
        self.lookup(from, &Kind::Markdown { angle: false }, &path)
    }

    /// Whether `link` leads somewhere as a plain path, which every other
    /// Markdown program understands too.
    pub fn is_plain_path(&self, from: &str, link: &Link) -> bool {
        matches!(link.kind, Kind::Markdown { .. }) && self.beside(from, &link.target).is_some()
    }

    fn beside(&self, from: &str, target: &str) -> Option<&str> {
        self.note_or_file_at(&relative(folder_of(from), target)?)
    }

    fn lookup(&self, from: &str, kind: &Kind, target: &str) -> Option<&str> {
        let beside = || self.beside(from, target);
        match kind {
            Kind::Markdown { .. } => {
                if let Some(found) = beside() {
                    return Some(found);
                }
            }
            Kind::Wiki if target.starts_with("./") || target.starts_with("../") => return beside(),
            Kind::Wiki => {}
            Kind::Cite => return None, // a paper
        }

        let target = relative("", target)?;
        if let Some(found) = self.note_or_file_at(&target) {
            return Some(found);
        }
        let target = folded(&target);
        let target = without_md(&target).unwrap_or(&target);
        let ends_in_target = |path: &str| {
            let path = folded(path);
            let path = without_md(&path).unwrap_or(&path);
            path.strip_suffix(target)
                .is_some_and(|before| before.is_empty() || before.ends_with('/'))
        };
        let near = folder_of(from);
        self.names
            .get(file_name(target))?
            .iter()
            .filter(|path| ends_in_target(path))
            .min_by_key(|path| (!is_within(path, near), path.len(), path.as_str()))
            .map(String::as_str)
    }

    /// What to put between `[[` and `]]` in the note `from` for the file
    /// `to`: its name when that is enough, else its path.
    pub fn wiki_to(&self, from: &str, to: &str) -> String {
        let name = note_name(to);
        if self.wiki(from, name) == Some(to) {
            name.to_string()
        } else {
            without_md(to).unwrap_or(to).to_string()
        }
    }

    /// `link`, moved to the note `from` and leading to `to`, in the style
    /// it was written in.
    pub fn rewritten(&self, from: &str, to: &str, link: &Link) -> String {
        let had_md = without_md(&link.target).is_some();
        match link.kind {
            Kind::Wiki => {
                let short = self.wiki_to(from, to);
                let long = without_md(to).unwrap_or(to);
                let target = if link.target.contains('/') {
                    long
                } else {
                    &short
                };
                match had_md {
                    true => format!("{target}.md"),
                    false => target.to_string(),
                }
            }
            Kind::Cite => link.target.clone(),
            Kind::Markdown { angle } => {
                let path = path_between(folder_of(from), to);
                let path = match without_md(&path) {
                    Some(short) if !had_md => short.to_string(),
                    _ => path,
                };
                match angle {
                    true => path,
                    false => escaped(&path),
                }
            }
        }
    }
}

/// `path` as seen from `folder`, from the top. None when it leaves it.
fn relative(folder: &str, path: &str) -> Option<String> {
    let mut parts: Vec<&str> = folder.split('/').filter(|p| !p.is_empty()).collect();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            name => parts.push(name),
        }
    }
    (!parts.is_empty()).then(|| parts.join("/"))
}

/// How to write the path of `to` in a note that is in `folder`.
pub fn path_between(folder: &str, to: &str) -> String {
    let from: Vec<&str> = folder.split('/').filter(|p| !p.is_empty()).collect();
    let target: Vec<&str> = to.split('/').collect();
    let shared = from
        .iter()
        .zip(&target[..target.len() - 1])
        .take_while(|(a, b)| a == b)
        .count();
    let up = "../".repeat(from.len() - shared);
    join("", &format!("{up}{}", target[shared..].join("/")))
}

/// The signs that would end a Markdown link early. Letters of any language
/// stay readable.
pub fn escaped(path: &str) -> String {
    let mut out = String::with_capacity(path.len());
    for sign in path.chars() {
        match sign {
            ' ' | '(' | ')' | '<' | '>' | '%' | '#' | '?' => {
                out.push_str(&format!("%{:02X}", u32::from(sign)));
            }
            _ => out.push(sign),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::super::links::parse;
    use super::*;

    fn places(notes: &[&str], files: &[&str]) -> Places {
        let own = |list: &[&str]| list.iter().map(|p| p.to_string()).collect::<Vec<_>>();
        Places::new(own(notes).iter(), own(files).iter())
    }

    #[test]
    fn a_name_finds_its_note_as_in_obsidian() {
        let vault = places(
            &[
                "Plan.md",
                "a/Plan.md",
                "a/b/Deep.md",
                "c/Deep.md",
                "v1.2.md",
                "Only/Here.md",
            ],
            &["assets/plot.png"],
        );
        let find = |from: &str, target: &str| vault.wiki(from, target).map(str::to_string);
        assert_eq!(find("x.md", "Plan"), Some("Plan.md".into()));
        assert_eq!(find("a/x.md", "a/plan"), Some("a/Plan.md".into()));
        assert_eq!(find("x.md", "Deep"), Some("c/Deep.md".into())); // shortest
        assert_eq!(find("a/x.md", "Deep"), Some("a/b/Deep.md".into())); // nearest
        assert_eq!(find("x.md", "b/Deep"), Some("a/b/Deep.md".into()));
        assert_eq!(find("x.md", "here.md"), Some("Only/Here.md".into()));
        assert_eq!(find("x.md", "v1.2"), Some("v1.2.md".into()));
        assert_eq!(find("a/x.md", "plot.png"), Some("assets/plot.png".into()));
        assert_eq!(find("a/x.md", "../Plan"), Some("Plan.md".into()));
        assert_eq!(find("x.md", "../Plan"), None);
        assert_eq!(find("x.md", "eep"), None);
        assert_eq!(find("x.md", "Nowhere"), None);
    }

    #[test]
    fn a_letter_with_an_accent_is_the_same_however_it_is_written() {
        let (composed, apart) = ("Caf\u{e9} \u{30ac}.md", "Cafe\u{301} \u{30ab}\u{3099}.md");
        for (file, link) in [(composed, apart), (apart, composed)] {
            let vault = places(&[file, &format!("a/{file}x.md")], &[]);
            let name = note_name(link);
            assert_eq!(vault.wiki("x.md", name), Some(file));
            assert_eq!(vault.wiki("x.md", &name.to_uppercase()), Some(file));
            assert_eq!(vault.at(link), Some(file));
            assert_eq!(vault.written("x.md", link), Some(file));
        }
        // Two files that differ in this only: the one that is meant.
        let vault = places(&[composed, apart], &[]);
        assert_eq!(vault.at(apart), Some(apart));
        assert_eq!(vault.at(composed), Some(composed));
    }

    #[test]
    fn a_path_starts_at_the_note() {
        let vault = places(&["a/x.md", "a/y.md", "y.md"], &["assets/p q.png"]);
        let find = |from: &str, text: &str| {
            vault
                .resolve(from, &parse(text)[0])
                .map(str::to_string)
                .unwrap_or_default()
        };
        assert_eq!(find("a/x.md", "[y](y.md)"), "a/y.md");
        assert_eq!(find("a/x.md", "[y](../y.md)"), "y.md");
        assert_eq!(find("a/x.md", "![](../assets/p%20q.png)"), "assets/p q.png");
        // Not there, but Obsidian finds it from the top.
        assert_eq!(find("a/x.md", "![](assets/p%20q.png)"), "assets/p q.png");
        assert_eq!(find("a/x.md", "![](../../p%20q.png)"), "");
    }

    #[test]
    fn writes_the_shortest_link_that_works() {
        let vault = places(&["Plan.md", "a/Plan.md", "a/Other.md"], &[]);
        assert_eq!(vault.wiki_to("Plan.md", "a/Other.md"), "Other");
        assert_eq!(vault.wiki_to("a/Other.md", "a/Plan.md"), "a/Plan");
        assert_eq!(path_between("", "a/x.md"), "a/x.md");
        assert_eq!(path_between("a/b", "a/x.md"), "../x.md");
        assert_eq!(path_between("a/b", "assets/x.png"), "../../assets/x.png");
        assert_eq!(escaped("两 (x).png"), "两%20%28x%29.png");
    }
}
