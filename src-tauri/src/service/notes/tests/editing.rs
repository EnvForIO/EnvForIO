//! Saving, conflicts, drafts, and leaving alone what was only opened.

use super::*;
use crate::entity::note::{NoteSaving, NotesNotice};

#[test]
fn saves_with_the_files_own_line_ends() {
    let bench = Bench::new(&[("a.md", "\u{feff}one\r\ntwo\r\n")]);
    assert_eq!(bench.notes.open("a.md").unwrap().text, "one\ntwo\n");
    bench.type_in("a.md", "one\n1.5\ntwo\n");
    assert_eq!(bench.read("a.md"), "\u{feff}one\r\n1.5\r\ntwo\r\n");
}

#[test]
fn an_obsidian_vault_opens_without_a_change() {
    let bench = Bench::closed(&[
        (".obsidian/app.json", "{}"),
        (".obsidian/workspace.json", "{\"main\":1}"),
        (
            "Home.md",
            "---\ntags: [x]\n---\n[[Papers/BERT|b]] ![[fig.png]]\r\n",
        ),
        ("Papers/BERT.md", "no newline at the end"),
        ("Attachments/fig.png", "png"),
        ("board.canvas", "{}"),
    ]);
    bench.put("old.md", b"\xb9\xab\xca\xbd"); // GBK
    let state = |bench: &Bench| {
        let of = |(path, bytes): (String, Vec<u8>)| {
            let meta = fs::metadata(bench.root().join(&path)).unwrap();
            (path, bytes, meta.modified().unwrap())
        };
        bench.files().into_iter().map(of).collect::<Vec<_>>()
    };
    let before = state(&bench);

    let notes = &bench.notes;
    notes.use_folder(&bench.root().to_string_lossy()).unwrap();
    notes.look();
    assert_eq!(notes.tree().notes, ["Home.md", "Papers/BERT.md", "old.md"]);
    for path in ["Home.md", "Papers/BERT.md"] {
        let open = notes.open(path).unwrap();
        // An editor may report the text it was given.
        notes.edit(open.session, open.text).unwrap();
    }
    assert!(notes.open("old.md").is_err());
    assert_eq!(notes.search("newline").total, 1);
    assert_eq!(notes.linked_from("Papers/BERT.md").len(), 1);
    assert_eq!(notes.image("Home.md", "fig.png").unwrap().bytes, b"png");
    bench.rest();
    notes.save_now();
    assert!(state(&bench) == before);
}

#[test]
fn a_file_changed_outside_is_kept_and_so_is_the_text() {
    let bench = Bench::new(&[("a/n.md", "old")]);
    let open = bench.notes.open("a/n.md").unwrap();
    bench.put("a/n.md", b"theirs");
    bench.notes.edit(open.session, "mine".into()).unwrap();
    bench.rest();

    assert_eq!(bench.read("a/n.md"), "theirs");
    // For the window that shows it, the old path leads to its own text,
    // however often it asks: an answer can get lost.
    let status = bench.notes.status(open.session).unwrap();
    for _ in 0..2 {
        let again = bench.notes.open_again("a/n.md", Some(open.session));
        assert_eq!(again.unwrap().text, "mine");
    }
    assert_eq!(bench.notes.open("a/n.md").unwrap().text, "theirs");
    // The message stays until it is dismissed, and does so over a restart.
    let notices = bench.notes.overview().notices;
    let told = NotesNotice::YourVersion {
        path: "a/n.md".into(),
        copy: status.path.clone(),
    };
    assert_eq!(notices, [told]);
    assert!(status.path.starts_with("a/n (your version "));
    assert_eq!(bench.read(&status.path), "mine");
    // Typing goes on in the new note, without another copy.
    bench.notes.edit(open.session, "mine too".into()).unwrap();
    bench.rest();
    assert_eq!(bench.read(&status.path), "mine too");
    assert_eq!(bench.files().len(), 2);
}

