//! Links to headings, and notes named without a link.

use super::*;
use crate::domain::notes::headings::{read, Heading};
use crate::domain::notes::unlinked::MentionPlace;
use crate::entity::note::{HeadingChange, UnlinkedNotes};

fn headings(text: &str) -> Vec<Heading> {
    read(text).into_iter().map(|(heading, _)| heading).collect()
}

/// From the headings in `before` to those in `after`, in the same order.
fn change(before: &str, after: &str) -> HeadingChange {
    let (before, after) = (headings(before), headings(after));
    let now = (0..before.len()).map(|i| u32::try_from(i).ok()).collect();
    HeadingChange { before, after, now }
}

fn shown(found: &UnlinkedNotes) -> Vec<(String, String)> {
    let sentence = |parts: &[crate::domain::notes::context::TextPart]| -> String {
        let shown = parts.iter().map(|part| match part.hit {
            true => format!("<{}>", part.text),
            false => part.text.clone(),
        });
        shown.collect()
    };
    let notes = found.notes.iter();
    notes
        .flat_map(|note| {
            let mentions = note.mentions.iter();
            mentions.map(|m| (note.path.clone(), sentence(&m.sentence)))
        })
        .collect()
}

fn places(bench: &Bench, path: &str) -> Vec<(String, MentionPlace)> {
    let found = bench.notes.unlinked(path, 50);
    let notes = found.notes.into_iter();
    notes
        .flat_map(|note| {
            let mentions = note.mentions.into_iter();
            mentions.map(move |m| (note.path.clone(), m.place))
        })
        .collect()
}

// ---------------------------------------------------------------------------
// Headings

#[test]
fn headings_are_offered_also_of_what_is_not_saved_yet() {
    let bench = Bench::new(&[
        (
            "a/Plan.md",
            "# Plan\n## Method\n### Loss\n## Data\n### Loss\n",
        ),
        ("n.md", "# One\n"),
    ]);
    let offered = |from: &str, search: &str| -> Option<Vec<String>> {
        let found = bench.notes.suggest_headings(from, search)?;
        Some(found.into_iter().map(|h| h.insert).collect())
    };
    let some = |list: &[&str]| Some(list.iter().map(|s| s.to_string()).collect::<Vec<_>>());
    assert_eq!(
        offered("n.md", "Plan#"),
        some(&["Method", "Loss", "Data", "Data#Loss"])
    );
    assert_eq!(offered("n.md", "plan#los"), some(&["Loss", "Data#Loss"]));
    assert_eq!(offered("n.md", "Plan#Data#"), some(&["Data", "Data#Loss"]));
    assert_eq!(offered("n.md", "#"), some(&["One"]));
    assert_eq!(offered("n.md", "Nowhere#"), None);
    assert_eq!(offered("", "#"), None);
    let open = bench.notes.open("a/Plan.md").unwrap();
    bench
        .notes
        .edit(open.session, "## New one\n".into())
        .unwrap();
    assert_eq!(offered("n.md", "Plan#"), some(&["New one"]));
    let peek = bench.notes.peek("a/Plan.md", Some("new one")).unwrap();
    assert_eq!(peek.heading.as_deref(), Some("New one"));
    assert_eq!(
        bench.notes.peek("a/Plan.md", Some("gone")).unwrap().heading,
        None
    );
}

