//! The history of real notes in a real folder. Time is passed in, in ms from
//! `T`; the notes themselves are written now.

use std::fs;
use std::sync::atomic::{AtomicUsize, Ordering};

use super::*;
use crate::service::notes::tests::Bench;

const MINUTE: i64 = 60_000;
const DAY: i64 = 24 * 60 * MINUTE;

struct Past {
    bench: Bench,
    history: NoteHistory,
    now: i64,
    troubles: Arc<AtomicUsize>,
}

fn history_of(bench: &Bench, troubles: &Arc<AtomicUsize>) -> NoteHistory {
    let count = troubles.clone();
    let tell = move |news| {
        if news == News::Trouble {
            count.fetch_add(1, Ordering::Relaxed);
        }
    };
    let path = bench.data.path().join("note-history.db");
    NoteHistory::new(path, bench.notes.heard.clone(), tell)
}

impl Past {
    fn new(files: &[(&str, &str)]) -> Self {
        let bench = Bench::new(files);
        let troubles = Arc::default();
        let past = Self {
            history: history_of(&bench, &troubles),
            bench,
            now: now(),
            troubles,
        };
        past.history.round(past.now);
        past
    }

    /// Time goes by.
    fn wait(&mut self, ms: i64) {
        self.history.round(self.now);
        self.now += ms;
        self.history.round(self.now);
    }

    /// Another program writes, and EnvForIO finds it.
    fn others_write(&self, path: &str, text: &str) {
        self.bench.put(path, text.as_bytes());
        self.bench.look();
        self.history.round(self.now);
    }

    fn restart(&mut self, meanwhile: impl FnOnce(&Bench)) {
        self.history.finish();
        meanwhile(&self.bench);
        self.bench.crash();
        self.history = history_of(&self.bench, &self.troubles);
        self.bench.look();
        self.history.round(self.now);
    }

    fn versions(&self, path: &str) -> Vec<(String, VersionBy)> {
        let now = CompareWith::Now;
        let listed = self.history.list(path, "").unwrap().versions;
        let text = |id| self.history.version(id, now, "").unwrap().text;
        listed.iter().rev().map(|v| (text(v.id), v.by)).collect()
    }

    /// Only the texts, the oldest first.
    fn texts(&self, path: &str) -> Vec<String> {
        self.versions(path).into_iter().map(|v| v.0).collect()
    }

    /// What the window does: keeps what the editor has, then types the old
    /// text in its place. The typing rests later.
    fn restore(&self, path: &str, nth: usize) -> i64 {
        let open = self.bench.notes.open(path).unwrap();
        let listed = self.history.list(path, &open.text).unwrap().versions;
        let id = listed[listed.len() - 1 - nth].id;
        let old = self.history.version(id, CompareWith::Now, &open.text);
        let note = self.history.keep(path, &open.text).unwrap().unwrap();
        let old = old.unwrap().text;
        self.bench.notes.edit(open.session, old).unwrap();
        note
    }
}

use VersionBy::{BeforeRestore, Both, EnvForIO, First, OtherProgram, WhileClosed, WhileOff};

fn version(text: &str, by: VersionBy) -> (String, VersionBy) {
    (text.to_string(), by)
}

// ---------------------------------------------------------------------------
// When a version is made

#[test]
fn one_after_a_pause_and_the_text_before_the_first_change() {
    let mut past = Past::new(&[("a.md", "old"), ("b.md", "never touched")]);
    for text in ["old o", "old on", "old one"] {
        past.bench.type_in("a.md", text);
        past.wait(2000);
    }
    assert_eq!(past.versions("a.md"), [version("old", First)]);
    past.wait(MINUTE);
    let both = [version("old", First), version("old one", EnvForIO)];
    assert_eq!(past.versions("a.md"), both);
    past.wait(DAY);
    assert_eq!(past.versions("a.md"), both);
    assert!(past.versions("b.md").is_empty());

    // On and on without a pause: now and then all the same.
    for n in 0..45 {
        past.bench.type_in("a.md", &format!("old one {n}"));
        past.wait(30_000);
    }
    assert_eq!(past.texts("a.md").len(), 4);
}

#[test]
fn what_another_program_writes_is_a_version_of_its_own() {
    let mut past = Past::new(&[("a.md", "one\n\ntwo\n\nthree\n")]);
    past.bench.type_in("a.md", "ONE\n\ntwo\n\nthree\n");
    past.others_write("a.md", "git\n");
    past.bench.type_in("a.md", "git, mine\n");
    past.wait(MINUTE);
    assert_eq!(
        past.versions("a.md"),
        [
            version("one\n\ntwo\n\nthree\n", First),
            version("ONE\n\ntwo\n\nthree\n", EnvForIO), // not lost to Git
            // "git" alone is in it, and the last turn was just now.
            version("git, mine\n", Both),
        ]
    );
}