#[test]
fn a_conflict_is_told_until_the_user_has_read_it() {
    let mut bench = Bench::new(&[("a/n.md", "old"), ("m.md", "old")]);
    for path in ["a/n.md", "m.md"] {
        let open = bench.notes.open(path).unwrap();
        bench.put(path, b"theirs");
        bench.notes.edit(open.session, "mine".into()).unwrap();
        bench.rest();
    }
    bench.notes.save_now();
    bench.crash();
    let [first, second] = bench.notes.overview().notices.try_into().unwrap();
    // One that came after the window had asked is not dismissed with it.
    bench.notes.dismiss_notices(std::slice::from_ref(&first));
    assert_eq!(bench.notes.overview().notices, [second]);
    bench.crash();
    assert_eq!(bench.notes.overview().notices.len(), 1);
    // It follows a rename, and goes with the note.
    let NotesNotice::YourVersion { copy, .. } = bench.notes.overview().notices.remove(0) else {
        panic!("the text went to a copy");
    };
    let moved = bench.notes.rename(&copy, "kept").unwrap();
    let NotesNotice::YourVersion { copy, .. } = &bench.notes.overview().notices[0] else {
        panic!("still there");
    };
    assert_eq!(*copy, moved.path);
    bench.notes.delete(&moved.path).unwrap();
    assert!(bench.notes.overview().notices.is_empty());
}

#[test]
fn a_saved_text_without_the_others_change_stays_outdated() {
    let bench = Bench::new(&[("n.md", "one\n\ntwo\n\nthree\n")]);
    let open = bench.notes.open("n.md").unwrap();
    bench.put("n.md", b"one\n\ntwo\n\nthree theirs\n");
    // Typed on again and again before the window has read it.
    for i in 0..3 {
        let text = format!("one {i}\n\ntwo\n\nthree\n");
        bench.notes.edit(open.session, text.clone()).unwrap();
        let waiting = bench.notes.open_again("n.md", Some(open.session));
        assert_eq!(waiting.unwrap().text, text);
        bench.rest();
        assert!(bench.notes.status(open.session).unwrap().is_outdated);
    }
    let again = bench.notes.open_again("n.md", Some(open.session)).unwrap();
    assert_eq!(again.text, "one 2\n\ntwo\n\nthree theirs\n");
    assert!(!bench.notes.status(again.session).unwrap().is_outdated);
}

#[test]
fn the_same_change_outside_is_no_conflict() {
    let bench = Bench::new(&[("n.md", "old\r\n")]);
    let open = bench.notes.open("n.md").unwrap();
    bench.put("n.md", b"new\n");
    bench.notes.edit(open.session, "new\n".into()).unwrap();
    bench.rest();
    assert_eq!(bench.files().len(), 1);
    assert_eq!(bench.read("n.md"), "new\n");
}

#[test]
fn a_note_deleted_outside_comes_back_with_what_was_typed() {
    let bench = Bench::new(&[("a/n.md", "old")]);
    let open = bench.notes.open("a/n.md").unwrap();
    fs::remove_dir_all(bench.root().join("a")).unwrap();
    bench.notes.edit(open.session, "mine".into()).unwrap();
    bench.rest();
    assert_eq!(bench.read("a/n.md"), "mine");
}

#[test]
fn changes_outside_appear() {
    let bench = Bench::new(&[("n.md", "old")]);
    let open = bench.notes.open("n.md").unwrap();
    bench.put("n.md", b"new text");
    bench.put("sub/m.md", b"[[n]]");
    bench.notes.look();
    assert_eq!(bench.notes.tree().notes, ["n.md", "sub/m.md"]);
    assert_eq!(bench.notes.linked_from("n.md").len(), 1);
    let again = bench.notes.open("n.md").unwrap();
    assert_eq!(again.text, "new text");
    assert_ne!(again.session, open.session); // the window shows it anew
    assert_eq!(bench.notes.open("n.md").unwrap(), again);
}

#[test]
fn text_survives_a_crash() {
    let mut bench = Bench::new(&[("n.md", "old"), ("m.md", "old")]);
    let n = bench.notes.open("n.md").unwrap();
    bench.notes.edit(n.session, "typed".into()).unwrap();
    let m = bench.notes.open("m.md").unwrap();
    bench.notes.edit(m.session, "typed too".into()).unwrap();
    bench
        .notes
        .desk
        .draft_due(Instant::now() + Duration::from_millis(200));
    assert_eq!(bench.read("n.md"), "old"); // only the draft is written
    bench.put("m.md", b"theirs");
    bench.crash();

    // Shown at once, and saved by the usual rules.
    assert_eq!(bench.notes.open("n.md").unwrap().text, "typed");
    bench.rest();
    assert_eq!(bench.read("n.md"), "typed");
    assert_eq!(bench.read("m.md"), "theirs");
    assert_eq!(bench.files().len(), 3);
    assert!(bench.files().values().any(|bytes| bytes == b"typed too"));
    // The drafts are done with.
    bench.crash();
    assert_eq!(bench.notes.state().sessions.len(), 0);
}

