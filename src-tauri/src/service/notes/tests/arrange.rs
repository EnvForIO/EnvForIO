//! Creating, renaming, moving, deleting, images and links.

use chrono::NaiveDate;

use super::*;
use crate::entity::note::LinkTarget;

#[test]
fn a_link_finds_a_name_written_with_the_accent_apart() {
    let bench = Bench::new(&[("Caf\u{e9}.md", "text"), ("n.md", "[[Cafe\u{301}]]")]);
    assert_eq!(bench.notes.linked_from("Caf\u{e9}.md").len(), 1);
    // And a rename reaches it.
    bench.notes.rename("Caf\u{e9}.md", "Tea").unwrap();
    assert_eq!(bench.read("n.md"), "[[Tea]]");
}

#[test]
fn a_rename_takes_the_links_along() {
    let bench = Bench::new(&[
        ("Old.md", "self [[Old]] ![](assets/p.png)"),
        ("a/x.md", "see [[old|it]]\r\nand [t](../Old.md)\r\n"),
        ("a/y.md", "nothing here\r\n"),
        ("assets/p.png", "p"),
    ]);
    let moved = bench.notes.rename("Old.md", "新 name").unwrap();
    assert_eq!((moved.path.as_str(), moved.relinked), ("新 name.md", 2));
    assert_eq!(
        bench.read("a/x.md"),
        "see [[新 name|it]]\r\nand [t](../新%20name.md)\r\n"
    );
    let moved = bench.notes.move_to("新 name.md", "a").unwrap();
    assert_eq!(moved.path, "a/新 name.md");
    assert_eq!(
        bench.read("a/新 name.md"),
        "self [[新 name]] ![](../assets/p.png)"
    );
    assert_eq!(bench.notes.linked_from("a/新 name.md").len(), 1);
}

#[test]
fn references_are_found_where_they_are_written() {
    let bench = Bench::new(&[
        ("a.md", "Compare [[paper:10.1/x|LeCun 2015]]. Next."),
        ("b.md", "[[paper:10.1/y]] and [[a]]"),
    ]);
    let found = bench.notes.referring(|target| target == "paper:10.1/x");
    assert_eq!(found.len(), 1);
    assert_eq!(
        (found[0].path.as_str(), found[0].sentences.len()),
        ("a.md", 1)
    );
}

#[test]
fn what_is_typed_moves_with_its_note() {
    let bench = Bench::new(&[("a/n.md", "old"), ("b/z.md", "")]);
    let open = bench.notes.open("a/n.md").unwrap();
    bench.notes.edit(open.session, "typed".into()).unwrap();
    bench.notes.move_to("a", "b").unwrap();
    assert_eq!(bench.read("b/a/n.md"), "typed");
    // The window's text is still the right one, under the new path.
    assert_eq!(bench.notes.status(open.session).unwrap().path, "b/a/n.md");
    assert_eq!(bench.notes.open("b/a/n.md").unwrap().session, open.session);
    bench.notes.edit(open.session, "more".into()).unwrap();
    bench.rest();
    assert_eq!(bench.read("b/a/n.md"), "more");
}

#[test]
fn nothing_is_ever_replaced() {
    let bench = Bench::new(&[("a.md", "a"), ("b.md", "b"), ("f/a.md", "fa")]);
    let notes = &bench.notes;
    assert!(notes.rename("a.md", "b").is_err());
    assert!(notes.move_to("a.md", "f").is_err());
    assert!(notes.create("", Some("a")).is_err());
    assert!(notes.create_folder("", Some("f")).is_err());
    assert!(notes.move_to("f", "f").is_err());
    for bad in ["", "../x", "a/b", "CON", "x.", ".x"] {
        assert!(notes.rename("a.md", bad).is_err(), "{bad}");
        assert!(notes.create("", Some(bad)).is_err(), "{bad}");
    }
    assert!(notes.create("..", None).is_err());
    assert!(notes.create_folder("", Some("Assets")).is_err());
    assert!(notes.delete("../x").is_err() && notes.delete("gone.md").is_err());
    assert_eq!(bench.files().len(), 3);
    assert_eq!(notes.rename("a.md", "A").unwrap().path, "A.md"); // case only
    assert_eq!(bench.read("A.md"), "a");
}

#[test]
fn new_notes_get_a_free_name() {
    let bench = Bench::new(&[]);
    assert_eq!(bench.notes.create("", None).unwrap(), "Untitled.md");
    assert_eq!(bench.notes.create("", None).unwrap(), "Untitled 2.md");
    assert_eq!(bench.notes.create_folder("", None).unwrap(), "New folder");
    assert_eq!(
        bench.notes.create("New folder", Some("n")).unwrap(),
        "New folder/n.md"
    );
}

#[test]
fn a_day_has_one_note() {
    let bench = Bench::new(&[]);
    let day = NaiveDate::from_ymd_opt(2026, 12, 27).unwrap();
    let path = bench.notes.open_day(day, "").unwrap();
    assert_eq!(path, "Daily/2026-12-27.md");
    bench.type_in(&path, "today");
    assert_eq!(bench.notes.open_day(day, "a line").unwrap(), path);
    assert_eq!(bench.read(&path), "today");
}

