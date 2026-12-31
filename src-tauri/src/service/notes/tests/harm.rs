//! Ways notes were once hurt, each as a test: another program writing in the
//! worst moment, a crash in the middle, files that cannot be read.

use std::sync::mpsc;
use std::thread;

use super::*;
use crate::entity::note::NoteSaving;
use crate::service::notes::swap::{BEFORE_SWAP, FAIL_AFTER};

/// Has `write` run as another program just before a note is swapped.
fn meanwhile(write: impl FnMut(&Path) + 'static) {
    BEFORE_SWAP.with_borrow_mut(|hook| *hook = Some(Box::new(write)));
}

fn holds(bench: &Bench, text: &str) -> bool {
    bench.files().values().any(|bytes| bytes == text.as_bytes())
}

#[test]
fn what_another_program_writes_in_the_last_moment_is_kept() {
    let bench = Bench::new(&[]);
    let turn = std::rc::Rc::new(std::cell::Cell::new(0));
    let theirs = turn.clone();
    meanwhile(move |path| fs::write(path, format!("theirs {}", theirs.get())).unwrap());
    for i in 0..3000 {
        turn.set(i);
        let note = format!("n{i}.md");
        fs::write(bench.root().join(&note), "start").unwrap();
        bench.type_in(&note, &format!("mine {i}"));
        assert!(holds(&bench, &format!("theirs {i}")), "lost theirs {i}");
        assert!(holds(&bench, &format!("mine {i}")), "lost mine {i}");
        let notices = bench.notes.overview().notices;
        assert_eq!(notices.len(), 1, "told once of {i}: {notices:?}");
        bench.notes.dismiss_notices(&notices);
        for path in bench.files().keys() {
            fs::remove_file(bench.root().join(path)).unwrap();
        }
    }
    meanwhile(|_| {});
}

#[test]
fn a_note_that_keeps_changing_outside_keeps_being_saved() {
    let long = "注".repeat(80); // 240 bytes, 83 left for .md and more
    let first = format!("{long}.md");
    let bench = Bench::new(&[(first.as_str(), "start")]);
    let open = bench.notes.open(&first).unwrap();
    let mut path = first;
    for i in 0..40 {
        bench.put(&path, format!("theirs {i}").as_bytes());
        bench.notes.edit(open.session, format!("mine {i}")).unwrap();
        bench.rest();
        let status = bench.notes.status(open.session).unwrap();
        assert_eq!(
            status.saving,
            NoteSaving::Saved,
            "{i}: {:?}",
            status.problem
        );
        assert!(
            status.path.matches("(your version").count() == 1,
            "{}",
            status.path
        );
        path = status.path;
        assert_eq!(bench.read(&path), format!("mine {i}"));
    }
}

fn many_links(count: usize) -> Bench {
    let bench = Bench::closed(&[("Old.md", "self"), ("a/Other.md", "")]);
    for i in 0..count {
        bench.put(&format!("n{i}.md"), b"see [[Old]] and [[Other]]\r\n");
    }
    bench
        .notes
        .use_folder(&bench.root().to_string_lossy())
        .unwrap();
    bench.notes.look();
    bench
}

#[test]
fn a_rename_cut_short_is_finished_at_the_next_start() {
    let mut bench = many_links(40);
    bench.notes.state().folder.as_mut().unwrap().dies_after = Some(7);
    let _ = bench.notes.rename("Old.md", "New");
    // Changed by another program before the next start.
    let old = |bench: &Bench| {
        let files = bench.files();
        let old = files.iter().filter(|(_, b)| b.starts_with(b"see [[Old]]"));
        old.map(|(path, _)| path.clone()).collect::<Vec<_>>()
    };
    assert!(old(&bench).len() > 10);
    let touched = old(&bench).pop().unwrap();
    let locked = old(&bench)[0].clone();
    let path = bench.root().join(&locked);
    let mut rights = fs::metadata(&path).unwrap().permissions();
    rights.set_readonly(true);
    fs::set_permissions(&path, rights).unwrap();
    bench.put(&touched, b"see [[Old]] and more");
    bench.crash();
    bench.notes.look();
    // The changed one too; the read-only one is left, and named.
    assert_eq!(bench.read(&touched), "see [[New]] and more");
    assert_eq!(old(&bench), std::slice::from_ref(&locked));
    let told = format!("{:?}", bench.notes.overview());
    assert!(told.contains(&locked), "{told}");
    // Only once.
    bench.put("late.md", b"see [[Old]]");
    bench.crash();
    assert_eq!(bench.read("late.md"), "see [[Old]]");
}

