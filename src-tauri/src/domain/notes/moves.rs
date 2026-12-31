//! What to rewrite when notes or folders get another path, so that every
//! link leads where it led before.
//!
//! Only links that would now lead elsewhere are touched, and only their
//! target: labels, headings and all other text stay. That also covers links
//! to notes that did not move but would be mistaken for one that did.
//! What only may be a link is never touched; the note is reported instead.

use super::links::{find, Found};
use super::places::Places;

/// A path before the move and after it. A folder takes along all it holds.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Move {
    pub from: String,
    pub to: String,
}

impl Move {
    /// Where something that was at `path` is now.
    pub fn apply(&self, path: &str) -> String {
        match path.strip_prefix(&self.from) {
            Some(rest) if rest.is_empty() || rest.starts_with('/') => format!("{}{rest}", self.to),
            _ => path.to_string(),
        }
    }
}

/// What a move means for one note.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Relinked {
    /// Its new text; None when it stays as it is.
    pub text: Option<String>,
    /// Each target that was replaced, as written before and now. With its
    /// heading where that is what changed: "Plan#Method".
    pub swaps: Vec<(String, String)>,
    /// Something in it may be a link that leads nowhere now.
    pub is_unsure: bool,
}

/// For the note that was at `path`.
pub fn relink(
    moved: &Move,
    old: &Places,
    new: &Places,
    path: &str,
    text: &str,
    found: &Found,
) -> Relinked {
    let here = moved.apply(path);
    let leads_astray = |link| {
        let target = moved.apply(old.resolve(path, link)?); // None: led nowhere before
        let still_plain = new.is_plain_path(&here, link) || !old.is_plain_path(path, link);
        let still_right = still_plain && new.resolve(&here, link) == Some(&target);
        (!still_right).then_some(target)
    };
    let mut result = Relinked {
        is_unsure: found.unsure.iter().any(|link| leads_astray(link).is_some()),
        ..Relinked::default()
    };
    let mut out = String::new();
    let mut done = 0;
    for link in &found.links {
        let Some(target) = leads_astray(link).filter(|_| link.at.start >= done) else {
            continue;
        };
        let written = new.rewritten(&here, &target, link);
        result
            .swaps
            .push((text[link.at.clone()].to_string(), written.clone()));
        out.push_str(&text[done..link.at.start]);
        out.push_str(&written);
        done = link.at.end;
    }
    if done == 0 {
        return result;
    }
    out.push_str(&text[done..]);

    // Read again, every link must be where and what it was. If a new name
    // upsets the text around it, leave it to the user.
    let again = find(&out).links;
    let is_same = |(before, now): (&super::links::Link, &super::links::Link)| {
        let target = old.resolve(path, before).map(|target| moved.apply(target));
        target.is_none() || new.resolve(&here, now).map(str::to_string) == target
    };
    if again.len() == found.links.len() && found.links.iter().zip(&again).all(is_same) {
        result.text = Some(out);
        result
    } else {
        Relinked {
            is_unsure: true,
            ..Relinked::default()
        }
    }
}

