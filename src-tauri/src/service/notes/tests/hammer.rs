//! A window and another program at two notes, both writing at random moments,
//! also into the same line. The window is played by the rules of
//! `src/api/notes.ts`: its answers come late, get lost, and are passed over
//! when something was typed meanwhile. Time is made up.
//!
//! Whatever happens: no word is missing, every copy was announced, and once
//! all is quiet the window shows what is in the file.

use std::collections::BTreeSet;
use std::time::SystemTime;

use super::random::Dice;
use super::*;
use crate::domain::notes::merge::merge;
use crate::entity::note::{NoteSaving, NotesNotice, OpenNote};

const START: &str = "one\n\ntwo\n\nthree\n\nfour\n\nfive\n";

/// One note in the window.
struct Shown {
    path: String,
    session: u32,
    text: String,
    given: String, // by the last answer, or reported since: what a change is told from
    typed: usize,  // how often
    /// An answer on its way, and how often was typed when it was asked for.
    coming: Option<(OpenNote, usize)>,
    asks_again: bool,
}

struct Play {
    bench: Bench,
    shown: Vec<Shown>,
    now: Duration, // since the start
    last_typed: Duration,
    writes: u64,
    words: BTreeSet<String>,
    copies: usize,
}

impl Play {
    fn new() -> Self {
        let bench = Bench::new(&[("a.md", START), ("b.md", START)]);
        let shown = ["a.md", "b.md"].map(|path| Self::fresh(&bench, path));
        Self {
            shown: shown.into(),
            bench,
            now: Duration::ZERO,
            last_typed: Duration::ZERO,
            writes: 0,
            words: BTreeSet::new(),
            copies: 0,
        }
    }

    fn fresh(bench: &Bench, path: &str) -> Shown {
        let open = bench.notes.open(path).unwrap();
        Shown {
            path: open.path,
            session: open.session,
            given: open.text.clone(),
            text: open.text,
            typed: 0,
            coming: None,
            asks_again: false,
        }
    }

    /// A word at the end of a line.
    fn with_word(&mut self, text: &str, line: usize, by: &str) -> String {
        let word = format!("{by}{}.", self.words.len());
        let mut lines: Vec<String> = text.split('\n').map(str::to_string).collect();
        lines[line].push_str(&format!(" {word}"));
        self.words.insert(word);
        lines.join("\n")
    }

    fn type_in(&mut self, i: usize, line: usize) {
        let text = self.with_word(&self.shown[i].text.clone(), line, "mine");
        let shown = &mut self.shown[i];
        shown.text = text.clone();
        shown.given = text.clone();
        shown.typed += 1;
        self.bench.notes.edit(shown.session, text).unwrap();
        self.last_typed = self.now;
    }

    fn write_there(&mut self, path: &str, line: usize) {
        let text = self.with_word(&self.bench.read(path), line, "theirs");
        self.bench.put(path, text.as_bytes());
        // Written long ago for whoever waits for a file to settle, and never
        // twice at the same time.
        self.writes += 1;
        let at = SystemTime::now() - Duration::from_secs(5000) + Duration::from_millis(self.writes);
        let file = fs::File::options()
            .write(true)
            .open(self.bench.root().join(path));
        file.unwrap().set_modified(at).unwrap();
    }

    /// Time goes on, and what is due is saved.
    fn wait(&mut self, ms: usize) {
        self.now += Duration::from_millis(ms as u64);
        let quiet = self.now.checked_sub(self.last_typed).unwrap_or_default();
        self.bench.notes.save_due(Instant::now() + quiet);
    }

    /// The status, and what follows from it; `is_lost`: the answer never
    /// arrives, as another question went out meanwhile.
    fn ask_status(&mut self, i: usize, is_lost: bool) {
        let status = self.bench.notes.status(self.shown[i].session).unwrap();
        if is_lost {
            return;
        }
        let shown = &mut self.shown[i];
        shown.path = status.path;
        shown.asks_again |= status.is_outdated && status.saving == NoteSaving::Saved;
    }

