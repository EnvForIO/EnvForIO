//! Ticking a line of a file that anybody may be changing.

use std::cell::Cell;
use std::collections::BTreeSet;
use std::rc::Rc;

use chrono::NaiveDate;

use super::random::Dice;
use super::swap::BEFORE_SWAP;
use super::*;
use crate::domain::notes::todos::{find, Said};

const LIST: &str = "\
# List
- [ ] order the pump 2026-12-30
- [ ] rerun seed 3 2026-12-30
text
";

fn today() -> NaiveDate {
    "2026-12-30".parse().unwrap()
}

/// What a window is given: every to-do of the note as it was read last.
fn shown(bench: &Bench, path: &str) -> Vec<At> {
    let body = {
        let state = bench.notes.state();
        let folder = state.folder.as_ref().unwrap();
        folder.notes[path].body.clone().unwrap()
    };
    bench.notes.show_lines([(path, &body)].into_iter());
    let todos = find(&body.text).into_iter();
    todos
        .map(|todo| At {
            path: path.into(),
            version: body.version,
            line: todo.line,
            said: todo.said(&body.text),
        })
        .collect()
}

fn ticked(said: &Said) -> Said {
    Said {
        is_done: true,
        words: said.words.clone(),
    }
}

fn tick(bench: &Bench, at: &At) -> LineChange {
    bench.notes.change_todo(at, today(), ticked).unwrap()
}

fn done(change: LineChange) -> LineEdit {
    match change {
        LineChange::Done(edit) => edit,
        LineChange::Reworded(_, body, todo) => panic!("reworded: {:?}", todo.said(&body.text)),
        LineChange::Already => panic!("already"),
        LineChange::Gone => panic!("gone"),
    }
}

#[test]
fn one_letter_changes_and_nothing_else() {
    for text in [
        LIST.to_string(),
        LIST.replace('\n', "\r\n"),
        format!("\u{feff}{}", LIST.replace('\n', "\r\n")),
        "\u{feff}- [ ] a 2026-12-30".into(),
        "x\r\n> 1) [ ]  a 2026-12-30  \nmixed\r\n\r\n   end".into(),
        "- [ ] parent\n\t* [ ] child due 2026-12-30\n+ [x] other".into(),
    ] {
        let bench = Bench::new(&[("a.md", &text)]);
        for at in shown(&bench, "a.md") {
            if at.said.is_done {
                continue;
            }
            let before = fs::read(bench.root().join("a.md")).unwrap();
            let edit = done(tick(&bench, &at));
            let after = fs::read(bench.root().join("a.md")).unwrap();
            assert_eq!(before.len(), after.len());
            let changed: Vec<_> = before.iter().zip(&after).filter(|(a, b)| a != b).collect();
            assert_eq!(changed, [(&b' ', &b'x')], "{text:?}");
            // And back, byte for byte.
            bench.notes.put_back(&edit, today()).unwrap();
            assert_eq!(fs::read(bench.root().join("a.md")).unwrap(), before);
            done(tick(&bench, &at));
        }
        assert_eq!(bench.files().len(), 1);
    }
}

#[test]
fn what_is_typed_and_not_saved_stays() {
    let bench = Bench::new(&[("a.md", LIST)]);
    let at = shown(&bench, "a.md")[1].clone();
    let open = bench.notes.open("a.md").unwrap();
    // Even in the line right below it.
    let typed = LIST.replace("text", "text I typed");
    bench.notes.edit(open.session, typed.clone()).unwrap();
    done(tick(&bench, &at));
    let both = typed.replace("[ ] rerun", "[x] rerun");
    assert_eq!(bench.read("a.md"), both);
    // The window follows, and goes on from there.
    let now = bench.notes.open_again("a.md", Some(open.session)).unwrap();
    assert_eq!(now.text, both);
    // Typed before the window knew: into another place.
    let typed = typed.replace("# List", "# My list");
    bench.notes.edit(open.session, typed).unwrap();
    bench.rest();
    let all = both.replace("# List", "# My list");
    assert_eq!(bench.read("a.md"), all);
    assert_eq!(bench.files().len(), 1);
}