#[test]
fn links_follow_the_words_of_a_heading_when_asked_to() {
    let (old, new) = (
        "# Loss\n\ntext [[#Loss]]\n",
        "# The loss\n\ntext [[#Loss]]\n",
    );
    let theirs = "\u{feff}See [[Plan#Loss|it]]\r\nand [[Plan]].\nLoss, `[[Plan#Loss]]`\r\n";
    let bench = Bench::new(&[
        ("Plan.md", old),
        ("a/x.md", theirs),
        (
            "a/y.md",
            "[[plan#loss]] [[Other#Loss]] [p](../Plan.md#Loss)\r\n",
        ),
        ("Other.md", "# Loss\n"),
    ]);
    bench.type_in("Plan.md", new);
    let change = change(old, new);
    let before = bench.files();
    assert_eq!(
        bench.notes.heading_links("Plan.md", &change).unwrap().links,
        4
    );
    assert_eq!(bench.files(), before); // counting writes nothing
    let done = bench
        .notes
        .update_heading_links("Plan.md", &change)
        .unwrap();
    assert_eq!((done.links, done.not_relinked.len()), (4, 0));
    assert_eq!(bench.read("Plan.md"), "# The loss\n\ntext [[#The loss]]\n");
    assert_eq!(
        bench.read("a/x.md"),
        theirs.replacen("Plan#Loss|", "Plan#The loss|", 1)
    );
    assert_eq!(
        bench.read("a/y.md"),
        "[[plan#The loss]] [[Other#Loss]] [p](../Plan.md#The%20loss)\r\n"
    );
    assert_eq!(
        bench.notes.heading_links("Plan.md", &change).unwrap().links,
        0
    );
}

#[test]
fn what_is_typed_meanwhile_keeps_the_updated_links() {
    let (old, new) = ("# Loss\n", "# The loss\n");
    let bench = Bench::new(&[("Plan.md", old), ("x.md", "[[Plan#Loss]]\n\nb\n")]);
    let x = bench.notes.open("x.md").unwrap().session;
    bench.type_in("Plan.md", new);
    let change = change(old, new);
    bench
        .notes
        .update_heading_links("Plan.md", &change)
        .unwrap();
    // The window has the old text still.
    bench
        .notes
        .edit(x, "[[Plan#Loss]]\n\nb, typed\n".into())
        .unwrap();
    bench.rest();
    assert_eq!(bench.read("x.md"), "[[Plan#The loss]]\n\nb, typed\n");
    bench.notes.rename("Plan.md", "Idea").unwrap();
    bench
        .notes
        .edit(x, "[[Plan#Loss]]\n\nb, typed on\n".into())
        .unwrap();
    bench.rest();
    assert_eq!(bench.read("x.md"), "[[Idea#The loss]]\n\nb, typed on\n");
}

#[test]
fn a_heading_that_changed_again_is_left_alone() {
    let (old, new) = ("# Loss\n", "# The loss\n");
    let bench = Bench::new(&[("Plan.md", "# Something else\n"), ("x.md", "[[Plan#Loss]]")]);
    let change = change(old, new);
    assert!(bench
        .notes
        .update_heading_links("Plan.md", &change)
        .is_err());
    assert_eq!(bench.read("x.md"), "[[Plan#Loss]]");
    let wrong = HeadingChange {
        now: vec![Some(7)],
        ..change
    };
    assert!(bench.notes.heading_links("Plan.md", &wrong).is_err());
}

#[test]
fn several_headings_are_one_change() {
    let (old, new) = (
        "# Loss one\n# Loss two\n# End\n",
        "# Gain one\n# Gain two\n# End\n",
    );
    let theirs = "[[Hub#Loss one]] [[Hub#Loss two|x]]\r\n[[Hub#End]] [[Hub#Loss one]]\r\n";
    let bench = Bench::new(&[("Hub.md", old), ("x.md", theirs)]);
    bench.type_in("Hub.md", new);
    let change = change(old, new);
    let counted = bench.notes.heading_links("Hub.md", &change).unwrap();
    assert_eq!((counted.links, counted.headings), (3, 2));
    // Taken back before the answer: nothing is written.
    bench.type_in("Hub.md", old);
    let before = bench.files();
    assert!(bench.notes.update_heading_links("Hub.md", &change).is_err());
    assert_eq!(bench.files(), before);
    // One of the two only: all or nothing.
    bench.type_in("Hub.md", "# Gain one\n# Loss two\n# End\n");
    assert!(bench.notes.update_heading_links("Hub.md", &change).is_err());
    assert_eq!(bench.read("x.md"), theirs);
    // Another heading came above them meanwhile: that is no reason.
    bench.type_in("Hub.md", &format!("# Loss one\n{new}"));
    let done = bench.notes.update_heading_links("Hub.md", &change).unwrap();
    assert_eq!((done.links, done.not_relinked.len()), (3, 0));
    assert_eq!(bench.read("x.md"), theirs.replace("Loss", "Gain"));
}

