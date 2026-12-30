//! Several notes open side by side, each typed in and saved by itself.

use super::*;
use crate::entity::note::NoteSaving;

fn three() -> Bench {
    Bench::new(&[("a.md", "a"), ("sub/b.md", "b"), ("sub/c.md", "see [[a]]")])
}

fn open(bench: &Bench, path: &str) -> u32 {
    bench.notes.open(path).unwrap().session
}

fn type_in(bench: &Bench, session: u32, text: &str) {
    bench.notes.edit(session, text.into()).unwrap();
}

#[test]
fn each_is_saved_to_its_own_file() {
    let bench = three();
    let sessions = ["a.md", "sub/b.md", "sub/c.md"].map(|path| open(&bench, path));
    // By turns, as when one goes from one to the other.
    for round in 1..4 {
        for (session, name) in sessions.iter().zip(["a", "b", "c"]) {
            type_in(&bench, *session, &format!("{name}{round}"));
        }
    }
    bench.rest();
    let read = ["a.md", "sub/b.md", "sub/c.md"].map(|path| bench.read(path));
    assert_eq!(read, ["a3", "b3", "c3"]);
    for session in sessions {
        let saving = bench.notes.status(session).unwrap().saving;
        assert_eq!(saving, NoteSaving::Saved);
    }
}

#[test]
fn closing_saves_all_and_a_crash_loses_none() {
    let mut bench = three();
    let (a, b) = (open(&bench, "a.md"), open(&bench, "sub/b.md"));
    type_in(&bench, a, "a typed");
    type_in(&bench, b, "b typed");
    bench.notes.save_drafts_now();
    assert_eq!(bench.read("a.md"), "a"); // only the drafts are written
    bench.crash();
    assert_eq!(bench.notes.open("a.md").unwrap().text, "a typed");
    assert_eq!(bench.notes.open("sub/b.md").unwrap().text, "b typed");

    let (a, b) = (open(&bench, "a.md"), open(&bench, "sub/b.md"));
    type_in(&bench, a, "a again");
    type_in(&bench, b, "b again");
    bench.notes.save_now();
    assert_eq!(bench.read("a.md"), "a again");
    assert_eq!(bench.read("sub/b.md"), "b again");
}

#[test]
fn a_note_left_alone_can_be_typed_in_however_often_the_others_change() {
    let bench = three();
    let a = open(&bench, "a.md");
    for round in 0..60 {
        bench.put("sub/b.md", format!("theirs {round}").as_bytes());
        open(&bench, "sub/b.md"); // the window reads it again
    }
    type_in(&bench, a, "still here");
    bench.rest();
    assert_eq!(bench.read("a.md"), "still here");
    // Those of texts the window has not any more are let go.
    assert!(bench.notes.state().sessions.len() < 30);
}

#[test]
fn outside_changes_reach_only_the_note_they_are_in() {
    let bench = three();
    let a = open(&bench, "a.md");
    let b = bench.type_in("sub/b.md", "one\n\nb");
    type_in(&bench, a, "mine");
    type_in(&bench, b, "one, mine\n\nb");
    bench.put("sub/b.md", b"one\n\nb, theirs");
    bench.notes.forget_last_saves();
    bench.rest();
    assert_eq!(bench.read("a.md"), "mine");
    assert_eq!(bench.read("sub/b.md"), "one, mine\n\nb, theirs");
    assert!(bench.notes.status(b).unwrap().is_outdated);
    assert!(!bench.notes.status(a).unwrap().is_outdated);
}

#[test]
fn renaming_a_folder_takes_all_that_are_open_in_it_along() {
    let bench = three();
    let (b, c) = (open(&bench, "sub/b.md"), open(&bench, "sub/c.md"));
    type_in(&bench, b, "b typed");
    type_in(&bench, c, "c typed, [[a]]");
    bench.notes.rename("sub", "new").unwrap();
    type_in(&bench, b, "b typed on");
    type_in(&bench, c, "c typed on, [[a]]");
    // And a note both the window and the rename write to.
    bench.notes.rename("a.md", "z").unwrap();
    type_in(&bench, c, "c typed on and on, [[a]]");
    bench.rest();
    assert_eq!(bench.read("new/b.md"), "b typed on");
    assert_eq!(bench.read("new/c.md"), "c typed on and on, [[z]]");
    assert_eq!(bench.files().len(), 3);
}

#[test]
fn deleting_one_leaves_what_is_typed_in_the_others() {
    let bench = three();
    let (a, b) = (open(&bench, "a.md"), open(&bench, "sub/b.md"));
    type_in(&bench, a, "a typed");
    type_in(&bench, b, "b typed");
    bench.notes.delete("a.md").unwrap();
    assert!(bench.notes.edit(a, "back".into()).is_err());
    bench.rest();
    assert_eq!(bench.read("sub/b.md"), "b typed");
    assert!(!bench.root().join("a.md").exists());
}

#[test]
fn another_folder_waits_for_all_of_them() {
    let bench = three();
    let other = Bench::closed(&[("a.md", "other")]);
    let (a, b) = (open(&bench, "a.md"), open(&bench, "sub/b.md"));
    type_in(&bench, a, "a typed");
    type_in(&bench, b, "b typed");
    let there = other.root().to_string_lossy().into_owned();
    bench.notes.use_folder(&there).unwrap();
    assert_eq!(bench.read("a.md"), "a typed");
    assert_eq!(bench.read("sub/b.md"), "b typed");
    // A change that comes too late must not end up in the other folder.
    assert!(bench.notes.edit(a, "late".into()).is_err());
    assert_eq!(other.read("a.md"), "other");
}

#[test]
fn what_was_open_is_known_after_a_restart_if_it_is_still_there() {
    let mut bench = three();
    let row = ["a.md", "sub/b.md", "sub/c.md"].map(String::from);
    bench.notes.set_open(row.to_vec(), Some("sub/b.md".into()));
    // Reading a note again says nothing about what the user looks at.
    open(&bench, "a.md");
    fs::remove_file(bench.root().join("a.md")).unwrap();
    bench.crash();
    let state = bench.notes.overview();
    assert_eq!(state.open_notes, ["sub/b.md", "sub/c.md"]);
    assert_eq!(state.last_note.as_deref(), Some("sub/b.md"));
}