#[test]
fn a_file_that_another_program_changed() {
    let at_of = |text: &str| {
        let bench = Bench::new(&[("a.md", LIST)]);
        let at = shown(&bench, "a.md")[1].clone();
        bench.put("a.md", text.as_bytes());
        (bench, at)
    };
    // Moved: ticked where it is now.
    let moved = format!(
        "new\n\n{}",
        LIST.replace("- [ ] order the pump 2026-12-30\n", "")
    );
    let (bench, at) = at_of(&moved);
    done(tick(&bench, &at));
    assert_eq!(bench.read("a.md"), moved.replace("[ ] rerun", "[x] rerun"));

    // Reworded: asked, and ticked when told to.
    let reworded = LIST.replace("seed 3", "seed 3 with the new split");
    let (bench, at) = at_of(&reworded);
    let LineChange::Reworded(path, body, todo) = tick(&bench, &at) else {
        panic!("not asked");
    };
    assert_eq!(bench.read("a.md"), reworded);
    let said = todo.said(&body.text);
    assert_eq!(said.words, "rerun seed 3 with the new split 2026-12-30");
    let again = At {
        path,
        version: body.version,
        line: todo.line,
        said,
    };
    done(tick(&bench, &again));
    assert_eq!(
        bench.read("a.md"),
        reworded.replace("[ ] rerun", "[x] rerun")
    );

    // Gone, or ticked there: nothing is written.
    let gone = LIST.replace("- [ ] rerun seed 3 2026-12-30\n", "");
    let (bench, at) = at_of(&gone);
    assert!(matches!(tick(&bench, &at), LineChange::Gone));
    assert_eq!(bench.read("a.md"), gone);
    let there = LIST.replace("[ ] rerun", "[x] rerun");
    let (bench, at) = at_of(&there);
    assert!(matches!(tick(&bench, &at), LineChange::Already));
    assert_eq!(bench.read("a.md"), there);
    // The whole note.
    let (bench, at) = at_of(LIST);
    fs::remove_file(bench.root().join("a.md")).unwrap();
    assert!(matches!(tick(&bench, &at), LineChange::Gone));
    assert!(bench.files().is_empty());
}

#[test]
fn a_program_that_writes_in_the_last_moment() {
    let bench = Bench::new(&[("a.md", LIST)]);
    let at = shown(&bench, "a.md")[1].clone();
    let theirs = format!("above\n{LIST}");
    let text = theirs.clone();
    let mut first = true;
    BEFORE_SWAP.set(Some(Box::new(move |path| {
        if std::mem::take(&mut first) {
            fs::write(path, &text).unwrap();
        }
    })));
    let change = tick(&bench, &at);
    BEFORE_SWAP.set(None);
    done(change);
    assert_eq!(bench.read("a.md"), theirs.replace("[ ] rerun", "[x] rerun"));
    assert_eq!(bench.files().len(), 1);
}

#[test]
fn a_program_that_did_not_know_of_the_tick() {
    let bench = Bench::new(&[("a.md", LIST)]);
    for at in shown(&bench, "a.md") {
        done(tick(&bench, &at));
    }
    // It had read the file before.
    let theirs = format!("above\n{LIST}");
    bench.put("a.md", theirs.as_bytes());
    bench.notes.look_at_lines();
    let both = theirs.replace("[ ]", "[x]");
    assert_eq!(bench.read("a.md"), both);

    // Unticked there on purpose: that is meant.
    let bench = Bench::new(&[("a.md", LIST)]);
    done(tick(&bench, &shown(&bench, "a.md")[1]));
    bench.put("a.md", LIST.as_bytes());
    bench.notes.look_at_lines();
    assert_eq!(bench.read("a.md"), LIST);

    bench.look();
    // Reworded without knowing of it: other words are not ticked.
    done(tick(&bench, &shown(&bench, "a.md")[1]));
    let theirs = LIST.replace("seed 3", "seed 4");
    bench.put("a.md", theirs.as_bytes());
    bench.notes.look_at_lines();
    assert_eq!(bench.read("a.md"), theirs);
}

#[test]
fn a_tick_right_after_a_save_keeps_both_when_overwritten() {
    let bench = Bench::new(&[("a.md", LIST)]);
    let open = bench.notes.open("a.md").unwrap();
    let typed = LIST.replace("# List", "# My list");
    bench.notes.edit(open.session, typed).unwrap();
    let at = shown(&bench, "a.md")[1].clone();
    done(tick(&bench, &at)); // saves the text first
    let theirs = format!("{LIST}\nbelow\n");
    bench.put("a.md", theirs.as_bytes());
    bench.rest();
    bench.notes.look_at_lines();
    let all = theirs.replace("# List", "# My list");
    assert_eq!(bench.read("a.md"), all.replace("[ ] rerun", "[x] rerun"));
    assert_eq!(bench.files().len(), 1);
}

#[test]
fn a_line_another_program_goes_on_with_is_no_conflict() {
    let bench = Bench::new(&[("a.md", LIST)]);
    let open = bench.notes.open("a.md").unwrap();
    let typed = LIST.replace("# List", "# My list");
    bench.notes.edit(open.session, typed.clone()).unwrap();
    for (i, at) in shown(&bench, "a.md").iter().enumerate() {
        done(tick(&bench, at));
        let theirs = format!("{} {i}\n", bench.read("a.md").trim_end());
        bench.put("a.md", theirs.as_bytes());
    }
    bench.rest();
    bench.notes.look_at_lines();
    let all = typed.replace("[ ]", "[x]").replace("text", "text 0 1");
    assert_eq!(bench.read("a.md"), all);
    assert_eq!(bench.files().len(), 1);
}