// ---------------------------------------------------------------------------
// Named without a link

fn teachers() -> Bench {
    Bench::new(&[
        (
            "Mean teacher.md",
            "# Mean teacher\n\nThe mean teacher itself.",
        ),
        (
            "a/x.md",
            "One. The mean teacher helps. Two.\n\nA [[Mean teacher]] here.",
        ),
        ("a/y.md", "`mean teacher`\n"),
        ("Templates/Run.md", "Mean teacher"),
        ("Mean teacher of two.md", "text"),
        ("z.md", "A mean teacher of two. Mean teacher"),
        ("2026-12-30.md", ""),
        ("d.md", "On 2026-12-30 we met."),
    ])
}

#[test]
fn sentences_that_name_a_note_without_a_link() {
    let bench = teachers();
    let found = shown(&bench.notes.unlinked("Mean teacher.md", 50));
    let has = |path: &str, sentence: &str| found.contains(&(path.into(), sentence.into()));
    assert_eq!(found.len(), 2, "{found:?}");
    assert!(has("a/x.md", "The <mean teacher> helps."), "{found:?}");
    assert!(has("z.md", "<Mean teacher>"), "{found:?}");
    assert!(shown(&bench.notes.unlinked("2026-12-30.md", 50)).is_empty());
    assert!(shown(&bench.notes.unlinked("Templates/Run.md", 50)).is_empty());
    let first = bench.notes.unlinked("Mean teacher.md", 1);
    assert_eq!((shown(&first).len(), first.has_more), (1, true));
}

#[test]
fn a_link_changes_one_place_and_can_be_taken_back() {
    let theirs = "\u{feff}The mean teacher.\r\nThe mean teacher.\nEnd, mean teacher\r\n\r\n";
    let bench = Bench::new(&[
        ("Mean teacher.md", ""),
        ("a/x.md", theirs),
        ("a/y.md", theirs),
    ]);
    let all = places(&bench, "Mean teacher.md");
    let (path, place) = all
        .iter()
        .find(|(p, place)| p == "a/x.md" && place.nth == 1)
        .unwrap();
    let before = bench.files();
    let linked = bench
        .notes
        .link_mention(path, place, "Mean teacher.md")
        .unwrap();
    let after = "\u{feff}The mean teacher.\r\nThe [[Mean teacher|mean teacher]].\nEnd, mean teacher\r\n\r\n";
    assert_eq!(bench.read("a/x.md"), after);
    assert_eq!(bench.read("a/y.md"), theirs);
    assert_eq!(places(&bench, "Mean teacher.md").len(), 5);
    assert_eq!(bench.notes.linked_from("Mean teacher.md").len(), 1);
    bench.notes.unlink_mention(&linked).unwrap();
    assert_eq!(bench.files(), before);
    assert!(bench.notes.unlink_mention(&linked).is_err());
}

#[test]
fn a_link_goes_together_with_what_is_typed() {
    let bench = Bench::new(&[
        ("Mean teacher.md", ""),
        ("x.md", "a\n\nThe Mean teacher.\n"),
    ]);
    let (_, place) = places(&bench, "Mean teacher.md").remove(0);
    let x = bench.notes.open("x.md").unwrap().session;
    bench
        .notes
        .edit(x, "a, typed\n\nThe Mean teacher.\n".into())
        .unwrap();
    bench
        .notes
        .link_mention("x.md", &place, "Mean teacher.md")
        .unwrap();
    assert_eq!(bench.read("x.md"), "a, typed\n\nThe [[Mean teacher]].\n");
    assert!(bench.notes.status(x).unwrap().is_outdated); // so the window reads it
                                                         // Typed before it did.
    bench
        .notes
        .edit(x, "a, typed on\n\nThe Mean teacher.\n".into())
        .unwrap();
    bench.rest();
    assert_eq!(bench.read("x.md"), "a, typed on\n\nThe [[Mean teacher]].\n");
    assert_eq!(bench.files().len(), 2);
}