#[test]
fn a_change_merged_while_saving_is_seen_too() {
    let mut past = Past::new(&[("a.md", "one\n\ntwo\n\nthree\n")]);
    past.bench.notes.open("a.md").unwrap();
    let open = past.bench.notes.open("a.md").unwrap();
    past.bench
        .notes
        .edit(open.session, "ONE\n\ntwo\n\nthree\n".into())
        .unwrap();
    past.bench.put("a.md", b"one\n\ntwo\n\nTHREE\n"); // and no look before the save
    past.bench.rest();
    past.wait(MINUTE);
    assert_eq!(
        past.versions("a.md"),
        [
            version("one\n\ntwo\n\nthree\n", First),
            version("one\n\ntwo\n\nTHREE\n", OtherProgram),
            version("ONE\n\ntwo\n\nTHREE\n", EnvForIO),
        ]
    );
}

#[test]
fn a_change_while_closed_is_found_at_the_next_start() {
    let mut past = Past::new(&[("a.md", "one"), ("b.md", "b")]);
    past.bench.type_in("a.md", "two");
    past.restart(|bench| {
        bench.put("a.md", b"three");
        bench.put("b.md", b"b2"); // has no history, so nothing is known of it
    });
    assert_eq!(
        past.versions("a.md"),
        [
            version("one", First),
            version("two", EnvForIO),
            version("three", WhileClosed)
        ]
    );
    assert!(past.versions("b.md").is_empty());
}

/// Ended at once: a crash, a power cut, the task manager.
fn kill(past: &mut Past, meanwhile: impl FnOnce(&Bench)) {
    past.history.round(past.now);
    meanwhile(&past.bench);
    past.bench.crash();
    past.history = history_of(&past.bench, &past.troubles);
    past.bench.look();
    past.history.round(past.now);
}

#[test]
fn what_envforio_wrote_before_it_was_ended_is_its_own() {
    let mut past = Past::new(&[("a.md", "one"), ("b.md", "b"), ("c.md", "see [[b]]")]);
    past.bench.type_in("a.md", "two"); // no pause, so no version
    past.bench.type_in("b.md", "bb");
    past.bench.notes.rename("b.md", "d").unwrap(); // writes in c.md, too
    kill(&mut past, |_| {});
    let one = [version("one", First), version("two", EnvForIO)];
    assert_eq!(past.versions("a.md"), one);
    assert_eq!(past.versions("d.md")[1], version("bb", EnvForIO));
    assert_eq!(past.versions("c.md")[1], version("see [[d]]", EnvForIO));

    // Somebody else after that: then it is not.
    past.bench.type_in("a.md", "three");
    kill(&mut past, |bench| bench.put("a.md", b"theirs"));
    assert_eq!(past.versions("a.md")[2..], [version("theirs", WhileClosed)]);
    // Nor when they brought back a text EnvForIO wrote long ago.
    past.bench.type_in("a.md", "four");
    past.restart(|bench| bench.put("a.md", b"three"));
    let last = past.versions("a.md").pop();
    assert_eq!(last, Some(version("three", WhileClosed)));
}

#[test]
fn an_empty_new_note_is_no_version() {
    let mut past = Past::new(&[]);
    let path = past.bench.notes.create("", None).unwrap();
    past.bench.type_in(&path, "first words");
    past.wait(MINUTE);
    assert_eq!(past.versions(&path), [version("first words", EnvForIO)]);
}

#[test]
fn files_that_are_no_text_have_none() {
    let mut past = Past::new(&[("a.md", "text")]);
    past.bench.put("a.md", b"\xb9\xab\xca\xbd"); // GBK
    past.bench.look();
    past.wait(MINUTE);
    past.others_write("a.md", "text again");
    past.wait(MINUTE);
    assert_eq!(
        past.versions("a.md"),
        [version("text", First), version("text again", OtherProgram)]
    );
    let large = "word ".repeat(1_100_000);
    past.others_write("large.md", &large);
    past.others_write("large.md", &(large + "x"));
    past.wait(MINUTE);
    assert!(past.versions("large.md").is_empty());
}

// ---------------------------------------------------------------------------
// Two programs take turns

#[test]
fn turns_make_at_most_one_version_a_minute() {
    let mut past = Past::new(&[("a.md", "top\n")]);
    let mut text = "top\n".to_string();
    for n in 0..90 {
        text += &format!("mine {n}\n");
        past.bench.type_in("a.md", &text);
        past.wait(1000);
        text += &format!("theirs {n}\n");
        past.others_write("a.md", &text);
        past.wait(1000);
    }
    past.wait(MINUTE);
    let versions = past.versions("a.md");
    // The first text, one in each of the three minutes, and the last text.
    assert_eq!(versions.len(), 5, "{versions:?}");
    assert_eq!(versions[4], version(&text, Both));
}

#[test]
fn no_turn_takes_the_only_text_with_some_words() {
    let mut past = Past::new(&[("a.md", "top\n")]);
    let mut written = Vec::new();
    for n in 0..20 {
        // Each writes over what the other one said.
        let mine = format!("top\nmine {}\n", n / 3);
        past.bench.type_in("a.md", &mine);
        past.wait(500);
        let theirs = format!("top\ntheirs {}\n", n / 4);
        past.others_write("a.md", &theirs);
        past.wait(500);
        written.extend([mine, theirs]);
    }
    past.wait(MINUTE);
    let texts = past.texts("a.md");
    for text in written {
        assert!(texts.contains(&text), "{text}");
    }
    // Yet not one for each turn: they only said the same things again.
    assert!(texts.len() < 20, "{texts:?}");
}