#[test]
fn text_waits_while_the_folder_is_gone() {
    let bench = Bench::new(&[("n.md", "old")]);
    let away = bench.root().with_extension("away");
    fs::rename(bench.root(), &away).unwrap();
    let open = bench.notes.edit(1, "x".into());
    assert!(open.is_err()); // never opened
    fs::rename(&away, bench.root()).unwrap();
    let open = bench.notes.open("n.md").unwrap();
    fs::rename(bench.root(), &away).unwrap();
    bench.notes.edit(open.session, "typed".into()).unwrap();
    bench.rest();
    bench.notes.look();
    let status = bench.notes.status(open.session).unwrap();
    assert_eq!(status.saving, NoteSaving::Failed);
    assert!(bench.notes.overview().problem.is_some());
    // Not made anew somewhere, and nothing can be arranged meanwhile.
    assert!(!bench.root().exists());
    assert!(bench.notes.create("", None).is_err());

    fs::rename(&away, bench.root()).unwrap();
    bench.rest();
    bench.notes.look();
    assert_eq!(bench.read("n.md"), "typed");
    assert!(bench.notes.overview().problem.is_none());
}

#[test]
fn a_read_only_note_is_not_replaced() {
    let bench = Bench::new(&[("n.md", "old")]);
    let path = bench.root().join("n.md");
    let mut rights = fs::metadata(&path).unwrap().permissions();
    rights.set_readonly(true);
    fs::set_permissions(&path, rights).unwrap();
    let session = bench.type_in("n.md", "new");
    assert_eq!(bench.read("n.md"), "old");
    let status = bench.notes.status(session).unwrap();
    assert_eq!(status.saving, NoteSaving::Failed);
    assert!(status.problem.unwrap().message().contains("read-only"));
    // The others go on; this one can be deleted, but not lose its draft.
    bench.notes.create("", Some("m")).unwrap();
    assert!(bench.notes.rename("n.md", "o").is_err());
    bench.notes.save_now();
    bench.notes.delete("n.md").unwrap();
    bench.rest();
    assert!(!path.exists());
    assert!(config::Draft::left(bench.data.path(), &bench.shown()).is_empty());
}

#[test]
fn going_to_another_folder_saves_first() {
    let bench = Bench::new(&[("n.md", "old")]);
    let other = Bench::closed(&[("m.md", "m")]);
    let open = bench.notes.open("n.md").unwrap();
    bench.notes.edit(open.session, "typed".into()).unwrap();
    bench
        .notes
        .use_folder(&other.root().to_string_lossy())
        .unwrap();
    assert_eq!(bench.read("n.md"), "typed");
    assert_eq!(bench.notes.tree().notes, ["m.md"]);
    let overview = bench.notes.overview();
    assert_eq!(overview.recent.len(), 1);
    assert_eq!(overview.last_note, None);
}

#[test]
fn peeking_opens_nothing_and_touches_no_file() {
    let bench = Bench::new(&[("Reading/Paper.md", "top\n# Method\nhow")]);
    let file = bench.root().join("Reading/Paper.md");
    let before = fs::metadata(&file).unwrap().modified().unwrap();
    let sessions = bench.notes.state().last_session;
    let peek = bench
        .notes
        .peek("Reading/Paper.md", Some("Method"))
        .unwrap();
    assert_eq!(peek.text, "# Method\nhow");
    assert!(peek.changed_on.is_some());
    assert!(bench.notes.peek("Reading/None.md", None).is_err());
    assert_eq!(bench.notes.state().last_session, sessions);
    assert!(bench.notes.state().sessions.is_empty());
    assert_eq!(fs::metadata(&file).unwrap().modified().unwrap(), before);
}