#[test]
fn the_first_of_two_ticks_is_not_lost() {
    let bench = Bench::new(&[("a.md", LIST)]);
    let all = shown(&bench, "a.md");
    done(tick(&bench, &all[0]));
    // Written by a program that did not know of the first.
    let theirs = LIST.replace("text", "text more");
    bench.put("a.md", theirs.as_bytes());
    done(tick(&bench, &all[1]));
    bench.notes.look_at_lines();
    assert_eq!(bench.read("a.md"), theirs.replace("[ ]", "[x]"));
}

#[test]
fn undo_finds_the_line_and_the_note_again() {
    let bench = Bench::new(&[("a.md", LIST)]);
    let edit = done(tick(&bench, &shown(&bench, "a.md")[1]));
    assert_eq!(bench.notes.ticked(today()).len(), 1);
    let now = format!("new\n{}more\n", bench.read("a.md"));
    bench.put("a.md", now.as_bytes());
    bench.look();
    bench.notes.rename("a.md", "b").unwrap();
    let back = bench.notes.put_back(&edit, today()).unwrap();
    assert_eq!(bench.read("b.md"), format!("new\n{LIST}more\n"));
    assert!(bench.notes.ticked(today()).is_empty());
    let again = bench.notes.put_back(&back, today()).unwrap();
    assert_eq!(bench.read("b.md"), now);
    // Reworded since: it says so and changes nothing.
    let reworded = now.replace("seed 3", "seed 4");
    bench.put("b.md", reworded.as_bytes());
    let e = bench.notes.put_back(&again, today()).unwrap_err();
    assert_eq!(
        e.message(),
        "The line was changed in \"b\" since. Change it there."
    );
    assert_eq!(bench.read("b.md"), reworded);
}

#[test]
fn the_place_to_open_the_note_at() {
    let same = "- [ ] a 2026-12-30\n";
    let text = format!("one\n{same}two\n{same}");
    let bench = Bench::new(&[("a.md", &text)]);
    let all = shown(&bench, "a.md");
    let ends = [1, 3].map(|line| {
        text.split('\n')
            .take(line + 1)
            .collect::<Vec<_>>()
            .join("\n")
            .len()
    });
    for (at, end) in all.iter().zip(ends) {
        let (_, mark) = bench.notes.mark_of_todo(at).unwrap();
        let mark = mark.unwrap();
        assert_eq!(text.rfind(&mark).unwrap() + mark.len(), end, "{mark:?}");
    }
    bench.put("a.md", b"other");
    bench.look();
    assert_eq!(bench.notes.mark_of_todo(&all[0]).unwrap().1, None);
}

// ---------------------------------------------------------------------------
// Another program changes the file at random moments, also right before a
// write and right after it, and a window ticks what it was shown before.

struct Play {
    dice: Dice,
    count: usize,
    words: BTreeSet<String>, // that must be there
}

impl Play {
    fn word(&mut self) -> String {
        self.count += 1;
        format!("w{}", self.count)
    }

    /// One change such as somebody makes in another editor.
    fn edited(&mut self, text: &str) -> String {
        let mut lines: Vec<String> = text.split('\n').map(str::to_string).collect();
        let mut at = self.dice.roll(lines.len());
        let is_box = |line: &String| line.contains("[ ]");
        if let (true, Some(open)) = (self.dice.roll(2) == 0, lines.iter().position(is_box)) {
            at = open; // often the same few, so that they are the ones ticked
        }
        match self.dice.roll(6) {
            0 => {
                let word = self.word();
                self.words.insert(word.clone());
                lines.insert(at, format!("- [ ] {word} 2026-12-30"));
            }
            1 => {
                let word = self.word();
                self.words.insert(word.clone());
                lines.insert(at, word);
            }
            2 => {
                let line = lines.remove(at);
                lines.insert(self.dice.roll(lines.len() + 1), line);
            }
            3 if lines[at].contains("] ") => {
                // Reworded: it has a word more.
                let word = self.word();
                self.words.insert(word.clone());
                lines[at] = lines[at].replacen("] ", &format!("] {word} "), 1);
            }
            4 if lines.len() > 6 => {
                for word in lines.remove(at).split_whitespace() {
                    self.words.remove(word);
                }
            }
            _ => lines.insert(at, String::new()),
        }
        lines.join("\n")
    }
}