#[test]
fn a_new_or_empty_day_starts_with_its_line() {
    let bench = Bench::new(&[("Daily/2026-12-28.md", "")]);
    for d in [27, 28] {
        let day = NaiveDate::from_ymd_opt(2026, 12, d).unwrap();
        let path = bench.notes.open_day(day, " Finish the plots ").unwrap();
        assert_eq!(bench.read(&path), "Finish the plots\n\n");
        // Changed on My Day later: the note already has its text.
        bench.notes.open_day(day, "Other plots").unwrap();
        assert_eq!(bench.read(&path), "Finish the plots\n\n");
        assert_eq!(
            bench.notes.open(&path).unwrap().text,
            "Finish the plots\n\n"
        );
    }
}

#[test]
fn a_deleted_note_does_not_come_back() {
    let bench = Bench::new(&[("a/n.md", "old"), ("a/data.csv", "1")]);
    let open = bench.notes.open("a/n.md").unwrap();
    bench.notes.edit(open.session, "typed".into()).unwrap();
    let count = bench.notes.count_folder("a").unwrap();
    assert_eq!((count.notes, count.others), (1, 1));
    bench.notes.delete("a").unwrap();
    bench.rest();
    bench.notes.save_now();
    assert!(bench.files().is_empty());
    assert!(bench.notes.tree().folders.is_empty());
}

#[test]
fn images_go_to_assets_and_are_found_there() {
    let bench = Bench::new(&[("a/b/n.md", "")]);
    let path = bench
        .notes
        .save_image("a/b/n.md", "Loss curve.PNG", b"one")
        .unwrap();
    assert_eq!(path, "../../assets/Loss-curve.png");
    let second = bench
        .notes
        .save_image("a/b/n.md", "Loss curve.png", b"two")
        .unwrap();
    assert_eq!(
        second,
        "../../assets/Loss-curve-2.png".replace("-2", "%202")
    );
    assert_eq!(bench.notes.image("a/b/n.md", &path).unwrap().bytes, b"one");
    assert_eq!(
        bench.notes.image("a/b/n.md", &second).unwrap().bytes,
        b"two"
    );
    let pasted = bench.notes.save_image("x.md", "image.png", b"3").unwrap();
    assert!(pasted.starts_with("assets/image-2"));
    assert!(bench.notes.save_image("x.md", "x.exe", b"").is_err());
    assert!(bench.notes.save_image("x.md", "../../x.png", b"").is_err());
    assert!(bench.notes.image("x.md", "../../../etc/passwd").is_err());
    assert!(bench.notes.image("x.md", "a/b/n.md").is_err());
    assert_eq!(bench.notes.tree().folders, ["a", "a/b"]);
}

#[test]
fn links_lead_to_notes_files_and_what_is_not_there_yet() {
    let bench = Bench::new(&[("a/n.md", ""), ("a/b/m.md", ""), ("doc/p.pdf", "")]);
    let to = |target: &str| bench.notes.follow("a/n.md", target).unwrap();
    let note = |path: &str| LinkTarget::Note { path: path.into() };
    let missing = |path: &str| LinkTarget::Missing { path: path.into() };
    assert_eq!(to("m#Part"), note("a/b/m.md"));
    assert_eq!(to("b/m.md"), note("a/b/m.md"));
    assert_eq!(to("#Part"), note("a/n.md"));
    assert_eq!(
        to("p.pdf"),
        LinkTarget::File {
            path: "doc/p.pdf".into()
        }
    );
    assert_eq!(to("New"), missing("a/New.md"));
    assert_eq!(to("x/New"), missing("x/New.md"));
}

#[cfg(unix)]
#[test]
fn a_link_out_of_the_folder_is_not_followed() {
    let bench = Bench::new(&[("n.md", "")]);
    let outside = Bench::closed(&[("x.md", "x")]);
    std::os::unix::fs::symlink(outside.root(), bench.root().join("assets")).unwrap();
    bench.notes.look();
    assert!(bench.notes.save_image("n.md", "p.png", b"p").is_err());
    assert!(bench.notes.open("assets/x.md").is_err());
    assert_eq!(outside.files().len(), 1);
}

#[test]
fn a_text_is_added_below_and_nothing_is_overwritten() {
    let bench = Bench::new(&[("Weekly/2026-W52.md", " \n"), ("Old.md", "a\r\nb\r\n\r\n")]);
    let start = |path: &str| bench.notes.start_with(path, "Draft\n").unwrap();
    for path in ["Weekly/2026-W52.md", "Weekly/2026-W53.md"] {
        assert_eq!(start(path), (path.to_string(), None));
        assert_eq!(bench.read(path), "Draft\n");
        assert_eq!(start(path), (path.to_string(), Some("Draft\n".to_string())));
    }
    // Typed, but not saved yet: it is there, and in the window's next text.
    let path = "Weekly/2026-W53.md";
    let open = bench.notes.open(path).unwrap();
    let typed = |text: &str| bench.notes.edit(open.session, text.into()).unwrap();
    typed("Mine\n\nOne\nTwo\nLast\n");
    assert_eq!(bench.notes.append(path, "More\n").unwrap(), path);
    assert_eq!(bench.read(path), "Mine\n\nOne\nTwo\nLast\n\nMore\n");
    assert_eq!(bench.notes.open(path).unwrap().text, bench.read(path));
    // The window goes on typing before it has heard of it: both stay.
    typed("Mine too\n\nOne\nTwo\nLast\n");
    bench.rest();
    assert_eq!(bench.files().len(), 3);
    assert_eq!(bench.read(path), "Mine too\n\nOne\nTwo\nLast\n\nMore\n");
    bench.notes.append("Old.md", "c\n").unwrap();
    assert_eq!(bench.read("Old.md"), "a\r\nb\r\n\r\nc\r\n");
}