#[test]
fn notes_that_cannot_be_read_are_named() {
    let bench = Bench::closed(&[("Old.md", ""), ("fine.md", "[[Old]]")]);
    bench.put("legacy.md", b"\xb9\xab [[Old]]");
    bench.put("unrelated.md", b"\xb9\xab nothing");
    let big = format!("{}[[Old]]", "x\n".repeat(2_600_000));
    bench.put("big.md", big.as_bytes());
    bench
        .notes
        .use_folder(&bench.root().to_string_lossy())
        .unwrap();
    bench.notes.look();
    let moved = bench.notes.rename("Old.md", "New").unwrap();
    assert_eq!(moved.relinked, 1);
    assert_eq!(moved.not_relinked, ["big.md", "legacy.md"]);
    assert_eq!(bench.read("big.md").len(), big.len());
}

#[test]
fn text_that_may_be_a_link_is_left_and_named() {
    let odd = "<div>\n[[Old]]\n</div>\n";
    let bench = Bench::new(&[("Old.md", ""), ("odd.md", odd), ("code.md", "`[[Old]]`")]);
    let moved = bench.notes.rename("Old.md", "New").unwrap();
    assert_eq!(bench.read("odd.md"), odd);
    assert_eq!(moved.not_relinked, ["odd.md"]);
}

#[test]
fn typing_goes_on_in_a_note_whose_links_were_updated() {
    let bench = Bench::new(&[("Old.md", ""), ("n.md", "see [[Old|it]]\nend")]);
    let open = bench.notes.open("n.md").unwrap();
    bench.notes.rename("Old.md", "New").unwrap();
    // The window has not heard of it: it still shows the old text.
    let typed = "see [[Old|it]]\nend typed".to_string();
    bench.notes.edit(open.session, typed).unwrap();
    bench.rest();
    assert_eq!(bench.read("n.md"), "see [[New|it]]\nend typed");
    assert_eq!(bench.files().len(), 2);
    // And without typing, it is given the new text.
    bench.notes.rename("New.md", "Newer").unwrap();
    let again = bench.notes.open("n.md").unwrap();
    assert_ne!(again.session, open.session);
    assert_eq!(again.text, "see [[Newer|it]]\nend typed");
}

#[test]
fn a_hard_link_stays_one() {
    let bench = Bench::new(&[("n.md", "old"), ("Old.md", ""), ("m.md", "[[Old]]")]);
    let elsewhere = tempfile::tempdir_in(bench.root().parent().unwrap()).unwrap();
    for name in ["n.md", "m.md"] {
        fs::hard_link(bench.root().join(name), elsewhere.path().join(name)).unwrap();
    }
    bench.type_in("n.md", "new");
    bench.notes.rename("Old.md", "New").unwrap();
    let there = |name| fs::read_to_string(elsewhere.path().join(name)).unwrap();
    assert_eq!(
        (there("n.md").as_str(), there("m.md").as_str()),
        ("new", "[[New]]")
    );
}

#[test]
fn text_reaches_a_draft_while_the_drive_hangs() {
    let bench = Bench::new(&[("n.md", "old")]);
    let open = bench.notes.open("n.md").unwrap();
    let hanging = bench.notes.state(); // as while a save waits for the drive
    thread::scope(|scope| {
        let (done, wait) = mpsc::channel();
        let notes = &bench.notes;
        scope.spawn(move || {
            notes.edit(open.session, "typed".into()).unwrap();
            notes
                .desk
                .draft_due(Instant::now() + Duration::from_secs(1));
            done.send(()).unwrap();
        });
        let in_time = wait.recv_timeout(Duration::from_secs(5)).is_ok();
        drop(hanging);
        assert!(in_time, "typing waited for the drive");
    });
    let root = bench.shown();
    assert_eq!(
        config::Draft::left(bench.data.path(), &root)[0].1.text,
        "typed"
    );
}