#[test]
fn a_text_that_waits_is_kept_before_its_words_go() {
    let mut past = Past::new(&[("a.md", "top\n")]);
    past.bench.type_in("a.md", "top\nmine\n");
    past.others_write("a.md", "theirs\n"); // the turn of this minute
    past.bench.type_in("a.md", "theirs\nonly here\n");
    past.others_write("a.md", "theirs\nonly here\nmore\n"); // so ours can wait
    past.others_write("a.md", "theirs\nmore\n"); // not any more
    past.wait(MINUTE);
    let texts = past.texts("a.md");
    assert!(
        texts.iter().any(|text| text.contains("only here")),
        "{texts:?}"
    );
}

#[test]
fn a_value_or_a_sign_that_was_changed_is_in_a_version() {
    for (mine, theirs) in [
        ("lr 1 is best", "lr 10 is best"),
        ("lr 0.1", "lr 0.15"),
        ("it is not", "it is note"),
        ("👍 → ✗", "more"),
    ] {
        let mut past = Past::new(&[("a.md", "top\n")]);
        past.bench.type_in("a.md", "top\nmine\n");
        past.others_write("a.md", "top\nmine\ntheirs\n");
        past.wait(5000);
        past.bench
            .type_in("a.md", &format!("top\nmine\ntheirs\n{mine}\n"));
        past.wait(50_000);
        past.others_write("a.md", &format!("top\nmine\ntheirs\n{theirs}\n"));
        past.wait(10 * MINUTE);
        let texts = past.texts("a.md");
        let is_kept = |text: &String| text.lines().any(|line| line == mine);
        assert!(texts.iter().any(is_kept), "{mine}: {texts:?}");
    }
}

/// Made-up turns: every line that was there when the other one took over is in
/// a version.
#[test]
fn random_turns_lose_no_line() {
    let mut seed = 7u64;
    let mut roll = |sides: usize| {
        seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
        (seed >> 33) as usize % sides
    };
    for round in 0..10 {
        let mut past = Past::new(&[("a.md", "x00\n")]);
        let mut lines = vec!["x00".to_string()];
        let mut owed: Vec<String> = Vec::new();
        let mut is_ours = true;
        for n in 1..40 {
            let is_next_ours = roll(2) == 0;
            if is_next_ours != is_ours {
                owed.extend(lines.clone());
            }
            is_ours = is_next_ours;
            let at = roll(lines.len());
            match roll(3) {
                0 if lines.len() > 1 => drop(lines.remove(at)),
                1 => lines[at] = format!("x{n:02}"),
                _ => lines.insert(at, format!("x{n:02}")),
            }
            let text = lines.join("\n") + "\n";
            if is_ours {
                past.bench.type_in("a.md", &text);
            } else {
                past.others_write("a.md", &text);
            }
            past.wait([500, 5_000, MINUTE][roll(3)]);
        }
        past.wait(MINUTE);
        let kept = past.texts("a.md").join("\n");
        let kept: Vec<&str> = kept.lines().collect();
        for line in owed {
            assert!(kept.contains(&line.as_str()), "round {round}: {line}");
        }
    }
}

// ---------------------------------------------------------------------------
// Turned off

#[test]
fn turned_off_no_text_is_kept_and_what_is_there_stays() {
    let mut past = Past::new(&[("a.md", "one"), ("b.md", "b")]);
    past.bench.type_in("a.md", "two"); // no pause yet
    past.history.turn(false).unwrap();
    assert!(!past.history.size().unwrap().is_on);
    let before = [version("one", First), version("two", EnvForIO)];
    assert_eq!(past.versions("a.md"), before);

    past.bench.type_in("a.md", "a secret");
    past.wait(MINUTE);
    past.others_write("a.md", "a secret of theirs");
    past.bench.type_in("b.md", "b, another secret");
    past.wait(DAY);
    past.restart(|bench| bench.put("a.md", b"a secret while closed"));
    past.wait(400 * DAY); // nor does age take what is there
    assert_eq!(past.versions("a.md"), before);
    assert!(past.versions("b.md").is_empty());
    let list = past.history.list("a.md", "x").unwrap();
    assert!(!list.is_on && list.problem.is_none());

    // It still follows renames, and a deleted note can be brought back.
    past.bench.notes.rename("a.md", "c").unwrap();
    past.wait(0);
    assert_eq!(past.versions("c.md"), before);
    past.bench.notes.delete("c.md").unwrap();
    past.wait(0);
    let gone = past.history.deleted().unwrap();
    assert_eq!(gone.len(), 1);
    past.history
        .bring_back(&past.bench.notes, gone[0].id)
        .unwrap();
    past.wait(MINUTE);
    assert_eq!(past.bench.read("c.md"), "two");
    assert_eq!(past.versions("c.md"), before);
    let file = fs::read(past.bench.data.path().join("note-history.db")).unwrap();
    assert!(file.len() > 1000);
}