fn is_ticked(text: &str, words: &str) -> bool {
    find(text)
        .iter()
        .any(|todo| todo.is_done && text[todo.words.clone()] == *words)
}

#[test]
fn ticking_while_another_program_changes_the_file() {
    let (mut done_count, mut asked, mut gone, mut others) = (0, 0, 0, 0);
    for seed in 0..12 {
        let mut play = Play {
            dice: Dice(20_261_230 + seed),
            count: 0,
            words: BTreeSet::new(),
        };
        let mut text = String::from("# List\n\nsome\n");
        for _ in 0..12 {
            text = play.edited(&text);
        }
        let bench = Bench::new(&[("a.md", &text)]);
        let mut meant: BTreeSet<String> = BTreeSet::new(); // the words that were ticked
        for step in 0..60 {
            bench.look();
            let all = shown(&bench, "a.md");
            for _ in 0..play.dice.roll(4) {
                let text = play.edited(&bench.read("a.md"));
                bench.put("a.md", text.as_bytes());
            }
            let open: Vec<_> = all.into_iter().filter(|at| !at.said.is_done).collect();
            if open.is_empty() {
                continue;
            }
            let at = &open[play.dice.roll(open.len().min(3))];
            let before = bench.read("a.md");
            // Sometimes one more change in the very last moment.
            let late = (play.dice.roll(3) == 0).then(|| play.edited(&before));
            let text = late.clone().unwrap_or_default();
            let is_written = Rc::new(Cell::new(false));
            let written = is_written.clone();
            BEFORE_SWAP.set(late.is_some().then(|| -> Box<dyn FnMut(&Path)> {
                Box::new(move |path| {
                    if !written.replace(true) {
                        fs::write(path, &text).unwrap();
                    }
                })
            }));
            let change = tick(&bench, at);
            BEFORE_SWAP.set(None);
            let after = bench.read("a.md");
            // Nothing was written: then it comes a little later.
            if let Some(late) = late.as_ref().filter(|_| !is_written.get()) {
                bench.put("a.md", late.as_bytes());
            }
            match change {
                LineChange::Done(edit) => {
                    done_count += 1;
                    assert_eq!(edit.was.words, at.said.words, "{seed}/{step}");
                    assert!(is_ticked(&after, &at.said.words), "{seed}/{step}");
                    meant.insert(at.said.words.clone());
                    // Of theirs only that sign is another one.
                    let theirs = late.unwrap_or(before);
                    let changed = theirs.bytes().zip(after.bytes()).filter(|(a, b)| a != b);
                    assert_eq!(
                        (theirs.len(), changed.count()),
                        (after.len(), 1),
                        "{seed}/{step}\n{theirs:?}\n{after:?}"
                    );
                    if play.dice.roll(4) == 0 {
                        bench.notes.put_back(&edit, today()).unwrap();
                        meant.remove(&at.said.words);
                        assert!(!is_ticked(&bench.read("a.md"), &at.said.words));
                    }
                }
                LineChange::Reworded(_, body, todo) => {
                    asked += 1;
                    let now = &body.text[todo.words.clone()];
                    assert_ne!(now, at.said.words);
                    let last = |text: &str| text.split(' ').rev().nth(1).unwrap().to_string();
                    // Seldom one that came in the place of one that went: with
                    // these short words nobody could tell. It only asks.
                    others += usize::from(last(now) != last(&at.said.words));
                }
                LineChange::Gone | LineChange::Already => {
                    gone += 1;
                    let is_there = |todo: &crate::domain::notes::todos::Todo| {
                        after[todo.words.clone()] == at.said.words && !todo.is_done
                    };
                    assert!(
                        !find(&after).iter().any(is_there),
                        "{seed}/{step}: it is there"
                    );
                }
            }
            if play.dice.roll(5) == 0 {
                bench.notes.look_at_lines();
            }
            // Nothing is ticked that was not meant. Ticked ones can be
            // reworded there: their last word stays.
            let last = |words: &str| words.split(' ').rev().nth(1).map(str::to_string);
            let meant: BTreeSet<_> = meant.iter().filter_map(|words| last(words)).collect();
            let text = bench.read("a.md");
            for todo in find(&text).iter().filter(|todo| todo.is_done) {
                let words = &text[todo.words.clone()];
                assert!(
                    meant.contains(&last(words).unwrap()),
                    "{seed}/{step}: {words}"
                );
            }
            for word in &play.words {
                assert!(text.contains(word), "{seed}/{step}: lost {word}");
            }
        }
        assert_eq!(bench.files().len(), 1);
    }
    println!("{done_count} ticked, {asked} asked ({others} of another), {gone} gone");
    assert!(others * 3 < asked, "{others} of {asked}");
    assert!(done_count > 100 && asked > 10 && gone > 10);
}