#[test]
fn waiting_for_others_does_not_put_off_the_next_look() {
    let bench = Bench::new(&[("n.md", "old")]);
    bench.notes.set_page_open(true);
    let busy = bench.notes.state(); // as while a save waits for the drive
    thread::scope(|scope| {
        let look = scope.spawn(|| bench.notes.look());
        thread::sleep(Duration::from_millis(400));
        drop(busy);
        look.join().unwrap();
    });
    let rest = bench.notes.state().look_at - Instant::now();
    assert!(rest <= Duration::from_secs(3), "{rest:?}");
}

#[cfg(windows)]
#[test]
fn a_save_keeps_what_windows_knows_of_a_file() {
    use std::os::windows::fs::MetadataExt;
    use windows_sys::Win32::Storage::FileSystem::{SetFileAttributesW, FILE_ATTRIBUTE_HIDDEN};
    let bench = Bench::new(&[("n.md", "old")]);
    let path = bench.root().join("n.md");
    fs::write(format!("{}:mark", path.display()), "kept").unwrap();
    let day_ago = std::time::SystemTime::now() - Duration::from_secs(86_400);
    let file = fs::File::options().write(true).open(&path).unwrap();
    use std::os::windows::fs::FileTimesExt;
    file.set_times(fs::FileTimes::new().set_created(day_ago))
        .unwrap();
    drop(file);
    let wide: Vec<u16> = path.to_string_lossy().encode_utf16().chain([0]).collect();
    // SAFETY: zero-terminated, and lives until the call returns.
    unsafe { SetFileAttributesW(wide.as_ptr(), FILE_ATTRIBUTE_HIDDEN) };
    bench.type_in("n.md", "new");
    let meta = fs::metadata(&path).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), "new");
    assert!(meta.created().unwrap() < std::time::SystemTime::now() - Duration::from_secs(80_000));
    assert_ne!(meta.file_attributes() & FILE_ATTRIBUTE_HIDDEN, 0);
    assert_eq!(
        fs::read_to_string(format!("{}:mark", path.display())).unwrap(),
        "kept"
    );
}

// ---------------------------------------------------------------------------
// The same note open in VS Code

/// Saves as VS Code does: empties the file, then writes it.
fn save_there(bench: &Bench, path: &str, text: &str) {
    let full = bench.root().join(path);
    fs::write(&full, "").unwrap();
    thread::sleep(Duration::from_millis(5));
    let mut file = fs::OpenOptions::new().write(true).open(&full).unwrap();
    std::io::Write::write_all(&mut file, text.as_bytes()).unwrap();
}

#[test]
fn changes_in_different_places_become_one_text() {
    let start = "# Run\r\none\r\ntwo\r\nthree\r\n";
    let bench = Bench::new(&[("n.md", start)]);
    let open = bench.notes.open("n.md").unwrap();
    bench
        .notes
        .edit(open.session, "# Run 14\none\ntwo\nthree\n".into())
        .unwrap();
    save_there(&bench, "n.md", &(start.to_string() + "four\r\n"));
    bench.rest();
    assert_eq!(
        bench.read("n.md"),
        "# Run 14\r\none\r\ntwo\r\nthree\r\nfour\r\n"
    );
    assert_eq!(bench.files().len(), 1);
    let status = bench.notes.status(open.session).unwrap();
    assert!(status.is_outdated && bench.notes.overview().notices.is_empty());

    // The window types on before it has the new text.
    bench
        .notes
        .edit(open.session, "# Run 14b\none\ntwo\nthree\n".into())
        .unwrap();
    bench.rest();
    assert_eq!(
        bench.read("n.md"),
        "# Run 14b\r\none\r\ntwo\r\nthree\r\nfour\r\n"
    );
    let again = bench.notes.open("n.md").unwrap();
    assert_ne!(again.session, open.session);
    assert!(again.text.ends_with("three\nfour\n"));
}