#[test]
fn turned_on_again_it_goes_on_from_the_text_of_now() {
    let mut past = Past::new(&[("a.md", "one"), ("b.md", "b")]);
    past.bench.type_in("a.md", "two");
    past.wait(MINUTE);
    past.history.turn(false).unwrap();
    past.bench.type_in("a.md", "three");
    past.bench.type_in("b.md", "bb");
    past.wait(MINUTE);
    past.bench.type_in("a.md", "four");
    past.history.turn(true).unwrap();
    past.history.turn(true).unwrap();
    past.bench.type_in("a.md", "five");
    past.bench.type_in("b.md", "bbb");
    past.wait(MINUTE);
    assert_eq!(
        past.versions("a.md"),
        [
            version("one", First),
            version("two", EnvForIO),
            version("four", WhileOff),
            version("five", EnvForIO),
        ]
    );
    let of_b = [version("bb", First), version("bbb", EnvForIO)];
    assert_eq!(past.versions("b.md"), of_b);
    past.restart(|_| {});
    assert!(past.history.size().unwrap().is_on);
}

#[test]
fn turned_off_text_is_as_safe_as_before() {
    let mut past = Past::new(&[("a.md", "one\n")]);
    past.bench.type_in("a.md", "two\n");
    past.wait(MINUTE);
    past.history.turn(false).unwrap();
    // Both write in the same place: a note beside it has our text.
    let open = past.bench.notes.open("a.md").unwrap();
    past.bench
        .notes
        .edit(open.session, "mine\n".into())
        .unwrap();
    past.bench.put("a.md", b"theirs\n");
    past.bench.rest();
    assert_eq!(past.bench.read("a.md"), "theirs\n");
    let files = past.bench.files();
    assert!(files.iter().any(|(_, bytes)| bytes == b"mine\n"));
    past.bench.look();
    past.wait(0);

    // A restored version takes no text away.
    past.restore("a.md", 0);
    past.bench.rest();
    past.wait(MINUTE);
    assert_eq!(past.bench.read("a.md"), "one\n");
    let last = past.versions("a.md").pop();
    assert_eq!(last, Some(version("theirs\n", BeforeRestore)));
}

#[test]
fn turned_off_all_can_be_deleted_and_none_come_back() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.bench.type_in("a.md", "two");
    past.wait(MINUTE);
    past.history.turn(false).unwrap();
    past.history.delete_all().unwrap();
    past.bench.type_in("a.md", "three");
    past.wait(MINUTE);
    let size = past.history.size().unwrap();
    assert_eq!((size.versions, size.is_on), (0, false));
}

#[test]
fn turned_off_a_note_is_known_after_a_rename_by_another_program() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.bench.type_in("a.md", "two");
    past.wait(MINUTE);
    past.history.turn(false).unwrap();
    past.bench.type_in("a.md", "not kept");
    past.wait(MINUTE);
    let rename = |bench: &Bench, from: &str, to: &str| {
        fs::rename(bench.root().join(from), bench.root().join(to)).unwrap();
    };
    rename(&past.bench, "a.md", "b.md");
    past.bench.look();
    past.wait(MINUTE);
    assert_eq!(past.texts("b.md"), ["one", "two"]);
    // At once after typing, and while EnvForIO is closed.
    past.bench.type_in("b.md", "nor this");
    rename(&past.bench, "b.md", "c.md");
    past.bench.look();
    past.wait(0);
    past.bench.type_in("c.md", "nor that");
    past.restart(|bench| rename(bench, "c.md", "d.md"));
    assert_eq!(past.texts("d.md"), ["one", "two"]);
    assert!(past.history.deleted().unwrap().is_empty());
    past.history.turn(true).unwrap();
    past.wait(0);
    assert_eq!(past.texts("d.md"), ["one", "two", "nor that"]);
}

#[test]
fn turned_off_it_says_what_goes_when_it_is_turned_on() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.now = now() - 500 * DAY;
    past.bench.type_in("a.md", "two");
    past.wait(MINUTE);
    past.bench.type_in("a.md", "three");
    past.wait(MINUTE);
    past.history.turn(false).unwrap();
    let before = past.texts("a.md");
    past.now = now() + DAY;
    past.wait(0);
    let size = past.history.size().unwrap();
    assert_eq!((size.versions, past.texts("a.md")), (3, before));
    assert!(size.expiring > 0);
    past.history.turn(true).unwrap();
    past.now += DAY;
    past.wait(0);
    let left = past.history.size().unwrap();
    assert_eq!(left.versions, size.versions - size.expiring);
    assert_eq!(left.expiring, 0);
}

#[test]
fn turned_off_a_restore_deletes_no_old_version() {
    let past = Past::new(&[("a.md", "one")]);
    past.history.keep("a.md", "one").unwrap();
    past.history.turn(false).unwrap();
    let set = |size: i64| {
        let mut inner = past.history.inner();
        let sql = format!("UPDATE versions SET size = {size}");
        let path = past.history.path.clone();
        inner.with(&path, |conn| conn.execute_batch(&sql)).unwrap();
    };
    set(store::MOST);
    past.history.keep("a.md", "two").unwrap();
    assert_eq!(past.texts("a.md"), ["one", "two"]);
    past.history.turn(true).unwrap();
    set(store::MOST);
    past.history.keep("a.md", "three").unwrap();
    assert_eq!(past.texts("a.md"), ["three"]);
}