#[test]
fn a_place_is_looked_for_again() {
    let bench = Bench::new(&[("Mean teacher.md", ""), ("x.md", "The mean teacher.\n")]);
    let (_, place) = places(&bench, "Mean teacher.md").remove(0);
    // VS Code wrote above it, and EnvForIO has not looked since.
    bench.put("x.md", b"new\r\nlines\r\nThe mean teacher.\r\n");
    let linked = bench
        .notes
        .link_mention("x.md", &place, "Mean teacher.md")
        .unwrap();
    let with_link = "new\r\nlines\r\nThe [[Mean teacher|mean teacher]].\r\n";
    assert_eq!(bench.read("x.md"), with_link);
    bench.put("x.md", format!("more\r\n{with_link}").as_bytes());
    bench.notes.unlink_mention(&linked).unwrap();
    assert_eq!(
        bench.read("x.md"),
        "more\r\nnew\r\nlines\r\nThe mean teacher.\r\n"
    );
    // The sentence is another one, or in code by now: nothing is done.
    for now in ["A mean teacher.\n", "```\nThe mean teacher.\n```\n", ""] {
        bench.put("x.md", now.as_bytes());
        assert!(bench
            .notes
            .link_mention("x.md", &place, "Mean teacher.md")
            .is_err());
        assert_eq!(bench.read("x.md"), now);
    }
    fs::remove_file(bench.root().join("x.md")).unwrap();
    assert!(bench
        .notes
        .link_mention("x.md", &place, "Mean teacher.md")
        .is_err());
    assert!(!bench.root().join("x.md").exists());
}

#[test]
fn linking_while_another_program_writes_loses_nothing() {
    let text = |n: usize| format!("count {n}\n\nmiddle\n\nThe mean teacher.\n");
    let bench = Bench::new(&[("Mean teacher.md", ""), ("x.md", &text(0))]);
    let (_, place) = places(&bench, "Mean teacher.md").remove(0);
    let root = bench.root().to_path_buf();
    let writer = std::thread::spawn(move || {
        for n in 1..40 {
            // As VS Code does it: what is there now, with a change.
            let now = fs::read_to_string(root.join("x.md")).unwrap_or_default();
            if let Some((_, rest)) = now.split_once('\n') {
                fs::write(root.join("x.md"), format!("count {n}\n{rest}")).unwrap();
            }
            std::thread::sleep(Duration::from_millis(15));
        }
    });
    let done = bench.notes.link_mention("x.md", &place, "Mean teacher.md");
    writer.join().unwrap();
    let all: String = bench
        .files()
        .iter()
        .filter(|(path, _)| *path != "Mean teacher.md")
        .map(|(_, bytes)| String::from_utf8_lossy(bytes).into_owned())
        .collect();
    assert!(all.contains("count 39\n"), "{all}");
    assert!(all.contains("The "), "{all}");
    if done.is_err() {
        assert_eq!(bench.read("x.md"), text(39));
    }
}

#[test]
fn a_rename_reaches_links_between_two_rules() {
    let bench = Bench::new(&[
        ("Old.md", "x"),
        (
            "n.md",
            "# T\n\n---\nSee [[Old]] today.\n---\nafter [[Old]]\n",
        ),
    ]);
    bench.notes.rename("Old.md", "New").unwrap();
    assert_eq!(
        bench.read("n.md"),
        "# T\n\n---\nSee [[New]] today.\n---\nafter [[New]]\n"
    );
}