#[test]
fn a_note_saved_there_every_second_is_followed() {
    let bench = Bench::new(&[("n.md", "a\nb\nc\n")]);
    let mut text = "a\nb\nc\n".to_string();
    for i in 0..5 {
        // There, then here, each on top of what the other left.
        text = text.replace("a", &format!("a{i}"));
        save_there(&bench, "n.md", &text);
        bench.notes.look();
        let open = bench.notes.open("n.md").unwrap();
        assert_eq!(open.text, text);
        text.push_str(&format!("here {i}\n"));
        bench.type_in("n.md", &text);
        assert_eq!(bench.read("n.md"), text);
    }
    assert_eq!(bench.files().len(), 1);
}

#[test]
fn half_a_save_is_not_taken_for_an_empty_note() {
    let bench = Bench::new(&[("n.md", "text")]);
    let open = bench.notes.open("n.md").unwrap();
    fs::write(bench.root().join("n.md"), "").unwrap();
    bench.notes.look();
    assert_eq!(bench.notes.search("text").total, 1);
    thread::scope(|scope| {
        scope.spawn(|| {
            thread::sleep(Duration::from_millis(80));
            fs::write(bench.root().join("n.md"), "text and more").unwrap();
        });
        let again = bench.notes.open("n.md").unwrap();
        assert_eq!(again.text, "text and more");
        assert_ne!(again.session, open.session);
    });
}

#[test]
fn a_save_overwritten_just_before_the_end_is_not_left_behind() {
    // At the end no later look can find it: a quit, then another folder.
    for is_quit in [true, false] {
        let bench = Bench::new(&[("n.md", "one\ntwo\nthree\n")]);
        bench.type_in("n.md", "one mine\ntwo\nthree\n");
        save_there(&bench, "n.md", "one\ntwo\nthree theirs\n");
        if is_quit {
            bench.notes.save_now();
        } else {
            let other = tempfile::tempdir().unwrap();
            let other = other.path().to_string_lossy();
            bench.notes.use_folder(&other).unwrap();
        }
        assert_eq!(bench.read("n.md"), "one mine\ntwo\nthree theirs\n");
        assert_eq!(bench.files().len(), 1);
    }
}

#[test]
fn a_save_that_was_overwritten_unseen_is_saved_again() {
    let bench = Bench::new(&[("n.md", "one\ntwo\nthree\n")]);
    let session = bench.type_in("n.md", "one mine\ntwo\nthree\n");
    // It had looked before our save, and writes after it.
    save_there(&bench, "n.md", "one\ntwo\nthree theirs\n");
    thread::sleep(Duration::from_millis(1100));
    bench.rest();
    assert_eq!(bench.read("n.md"), "one mine\ntwo\nthree theirs\n");
    assert_eq!(bench.files().len(), 1);
    // Later changes there are meant, also when they take ours back.
    let _ = session;
    thread::sleep(Duration::from_millis(1100));
    save_there(&bench, "n.md", "one\ntwo\nthree theirs\n");
    thread::sleep(Duration::from_millis(1100));
    bench.rest();
    assert_eq!(bench.read("n.md"), "one\ntwo\nthree theirs\n");
}

#[test]
fn the_same_place_changed_in_both_keeps_both() {
    let bench = Bench::new(&[("n.md", "one\ntwo\n")]);
    let open = bench.notes.open("n.md").unwrap();
    bench
        .notes
        .edit(open.session, "one mine\ntwo\n".into())
        .unwrap();
    save_there(&bench, "n.md", "one theirs\ntwo\n");
    bench.rest();
    assert_eq!(bench.read("n.md"), "one theirs\ntwo\n");
    assert!(holds(&bench, "one mine\ntwo\n"));
    assert_eq!(bench.files().len(), 2);
}