#[test]
fn a_damaged_history_is_told_apart_from_versions() {
    let past = Past::new(&[("a.md", "one")]);
    let old = past.bench.data.path().join("note-history_old.db");
    fs::write(&old, "damaged").unwrap();
    let size = past.history.size().unwrap();
    assert_eq!((size.versions, size.damaged), (0, 7));
    past.history.delete_all().unwrap();
    assert_eq!(past.history.size().unwrap().damaged, 0);
}

// ---------------------------------------------------------------------------
// Renames and deletions

#[test]
fn it_goes_along_with_renames_moves_and_new_links() {
    let mut past = Past::new(&[
        ("a.md", "one"),
        ("in/c.md", "see [[a]]"),
        ("in/deep/d.md", "d"),
    ]);
    past.bench.type_in("a.md", "two");
    past.bench.type_in("in/deep/d.md", "dd");
    past.bench.notes.rename("a.md", "B").unwrap(); // before the pause is over
    past.bench.notes.rename("in", "In").unwrap();
    past.bench.notes.create_folder("", Some("x")).unwrap();
    past.bench.notes.move_to("In", "x").unwrap();
    past.wait(MINUTE);
    assert!(past.versions("a.md").is_empty());
    assert_eq!(past.texts("B.md"), ["one", "two"]);
    assert_eq!(past.texts("x/In/deep/d.md"), ["d", "dd"]);
    assert_eq!(
        past.versions("x/In/c.md"),
        [version("see [[a]]", First), version("see [[B]]", EnvForIO)]
    );
    // Another note under the old name is another note.
    past.bench.put("a.md", b"new here");
    past.bench.look();
    past.bench.type_in("a.md", "newer");
    past.wait(MINUTE);
    assert_eq!(past.texts("a.md"), ["new here", "newer"]);
}

#[test]
fn it_follows_a_rename_by_another_program() {
    let mut past = Past::new(&[("a.md", "one"), ("same.md", "two")]);
    past.bench.type_in("a.md", "two");
    past.wait(MINUTE);
    let rename = |bench: &Bench, from: &str, to: &str| {
        fs::rename(bench.root().join(from), bench.root().join(to)).unwrap();
    };
    rename(&past.bench, "a.md", "b.md");
    past.bench.look();
    past.wait(0);
    assert_eq!(past.texts("b.md"), ["one", "two"]);
    past.restart(|bench| rename(bench, "b.md", "c.md"));
    assert_eq!(past.texts("c.md"), ["one", "two"]);
    assert!(past.texts("same.md").is_empty());
}

#[test]
fn what_git_takes_away_and_brings_back_is_the_same_note() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.bench.type_in("a.md", "two");
    fs::remove_file(past.bench.root().join("a.md")).unwrap();
    past.bench.look();
    past.wait(3 * DAY);
    assert_eq!(past.history.deleted().unwrap().len(), 1);
    past.others_write("a.md", "of a branch");
    past.wait(0);
    assert_eq!(past.texts("a.md"), ["one", "two", "of a branch"]);
    assert!(past.history.deleted().unwrap().is_empty());
}

#[test]
fn a_deleted_note_comes_back_with_its_versions() {
    let mut past = Past::new(&[("in/a.md", "one"), ("b.md", "never changed")]);
    past.bench.type_in("in/a.md", "two");
    past.bench.notes.delete("in").unwrap();
    past.bench.notes.delete("b.md").unwrap();
    past.wait(MINUTE);
    let gone = past.history.deleted().unwrap();
    let mut paths: Vec<&str> = gone.iter().map(|note| note.path.as_str()).collect();
    paths.sort_unstable();
    assert_eq!(paths, ["b.md", "in/a.md"]);
    for note in &gone {
        let path = past.history.bring_back(&past.bench.notes, note.id);
        assert_eq!(path.unwrap(), note.path);
    }
    assert_eq!(past.bench.read("in/a.md"), "two");
    assert_eq!(past.bench.read("b.md"), "never changed");
    past.wait(MINUTE);
    assert_eq!(past.texts("in/a.md"), ["one", "two"]);
    assert!(past.history.deleted().unwrap().is_empty());
}

#[test]
fn a_note_comes_back_with_the_mark_and_the_line_ends_it_had() {
    let text = "\u{feff}one\r\ntwo\r\n";
    let mut past = Past::new(&[("a.md", text), ("b.md", text)]);
    // Written by us over what another program had just written.
    let open = past.bench.notes.open("a.md").unwrap();
    past.bench
        .put("a.md", "\u{feff}one\r\ntwo\r\nthree\r\n".as_bytes());
    past.bench
        .notes
        .edit(open.session, "ONE\ntwo\n".into())
        .unwrap();
    past.bench.rest();
    past.wait(0);
    for path in ["a.md", "b.md"] {
        past.bench.notes.delete(path).unwrap();
    }
    past.wait(0);
    for note in past.history.deleted().unwrap() {
        past.history.bring_back(&past.bench.notes, note.id).unwrap();
    }
    assert_eq!(past.bench.read("a.md"), "\u{feff}ONE\r\ntwo\r\nthree\r\n");
    assert_eq!(past.bench.read("b.md"), text);
}