/// Makes the same swaps in another state of the same text: one that was
/// typed before the window heard of them.
pub fn swap_targets(text: &str, swaps: &[(String, String)]) -> String {
    let swapped = |written: &str| {
        let swap = swaps.iter().find(|(before, _)| before == written);
        swap.map(|(_, now)| now.clone())
    };
    let mut out = String::new();
    let mut done = 0;
    for link in find(text).links {
        let goal = link.goal();
        if goal.start < done {
            continue;
        }
        let now = match &link.heading {
            None => swapped(&text[goal.clone()]),
            Some(heading) => {
                // The note may have got its name before or after the heading.
                let written = &text[goal.clone()];
                let titled = swapped(written);
                let so_far = titled.as_deref().unwrap_or(written);
                let sign = so_far.find('#').unwrap_or(so_far.len());
                let target = text[link.at.start..heading.start].trim_end_matches('#');
                let target = swapped(target.trim_end()).filter(|_| !link.at.is_empty());
                match target.map(|target| format!("{target}{}", &so_far[sign..])) {
                    Some(named) if titled.is_none() => Some(swapped(&named).unwrap_or(named)),
                    named => named.or(titled),
                }
            }
        };
        if let Some(now) = now {
            out.push_str(&text[done..goal.start]);
            out.push_str(&now);
            done = goal.end;
        }
    }
    out + &text[done..]
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The text of `note` after the move, given all paths.
    fn after(paths: &[&str], from: &str, to: &str, note: &str, text: &str) -> String {
        let moved = Move {
            from: from.into(),
            to: to.into(),
        };
        let split = |paths: Vec<String>| {
            let (notes, files): (Vec<_>, Vec<_>) =
                paths.into_iter().partition(|p| p.ends_with(".md"));
            Places::new(notes.iter(), files.iter())
        };
        let old = split(paths.iter().map(|p| p.to_string()).collect());
        let new = split(paths.iter().map(|p| moved.apply(p)).collect());
        relink(&moved, &old, &new, note, text, &find(text))
            .text
            .unwrap_or_else(|| text.into())
    }

    #[test]
    fn a_renamed_note_keeps_its_links() {
        let paths = ["Old.md", "a/x.md", "a/Other.md"];
        assert_eq!(
            after(
                &paths,
                "Old.md",
                "New name.md",
                "a/x.md",
                "[[Old]] [[old#Part|label]] ![[Old.md]] [m](../Old.md#p) [[Other]] `[[Old]]` \
                 [[Old#The $x$ and `y`#C]]"
            ),
            "[[New name]] [[New name#Part|label]] ![[New name.md]] [m](../New%20name.md#p) [[Other]] \
             `[[Old]]` [[New name#The $x$ and `y`#C]]"
        );
    }

    #[test]
    fn text_that_is_no_link_is_left_alone() {
        let paths = ["Old.md", "n.md"];
        for text in [
            "a[^1]\n\n[^1]: Old note says",
            "[^1]: Old.md",
            "$[[Old]]$ and $x [[Old]] y$",
            "$$\n[[Old]]\n$$",
            "text\n\n    [[Old]]\n",
            "> [!note]\n> ```\n> [[Old]]\n> ```\n",
            "- ```\n  [[Old]]\n  ```\n",
            "1. x\n\n   ~~~\n   [[Old]]\n   ~~~\n",
            "<pre>\n[[Old]]\n\n[[Old]]\n</pre>",
            "<!-- [[Old]] -->",
            "text <!-- [[Old]]\n [x](Old.md) --> text",
            "\\[[Old]] and \\[x](Old.md) and [x\\](Old.md)",
            "`a\n[[Old]] b`",
            "%%[[Old]]%%",
            "text <code>[[Old]] and [x](Old.md)</code> text",
            "text <kbd>[[Old]]</kbd>, <code class=\"a\">*[[Old]]*</code>",
            "never closed <code>[[Old]]",
            "| a |\n| --- |\n| <code>[[Old]]</code> |",
        ] {
            assert_eq!(after(&paths, "Old.md", "New.md", "n.md", text), text);
        }
    }

    #[test]
    fn links_after_and_beside_code_are_found() {
        let paths = ["Old.md", "n.md"];
        for text in [
            "- ```\n  code\n  ```\n- [[Old]]\n\n[[Old]]",
            "- item\n  ```\n  code\n  ```\n\n[x](Old.md)",
            "> ```\n> code\n\n[[Old]]",
            "<code>x</code> [[Old]]\n\n<code>open\n\n[[Old]]",
            "- a\n    - [[Old]]\n        - [[Old]]",
            "[x]: Old.md\n\n[[Old#a|b]] costs $5 or $6",
            "---\nup: \"[[Old]]\"\n---\n| [[Old\\|x]] |\n| --- |\n| ![[Old]] |",
            "**[[Old]]** ==[[Old]]== [a [[b]]](Old.md)",
        ] {
            let new = after(&paths, "Old.md", "New.md", "n.md", text);
            assert_eq!(new, text.replace("Old", "New"));
        }
    }

    #[test]
    fn a_moved_note_keeps_its_images_and_paths() {
        let paths = ["x.md", "y.md", "assets/p.png", "a/b/z.md"];
        let text = "![](assets/p.png) [y](y.md) [[y]] ![[p.png]] [web](https://a.b)";
        assert_eq!(
            after(&paths, "x.md", "a/b/x.md", "x.md", text),
            // EnvForIO and Obsidian would still find the first two from the
            // top, VS Code and GitHub would not.
            "![](../../assets/p.png) [y](../../y.md) [[y]] ![[p.png]] [web](https://a.b)"
        );
        assert_eq!(
            after(
                &paths,
                "a/b/z.md",
                "z.md",
                "a/b/z.md",
                "![](../../assets/p.png)"
            ),
            "![](assets/p.png)"
        );
    }

    #[test]
    fn a_folder_takes_its_notes_along() {
        let paths = ["a/x.md", "a/y.md", "z.md"];
        let go = |note: &str, text: &str| after(&paths, "a", "b/c", note, text);
        assert_eq!(
            go("a/x.md", "[[y]] [[a/y]] [y](y.md)"),
            "[[y]] [[b/c/y]] [y](y.md)"
        );
        assert_eq!(go("z.md", "[x](a/x.md) [[x]]"), "[x](b/c/x.md) [[x]]");
    }

    #[test]
    fn a_link_is_not_taken_over_by_the_note_that_moved() {
        // [[Plan]] meant a/Plan; now a Plan at the top would get it.
        let paths = ["a/Plan.md", "Draft.md", "z.md"];
        assert_eq!(
            after(&paths, "Draft.md", "Plan.md", "z.md", "[[Plan]] [[Draft]]"),
            "[[a/Plan]] [[Plan]]"
        );
    }

    #[test]
    fn swaps_can_be_made_in_text_typed_since() {
        let swaps = [("Old".to_string(), "New".to_string())];
        assert_eq!(
            swap_targets("typed [[Old|a]] `[[Old]]` [[Older]]", &swaps),
            "typed [[New|a]] `[[Old]]` [[Older]]"
        );
    }

    #[test]
    fn swaps_of_a_note_and_of_a_heading_go_together() {
        let swap = |before: &str, now: &str| (before.to_string(), now.to_string());
        let text = "[[Old#A]] [[Old#B]] [[Old]] [[#A]]";
        let heading_first = [swap("Old#A", "Old#Z"), swap("Old", "New")];
        let note_first = [swap("Old", "New"), swap("New#A", "New#Z")];
        for swaps in [heading_first, note_first] {
            assert_eq!(
                swap_targets(text, &swaps),
                "[[New#Z]] [[New#B]] [[New]] [[#A]]"
            );
        }
        assert_eq!(
            swap_targets(text, &[swap("#A", "#Z")]),
            "[[Old#A]] [[Old#B]] [[Old]] [[#Z]]"
        );
    }
}