#[test]
fn a_window_that_lags_behind_takes_nothing_back() {
    let start = "one\n\ntwo\n\nthree\n\nfour\n";
    let bench = Bench::new(&[("n.md", start)]);
    let open = bench.notes.open("n.md").unwrap();
    // They save, we merge; the window has not got theirs yet.
    save_there(&bench, "n.md", &start.replace("two", "two theirs"));
    bench
        .notes
        .edit(open.session, start.replace("one", "one mine"))
        .unwrap();
    bench.rest();
    // And they save again without having seen it.
    let again = start
        .replace("two", "two theirs")
        .replace("four", "four theirs");
    save_there(&bench, "n.md", &again);
    bench
        .notes
        .edit(open.session, start.replace("one", "one mine too"))
        .unwrap();
    bench.rest();
    assert_eq!(bench.read("n.md"), again.replace("one", "one mine too"));
    assert_eq!(bench.files().len(), 1);
}

#[test]
fn the_window_does_not_follow_into_a_text_without_its_own() {
    let bench = Bench::new(&[("n.md", "one\ntwo\nthree\n")]);
    let first = bench.type_in("n.md", "one mine\ntwo\nthree\n");
    save_there(&bench, "n.md", "one\ntwo\nthree theirs\n");
    // A look finds the change before the second look at the save is due.
    let open = bench.notes.open("n.md").unwrap();
    assert_eq!(open.text, "one mine\ntwo\nthree theirs\n");
    assert_ne!(open.session, first);
    let typed = open.text.replace("mine", "mine too");
    bench.notes.edit(open.session, typed.clone()).unwrap();
    bench.rest();
    assert_eq!(bench.read("n.md"), typed);
    assert_eq!(bench.files().len(), 1);
}

#[test]
fn a_save_is_brought_back_also_for_the_text_opened_since() {
    let start = "one\n\ntwo\n\nthree\n";
    let bench = Bench::new(&[("n.md", start)]);
    let first = bench.notes.open("n.md").unwrap();
    // Theirs is merged into our save, so the window gets another session.
    save_there(&bench, "n.md", &start.replace("three", "three theirs"));
    bench
        .notes
        .edit(first.session, start.replace("one", "one mine"))
        .unwrap();
    bench.rest();
    let open = bench.notes.open("n.md").unwrap();
    assert_ne!(open.session, first.session);
    // Overwritten only now, while the user types on.
    save_there(&bench, "n.md", &start.replace("three", "three theirs too"));
    bench
        .notes
        .edit(open.session, open.text.replace("two", "two mine"))
        .unwrap();
    bench.rest();
    assert_eq!(
        bench.read("n.md"),
        "one mine\n\ntwo mine\n\nthree theirs too\n"
    );
    assert_eq!(bench.files().len(), 1);
}

#[test]
fn a_save_that_stops_halfway_is_not_taken_for_a_change_by_others() {
    let start = "one\ntwo\nthree\n".repeat(500);
    for also_putting_back in [false, true] {
        let mut bench = Bench::new(&[("n.md", &start), ("Old.md", ""), ("m.md", "[[Old]]")]);
        let twin = tempfile::tempdir_in(bench.root().parent().unwrap()).unwrap();
        // Written in place on every system.
        fs::hard_link(bench.root().join("n.md"), twin.path().join("n.md")).unwrap();
        let open = bench.notes.open("n.md").unwrap();
        FAIL_AFTER.set(Some((3000, also_putting_back)));
        let text = format!("mine\n{start}");
        bench.notes.edit(open.session, text.clone()).unwrap();
        bench.rest();
        let status = bench.notes.status(open.session).unwrap();
        assert_eq!(status.saving, NoteSaving::Failed);
        // Still so at the next try, while the user types on, and looks.
        let text = format!("{text}more\n");
        bench.notes.edit(open.session, text.clone()).unwrap();
        bench.notes.look();
        bench.rest();
        let status = bench.notes.status(open.session).unwrap();
        assert_eq!(status.saving, NoteSaving::Failed);
        assert!(bench.notes.overview().notices.is_empty());
        assert_eq!(bench.notes.search("three").total, 1);
        assert_eq!(bench.notes.open("n.md").unwrap().text, text);
        assert!(bench.notes.rename("n.md", "x").is_err());
        FAIL_AFTER.set(None);
        if also_putting_back {
            bench.notes.desk.draft_all();
            bench.crash(); // the text of the draft and the record, in one
        }
        bench.rest();
        assert_eq!(bench.read("n.md"), text);
        assert_eq!(bench.files().len(), 3);
        assert_eq!(
            bench
                .data
                .path()
                .join("note-saves")
                .read_dir()
                .unwrap()
                .count(),
            0
        );
    }
}