#[test]
fn a_history_from_before_line_ends_were_kept_goes_on() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.bench.type_in("a.md", "two");
    past.wait(MINUTE);
    past.history.finish();
    let path = past.bench.data.path().join("note-history.db");
    let old = Connection::open(path).unwrap();
    old.execute_batch("ALTER TABLE notes DROP COLUMN form")
        .unwrap();
    drop(old);
    past.restart(|_| {});
    assert_eq!(past.texts("a.md"), ["one", "two"]);
    assert_eq!(past.troubles.load(Ordering::Relaxed), 0);
}

#[test]
fn another_note_of_that_name_is_not_written_over() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.bench.notes.delete("a.md").unwrap();
    past.wait(0);
    let gone = past.history.deleted().unwrap();
    past.bench.put("a.md", b"another"); // not seen yet
    let failed = past.history.bring_back(&past.bench.notes, gone[0].id);
    assert!(failed.unwrap_err().message().contains("another note"));
    assert_eq!(past.bench.read("a.md"), "another");
}

#[test]
fn two_folders_do_not_mix() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.bench.type_in("a.md", "two");
    let other = tempfile::tempdir().unwrap();
    fs::write(other.path().join("a.md"), "other").unwrap();
    let use_folder = |path: &Path| {
        past.bench
            .notes
            .use_folder(&path.to_string_lossy())
            .unwrap()
    };
    use_folder(other.path());
    past.bench.look();
    past.history.round(past.now);
    assert!(past.versions("a.md").is_empty());
    assert!(past.history.deleted().unwrap().is_empty());
    past.bench.type_in("a.md", "other two");
    use_folder(past.bench.root());
    past.bench.look();
    past.wait(0);
    assert_eq!(past.texts("a.md"), ["one", "two"]);
}

// ---------------------------------------------------------------------------
// Restoring

#[test]
fn restoring_keeps_the_text_of_now_first() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.bench.type_in("a.md", "two");
    past.wait(MINUTE);
    // Typed and not saved yet, and in no version.
    let open = past.bench.notes.open("a.md").unwrap();
    past.bench
        .notes
        .edit(open.session, "two and a half".into())
        .unwrap();
    past.restore("a.md", 0);
    past.bench.rest();
    assert_eq!(past.bench.read("a.md"), "one");
    past.wait(MINUTE);
    assert_eq!(
        past.versions("a.md"),
        [
            version("one", First),
            version("two", EnvForIO),
            version("two and a half", BeforeRestore),
            version("one", EnvForIO),
        ]
    );
}

#[test]
fn twice_in_a_row_and_back_again() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.bench.type_in("a.md", "two");
    past.wait(MINUTE);
    past.bench.type_in("a.md", "three");
    past.restore("a.md", 0); // no pause in between, nothing saved
    past.restore("a.md", 1);
    let note = past.restore("a.md", 0);
    past.bench.rest();
    assert_eq!(past.bench.read("a.md"), "one");
    assert_eq!(past.texts("a.md"), ["one", "two", "three", "one", "two"]);
    // The message's Undo, with the note closed and renamed meanwhile.
    past.bench.notes.rename("a.md", "b").unwrap();
    let path = past
        .history
        .put_text(&past.bench.notes, note, "two", "one")
        .unwrap();
    past.bench.rest();
    assert_eq!(
        (path.as_str(), past.bench.read("b.md").as_str()),
        ("b.md", "two")
    );
    // Typed on after it: that is kept first.
    past.bench.type_in("b.md", "two, typed on");
    past.history
        .put_text(&past.bench.notes, note, "three", "two")
        .unwrap();
    past.bench.rest();
    assert_eq!(past.bench.read("b.md"), "three");
    assert!(past.texts("b.md").contains(&"two, typed on".to_string()));
}

#[test]
fn restoring_while_vs_code_writes_loses_neither() {
    let old = "# Plan\n\none\n\ntwo\n\nthree\n";
    let new = "# Plan\n\none, longer\n\ntwo\n\nthree\n";
    let mut past = Past::new(&[("a.md", old)]);
    past.bench.type_in("a.md", new);
    past.wait(MINUTE);
    // Elsewhere in the note: both are in it.
    past.restore("a.md", 0);
    past.bench
        .put("a.md", new.replace("three", "three, theirs").as_bytes());
    past.bench.rest();
    assert_eq!(
        past.bench.read("a.md"),
        old.replace("three", "three, theirs")
    );

    // The same place: the restored text goes to a note beside it, as typing
    // would, and theirs is in the history as well.
    let mut past = Past::new(&[("a.md", old)]);
    past.bench.type_in("a.md", new);
    past.wait(MINUTE);
    past.restore("a.md", 0);
    let theirs = new.replace("one, longer", "one, theirs");
    past.bench.put("a.md", theirs.as_bytes());
    past.bench.rest();
    past.bench.look();
    past.wait(MINUTE);
    assert_eq!(past.bench.read("a.md"), theirs);
    let files = past.bench.files();
    assert!(files
        .iter()
        .any(|(path, bytes)| path.contains("your version") && bytes == old.as_bytes()));
    assert_eq!(past.texts("a.md"), [old, new, theirs.as_str()]);
}