    fn ask(&mut self, i: usize, is_lost: bool) {
        let shown = &mut self.shown[i];
        shown.asks_again = false;
        let opened = self
            .bench
            .notes
            .open_again(&shown.path, Some(shown.session))
            .unwrap();
        shown.coming = (!is_lost).then_some((opened, shown.typed));
    }

    fn arrive(&mut self, i: usize) {
        let shown = &mut self.shown[i];
        let Some((open, typed)) = shown.coming.take() else {
            return;
        };
        if typed != shown.typed {
            shown.asks_again = true;
            return;
        }
        shown.path = open.path;
        if open.session == shown.session {
            return;
        }
        // Told as a change: what the editor has more than `given` stays.
        let text = merge(&shown.given, &shown.text, &open.text).unwrap();
        shown.session = open.session;
        shown.given = text.clone();
        shown.text = text.clone();
        self.bench.notes.edit(open.session, text).unwrap();
    }

    /// Nobody types or writes any more.
    fn rest(&mut self) {
        for i in 0..self.shown.len() {
            self.arrive(i);
        }
        self.bench.notes.look();
        for i in 0..self.shown.len() {
            self.ask(i, false); // all is read again after a look with news
            self.arrive(i);
        }
        for _ in 0..6 {
            self.wait(6000);
            for i in 0..self.shown.len() {
                self.ask_status(i, false);
                if self.shown[i].asks_again {
                    self.ask(i, false);
                    self.arrive(i);
                }
            }
        }
    }

    fn check(&mut self, step: usize) {
        let files = self.bench.files();
        let all: String = files
            .values()
            .map(|bytes| String::from_utf8_lossy(bytes).into_owned() + "\n")
            .collect();
        let there: BTreeSet<&str> = all.split_whitespace().collect();
        for word in &self.words {
            assert!(there.contains(word.as_str()), "{step}: lost {word}\n{all}");
        }
        for shown in &self.shown {
            let file = self.bench.read(&shown.path);
            assert_eq!(shown.text, file, "{step}: {} is not shown", shown.path);
        }
        let notices = self.bench.notes.overview().notices;
        let told = |copy: &String| {
            notices.iter().any(|notice| match notice {
                NotesNotice::YourVersion { copy: path, .. }
                | NotesNotice::OtherVersion { path } => path == copy,
                NotesNotice::NotRelinked { .. } => false,
            })
        };
        for path in files
            .keys()
            .filter(|p| !["a.md", "b.md"].contains(&p.as_str()))
        {
            assert!(told(path), "{step}: nobody was told of {path}: {notices:?}");
        }
        self.copies = files.len() - 2;
    }

    /// Back to the notes themselves, as a user would.
    fn begin_anew(&mut self) {
        self.shown = ["a.md", "b.md"]
            .map(|path| Self::fresh(&self.bench, path))
            .into();
    }
}

#[test]
fn a_window_and_another_program_at_random_moments() {
    let mut dice = Dice(20_261_230);
    let mut copies = 0;
    for _ in 0..12 {
        let mut play = Play::new();
        for step in 0..400 {
            let i = dice.roll(2);
            // Mostly at places of their own; seldom in the same line.
            let is_close = dice.roll(12) == 0;
            match dice.roll(9) {
                0..=2 => play.type_in(i, if is_close { 4 } else { 2 * dice.roll(2) }),
                3 | 4 => {
                    let path = play.shown[i].path.clone();
                    play.write_there(&path, if is_close { 4 } else { 6 + 2 * dice.roll(2) });
                }
                5 => play.ask_status(i, dice.roll(3) == 0),
                6 => play.arrive(i),
                7 => play.bench.notes.look(),
                _ if play.shown[i].asks_again || dice.roll(3) == 0 => {
                    play.ask(i, dice.roll(4) == 0);
                }
                _ => {}
            }
            play.wait(dice.roll(1500));
            if step % 40 == 39 {
                play.rest();
                play.check(step);
                play.begin_anew();
            }
        }
        copies += play.copies;
    }
    assert!(copies > 10, "only {copies} conflicts: not much of a test");
}