/// A virus scanner can hold a file just when EnvForIO starts.
#[cfg(unix)]
#[test]
fn a_draft_that_cannot_be_read_now_is_not_lost() {
    use std::os::unix::fs::PermissionsExt;
    let mut bench = Bench::new(&[("n.md", "old")]);
    let open = bench.notes.open("n.md").unwrap();
    bench
        .notes
        .edit(open.session, "old and first".into())
        .unwrap();
    bench.notes.desk.draft_all();
    let drafts = || fs::read_dir(bench.data.path().join("note-drafts")).unwrap();
    let draft = drafts().next().unwrap().unwrap().path();
    let allow = |mode| fs::set_permissions(&draft, fs::Permissions::from_mode(mode)).unwrap();
    allow(0o000);
    bench.notes = Notes::new(bench.data.path().into(), delete, |_| {});
    bench.notes.look();
    // Meanwhile the same note is typed in and saved.
    let open = bench.notes.open("n.md").unwrap();
    bench
        .notes
        .edit(open.session, "second, old".into())
        .unwrap();
    bench.notes.desk.draft_all();
    bench.rest();
    assert_eq!(bench.read("n.md"), "second, old");
    allow(0o644);
    bench.crash();
    bench.rest();
    assert!(holds(&bench, "old and first"), "{:?}", bench.files().keys());
}

#[cfg(unix)]
#[test]
fn a_copy_that_cannot_be_written_yet_is_not_given_up() {
    use std::os::unix::fs::PermissionsExt;
    let bench = Bench::new(&[("n.md", "one\n")]);
    bench.type_in("n.md", "one mine\n");
    save_there(&bench, "n.md", "one theirs\n");
    let allow = |mode| fs::set_permissions(bench.root(), fs::Permissions::from_mode(mode));
    allow(0o555).unwrap();
    let mut rests = Vec::new();
    for _ in 0..5 {
        bench.rest();
        let next = bench.notes.state().next_save().unwrap();
        rests.push(next.as_secs_f32().round() as u32);
    }
    assert_eq!(rests, [0, 1, 5, 30, 30]);
    allow(0o755).unwrap();
    bench.rest();
    assert!(holds(&bench, "one mine\n") && holds(&bench, "one theirs\n"));
    assert_eq!(bench.notes.overview().notices.len(), 1);
}

#[test]
fn text_added_or_typed_is_kept_when_it_is_written_over() {
    let start = "# A\n\none\n";
    for theirs in [start, "# A\n\none\n\ntheirs\n", "# A\n\none more\n"] {
        for is_added in [true, false] {
            let bench = Bench::new(&[("n.md", start)]);
            if is_added {
                bench.notes.append("n.md", "mine\n").unwrap();
            } else {
                bench.type_in("n.md", "# A\n\none\n\nmine\n");
            }
            bench.put("n.md", theirs.as_bytes());
            bench.rest();
            assert_eq!(bench.read("n.md"), theirs);
            assert!(
                holds(&bench, "# A\n\none\n\nmine\n"),
                "{is_added} {theirs:?}"
            );
            assert_eq!(bench.notes.overview().notices.len(), 1);
        }
    }
}

#[test]
fn a_clock_that_is_wrong_hides_nothing() {
    for (behind, ahead) in [(3600, 0), (0, 3), (0, 3600)] {
        let bench = Bench::new(&[("n.md", "one\n\ntwo\n")]);
        bench.type_in("n.md", "one mine\n\ntwo\n");
        bench.put("n.md", b"one\n\ntwo theirs\n");
        let time = std::time::SystemTime::now() + Duration::from_secs(ahead);
        let file = fs::File::options()
            .write(true)
            .open(bench.root().join("n.md"));
        let time = time - Duration::from_secs(behind);
        file.unwrap().set_modified(time).unwrap();
        bench.rest();
        assert_eq!(bench.read("n.md"), "one mine\n\ntwo theirs\n");
    }
}