#[test]
fn restoring_when_the_drive_is_gone_or_the_file_is_locked() {
    let mut past = Past::new(&[("in/a.md", "one")]);
    past.bench.type_in("in/a.md", "two");
    past.wait(MINUTE);
    let open = past.bench.notes.open("in/a.md").unwrap();
    // As if the drive was pulled out.
    let away = tempfile::tempdir().unwrap();
    let (here, there) = (past.bench.root().to_path_buf(), away.path().join("n"));
    fs::rename(&here, &there).unwrap();
    past.bench.look();
    past.wait(MINUTE);
    let listed = past.history.list("in/a.md", "two").unwrap().versions;
    assert_eq!(listed.len(), 2, "a drive that is away deletes nothing");
    past.history.keep("in/a.md", "two").unwrap();
    past.bench.notes.edit(open.session, "one".into()).unwrap();
    past.bench.rest(); // fails, and is tried again
    fs::rename(&there, &here).unwrap();
    past.bench.rest();
    assert_eq!(past.bench.read("in/a.md"), "one");
}

#[test]
fn nothing_is_restored_when_the_text_of_now_cannot_be_kept() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.bench.type_in("a.md", "two");
    past.wait(MINUTE);
    past.history.path = past.bench.data.path().join("missing").join("h.db");
    past.history.inner().conn = None;
    let failed = past.history.keep("a.md", "typed").unwrap_err();
    assert!(failed.message().starts_with("Nothing was restored"));
    assert!(past.history.inner().waiting.is_empty());
}

// ---------------------------------------------------------------------------
// Trouble, room and privacy

#[test]
fn a_history_that_cannot_be_written_never_stops_a_save() {
    let mut past = Past::new(&[("a.md", "one")]);
    let real = past.history.path.clone();
    past.history.path = past.bench.data.path().join("missing").join("h.db");
    past.history.inner().conn = None;
    for text in ["two", "three"] {
        past.bench.type_in("a.md", text);
        past.wait(MINUTE);
        assert_eq!(past.bench.read("a.md"), text);
    }
    assert!(past.troubles.load(Ordering::Relaxed) >= 1);
    let told = past.history.take_trouble();
    assert!(matches!(told, Some(HistoryTrouble::NotKept { .. })));
    past.wait(MINUTE);
    assert_eq!(past.history.take_trouble(), None, "told once");
    // It can be written again: nothing is missing.
    past.history.path = real;
    past.wait(MINUTE);
    assert_eq!(past.texts("a.md"), ["one", "two", "three"]);
    assert_eq!(past.history.list("a.md", "").unwrap().problem, None);
}

#[test]
fn a_damaged_file_is_moved_aside() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.bench.type_in("a.md", "two");
    past.wait(MINUTE);
    past.history.inner().conn = None;
    fs::write(&past.history.path, "garbage".repeat(3000)).unwrap();
    past.bench.type_in("a.md", "three");
    past.wait(MINUTE);
    past.bench.type_in("a.md", "four");
    past.wait(MINUTE);
    assert_eq!(past.texts("a.md"), ["three", "four"]);
    let told = past.history.take_trouble();
    assert_eq!(told, Some(HistoryTrouble::BeganAnew));
    let old = past.bench.data.path().join("note-history_old.db");
    assert!(old.exists());
    past.history.delete_all().unwrap();
    assert!(!old.exists() && !past.history.path.exists());
}

#[test]
fn deleting_all_versions_leaves_no_word_behind() {
    let mut past = Past::new(&[("a.md", "one")]);
    past.bench.type_in("a.md", "a secret plan");
    past.wait(MINUTE);
    past.bench.type_in("a.md", "a secret plan, typed on"); // no version yet
    past.history.delete_all().unwrap();
    past.wait(DAY);
    assert_eq!(past.history.size().unwrap().versions, 0);
    assert_eq!(past.bench.read("a.md"), "a secret plan, typed on");
    // It goes on from here.
    past.bench.type_in("a.md", "next");
    past.wait(MINUTE);
    assert_eq!(past.texts("a.md"), ["a secret plan, typed on", "next"]);
}

#[test]
fn old_ones_go_and_the_rest_is_compared_anew() {
    let mut past = Past::new(&[("a.md", "w")]);
    past.now = now() - 100 * DAY;
    // Noon, so that all are on one day.
    let day = chrono::DateTime::from_timestamp_millis(past.now).unwrap();
    let noon = day.with_timezone(&Local).date_naive().and_hms_opt(12, 0, 0);
    let noon = noon.unwrap().and_local_timezone(Local).unwrap();
    past.now = noon.timestamp_millis();
    let mut text = "w".to_string();
    for _ in 0..4 {
        text += " w";
        past.bench.type_in("a.md", &text);
        past.wait(2 * MINUTE);
    }
    past.now = now();
    past.bench.type_in("a.md", "w w w w w w w");
    past.wait(MINUTE);
    past.history.inner().tidied_at = None;
    past.wait(0);
    let listed = past.history.list("a.md", "w").unwrap();
    // The first one is dated by its file, so by now; it was replaced long ago.
    let added: Vec<Option<u32>> = listed
        .versions
        .iter()
        .map(|v| v.summary.as_ref().map(|s| s.words_added))
        .collect();
    assert_eq!(added, [Some(2), None]);
    assert_eq!(listed.now.words_removed, 6);
}

#[test]
fn a_large_note_does_not_push_out_the_others() {
    let conn = file::in_memory();
    let root: Arc<str> = "r".into();
    let mut seed = 1u64;
    let mut noise = |size: usize| -> String {
        let mut letter = || {
            seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
            char::from(b'a' + (seed >> 59) as u8 % 26)
        };
        (0..size).map(|_| letter()).collect()
    };
    for n in 0..30 {
        for (path, size) in [("large.md", 20_000), ("small.md", 200)] {
            store::add(&conn, &root, path, &noise(size), n, EnvForIO).unwrap();
        }
    }
    store::make_room(&conn, 100_000).unwrap();
    let count = |path| {
        let note = store::note_at(&conn, "r", path).unwrap().unwrap();
        store::list(&conn, note).unwrap().len()
    };
    assert_eq!(count("small.md"), 30);
    assert!(
        (5..=8).contains(&count("large.md")),
        "{}",
        count("large.md")
    );
    store::make_room(&conn, 0).unwrap();
    assert_eq!(store::count(&conn).unwrap(), (0, 0));
}

// ---------------------------------------------------------------------------
// How large and how slow: CARGO_PROFILE_TEST_OPT_LEVEL=2 cargo test note_history_measured -- --ignored --nocapture

/// 1,000 notes and a year of writing every day: what is left at its end.
#[test]
#[ignore = "takes a while"]
fn note_history_measured() {
    let folder = tempfile::tempdir().unwrap();
    let path = folder.path().join("note-history.db");
    let conn = file::open(&path).unwrap();
    let words: Vec<&str> = include_str!("../../../../docs/userguide/userguide.md")
        .split_whitespace()
        .collect();
    let mut seed = 1u64;
    let mut roll = |sides: usize| {
        seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
        (seed >> 33) as usize % sides
    };
    // From half a page to a chapter, 6 kB in the middle.
    let mut notes: Vec<Vec<String>> = (0..1000)
        .map(|n| {
            let lines = [8, 12, 20, 30, 40, 60, 400][n % 7];
            let mut line = || {
                (0..5 + roll(50))
                    .map(|_| words[roll(words.len())])
                    .collect::<Vec<_>>()
                    .join(" ")
            };
            (0..lines).map(|_| line()).collect()
        })
        .collect();
    let size: usize = notes.iter().flatten().map(|line| line.len() + 1).sum();
    let start = now() - 365 * DAY;
    let (mut made, mut spent, mut longest) = (0, Duration::ZERO, Duration::ZERO);
    for day in 0..365 {
        // Eight notes a day, five versions of each; most work is on a few.
        for _ in 0..8 {
            let n = if roll(2) == 0 { roll(20) } else { roll(1000) };
            for part in 0..5 {
                let lines = &mut notes[n];
                let at = roll(lines.len());
                let word = words[roll(words.len())];
                match roll(3) {
                    0 => lines.insert(at, format!("{word} {}", lines[at])),
                    _ => lines[at] = format!("{} {word}", lines[at]),
                }
                let text = lines.join("\n\n");
                let at = start + day * DAY + part * 10 * MINUTE;
                let began = std::time::Instant::now();
                let tx = conn.unchecked_transaction().unwrap();
                store::add(&tx, "r", &format!("{n}.md"), &text, at, EnvForIO).unwrap();
                store::make_room(&tx, store::MOST).unwrap();
                tx.commit().unwrap();
                spent += began.elapsed();
                longest = longest.max(began.elapsed());
                made += 1;
            }
        }
        if day % 30 == 0 {
            store::tidy(&conn, start + day * DAY).unwrap();
        }
    }
    println!(
        "1,000 notes of {} MB in all; {made} versions made",
        size / 1_000_000
    );
    println!(
        "before the last tidying: {} MB",
        file::sizes(&path).0 / 1_000_000
    );
    let began = std::time::Instant::now();
    store::tidy(&conn, now()).unwrap();
    println!("tidying took {:?}", began.elapsed());
    let (versions, of) = store::count(&conn).unwrap();
    println!(
        "left: {versions} versions of {of} notes, {:.1} MB",
        file::sizes(&path).0 as f64 / 1e6
    );
    println!("storing one: {:?}, at most {longest:?}", spent / made);
    let note = store::note_at(&conn, "r", "6.md").unwrap().unwrap();
    for _ in 0..2 {
        let began = std::time::Instant::now();
        let count = store::list(&conn, note).unwrap().len();
        println!(
            "listing {count} versions of a chapter: {:?}",
            began.elapsed()
        );
    }
}
