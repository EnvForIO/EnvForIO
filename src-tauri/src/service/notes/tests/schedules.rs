//! Somebody at a note, and other programs that write the same file, played on
//! a clock of its own: the real loop with its real times, and any order of
//! typing, pausing, taking out, ticking, linking, renaming, closing, opening
//! and quitting. The programs read at any moment and write once or several
//! times, from what they have read or from what they wrote themselves: with a
//! word more, with a line less or moved, or just the same. Some files have
//! Windows line ends, and some times are of clocks that are wrong.
//!
//! A program is only held to have missed our text if it wrote soon after (see
//! `watch.rs`): nobody can tell a later write from one that takes the text
//! out on purpose. One that comes too late reads again first, as editors do.
//!
//! Afterwards every word is looked for: `m1q` was typed, `f1q` is of a program.

use std::cell::RefCell;
use std::collections::BTreeSet;
use std::rc::Rc;
use std::time::SystemTime;

use super::clock::set::{set, Clock};
use super::random::Dice;
use super::unaware::{link, rename, tick};
use super::*;
use crate::entity::note::NoteSaving;

const NOTE: &str = "a.md";
/// After what it had read was written over; `watch.rs` waits a second.
const FIRST_WRITE: Duration = Duration::from_millis(900);
/// The same for what it wrote itself.
const NEXT_WRITE: Duration = Duration::from_millis(2700);

/// What another program writes over sooner may never have been seen by us.
const A_LOOK: Duration = Duration::from_millis(150);

const US: &str = "EnvForIO";

type Words = BTreeSet<String>;

fn words(text: &str) -> Words {
    let split = text.split(|c: char| !c.is_ascii_alphanumeric());
    let is_one = |w: &&str| w.starts_with(['m', 'f']) && w.ends_with('q') && w.len() > 2;
    split.filter(is_one).map(str::to_string).collect()
}

enum Does {
    Read,
    Write,
}

struct Program {
    /// What it has read, and what it made of that since.
    texts: Vec<String>,
    has_read: Words,
    plan: Vec<(Duration, Does)>, // the next one last
    clock: i64,                  // so many seconds ahead of ours
}

/// The file, and all who write it but us.
struct World {
    began: (Instant, SystemTime),
    now: Duration,
    file: PathBuf,
    /// What it held, since when, and whether we wrote that. The same text once
    /// more is nothing new.
    held: Vec<(Duration, String, bool)>,
    programs: Vec<Program>,
    dice: Dice,
    count: usize,
    written: Words, // by the programs
    /// Taken out by a program, or by the person who had read it.
    taken: Words,
    log: Vec<String>,
    clock: i64, // as of a program, for what we write
}

struct Played(RefCell<World>);

impl World {
    fn file_has(&mut self, by: &str) {
        let text = fs::read_to_string(&self.file).unwrap();
        self.log.push(format!("{:?} {by}: {text:?}", self.now));
        let text = text.replace("\r\n", "\n");
        if self.held.last().is_none_or(|(_, held, _)| *held != text) {
            self.held.push((self.now, text, by == US));
        }
        self.stamp(self.clock);
    }

    fn stamp(&self, clock: i64) {
        let file = fs::File::options().write(true).open(&self.file).unwrap();
        let time = self.began.1 + self.now;
        let off = Duration::from_secs(clock.unsigned_abs());
        let time = if clock < 0 { time - off } else { time + off };
        file.set_modified(time).unwrap();
    }

    /// Whether we have to know that a write now is made from this text.
    fn is_known(&self, text: &str, is_own: bool) -> bool {
        let text = text.replace("\r\n", "\n");
        let Some(at) = self.held.iter().rposition(|(_, held, _)| *held == text) else {
            return false;
        };
        let Some((gone, _, by_us)) = self.held.get(at + 1) else {
            return true; // still there
        };
        // One that wrote the text that was there already, too.
        let was_seen = !self.held[at].2 && (*by_us || *gone - self.held[at].0 >= A_LOOK);
        let for_long = if is_own && was_seen {
            NEXT_WRITE
        } else {
            FIRST_WRITE
        };
        (was_seen || !is_own || self.held[at].2) && self.now - *gone <= for_long
    }

    /// Whether it was us who first wrote a text without this word over one with
    /// it. Programs that write over each other are no matter of ours.
    fn was_lost_by_us(&self, word: &str) -> bool {
        let has = |text: &String| words(text).contains(word);
        let mut steps = self.held.windows(2);
        let first = steps.find(|pair| has(&pair[0].1) && !has(&pair[1].1));
        first.is_some_and(|pair| pair[1].2)
    }

    fn word(&mut self, by: char) -> String {
        self.count += 1;
        format!("{by}{}q", self.count)
    }

    fn advance(&mut self, to: Duration) {
        loop {
            let next = |p: &Program| p.plan.last().map(|(at, _)| *at);
            let due = (0..self.programs.len())
                .filter_map(|i| Some((next(&self.programs[i])?, i)))
                .filter(|(at, _)| *at <= to)
                .min();
            let Some((at, i)) = due else { break };
            self.now = self.now.max(at);
            let (_, does) = self.programs[i].plan.pop().unwrap();
            self.act(i, &does);
        }
        self.now = self.now.max(to);
    }

    fn act(&mut self, i: usize, does: &Does) {
        let mut texts = self.programs[i].texts.iter().enumerate();
        let is_late = !texts.any(|(at, text)| self.is_known(text, at > 0));
        if matches!(does, Does::Read) || is_late {
            let text = fs::read_to_string(&self.file).unwrap();
            self.log.push(format!("{:?} program {i} reads", self.now));
            self.programs[i].has_read.extend(words(&text));
            self.programs[i].texts = vec![text];
        }
        if matches!(does, Does::Read) {
            return;
        }
        let text = self.programs[i].texts.last().unwrap();
        let mut end = if text.contains('\r') { "\r\n" } else { "\n" };
        let mut lines: Vec<String> = text.split(end).map(str::to_string).collect();
        let at = self.dice.roll(lines.len());
        let does = self.dice.roll(16);
        match does {
            0 => {} // the same once more
            1 => end = "\n",
            2 | 3 => {
                let line = lines.remove(at);
                match does {
                    2 => self.taken.extend(words(&line)),
                    _ => lines.insert(self.dice.roll(lines.len() + 1), line),
                }
            }
            _ => {
                let word = self.word('f');
                match does {
                    4..=8 => lines.insert(at, word.clone()),
                    9 | 10 if lines.len() > 5 => {
                        self.taken.extend(words(&lines[at]));
                        lines[at] = word.clone();
                    }
                    _ => lines[at].push_str(&format!(" {word}")),
                }
                self.written.insert(word);
            }
        }
        let text = lines.join(end);
        fs::write(&self.file, &text).unwrap();
        self.programs[i].texts.push(text);
        self.file_has(&format!("program {i}"));
        self.stamp(self.programs[i].clock);
    }
}

impl Clock for Played {
    fn now(&self) -> Instant {
        let world = self.0.borrow();
        world.began.0 + world.now
    }

    fn time(&self) -> SystemTime {
        let world = self.0.borrow();
        world.began.1 + world.now
    }

    fn sleep(&self, length: Duration) {
        let mut world = self.0.borrow_mut();
        let to = world.now + length;
        world.advance(to);
    }

    fn wrote(&self, path: &Path) {
        let mut world = self.0.borrow_mut();
        if path.file_name() == world.file.file_name() {
            world.file_has(US);
        } else if let Ok(file) = fs::File::options().write(true).open(path) {
            let _ = file.set_modified(world.began.1 + world.now);
        }
    }
}

/// The window: by the rules of `src/api/notes.ts`, as in `hammer.rs`.
struct Shown {
    path: String,
    session: u32,
    text: String,
}

struct Play {
    bench: Bench,
    clock: Rc<Played>,
    shown: Option<Shown>,
    typed: Words,                     // and not taken out again
    deleted: Vec<(Duration, String)>, // since when
    wake: Duration,                   // when the loop goes on
}

impl Play {
    fn now(&self) -> Duration {
        self.clock.0.borrow().now
    }

    fn roll(&self, sides: usize) -> usize {
        self.clock.0.borrow_mut().dice.roll(sides)
    }

    fn log(&self, what: String) {
        let mut world = self.clock.0.borrow_mut();
        let now = world.now;
        world.log.push(format!("{now:?} {what}"));
    }

    /// As `Notes::work` does it.
    fn work(&mut self) {
        self.bench.notes.save_due(clock::now());
        let next = self.bench.notes.state().next_save();
        let rest = next.unwrap_or(LONGEST_REST);
        self.wake = self.now() + rest.clamp(SHORTEST_REST, LONGEST_REST);
        self.catch_up();
    }

    fn catch_up(&mut self) {
        let Some(shown) = &mut self.shown else { return };
        let status = self.bench.notes.status(shown.session).unwrap();
        shown.path = status.path;
        if status.is_outdated && status.saving == NoteSaving::Saved {
            self.ask();
        }
    }

    fn ask(&mut self) {
        let Some(shown) = &mut self.shown else { return };
        let Ok(open) = self
            .bench
            .notes
            .open_again(&shown.path, Some(shown.session))
        else {
            return;
        };
        shown.path = open.path;
        if open.session != shown.session {
            shown.session = open.session;
            shown.text.clone_from(&open.text);
            self.bench.notes.edit(open.session, open.text).unwrap();
        }
    }

    /// Time goes on to `to`, and the loop with it.
    fn wait(&mut self, to: Duration) {
        while self.wake <= to {
            let at = self.wake.max(self.now());
            self.clock.0.borrow_mut().advance(at);
            self.work();
        }
        self.clock.0.borrow_mut().advance(to);
    }

    fn edit(&mut self, change: impl FnOnce(&mut Vec<String>, &mut World)) {
        let shown = self.shown.as_mut().unwrap();
        let mut lines: Vec<String> = shown.text.split('\n').map(str::to_string).collect();
        change(&mut lines, &mut self.clock.0.borrow_mut());
        shown.text = lines.join("\n");
        self.bench
            .notes
            .edit(shown.session, shown.text.clone())
            .unwrap();
        self.log(format!("types: {:?}", self.shown.as_ref().unwrap().text));
        self.work(); // it is woken
    }

    fn open(&mut self) {
        let open = self.bench.notes.open(NOTE).unwrap();
        self.shown = Some(Shown {
            path: open.path,
            session: open.session,
            text: open.text,
        });
    }

    fn act(&mut self) {
        if self.shown.is_none() {
            self.open();
        }
        match self.roll(17) {
            0..=6 => {
                // A burst, word by word.
                for _ in 0..1 + self.roll(5) * self.roll(6) {
                    let word = self.clock.0.borrow_mut().word('m');
                    self.typed.insert(word.clone());
                    self.edit(|lines, world| {
                        let at = world.dice.roll(lines.len());
                        match world.dice.roll(4) {
                            0 => lines.insert(at, word),
                            _ => lines[at].push_str(&format!(" {word}")),
                        }
                    });
                    let to = self.now() + Duration::from_millis(40 + self.roll(200) as u64);
                    self.wait(to);
                }
            }
            7 | 8 => {
                let shown = self.shown.as_ref().unwrap();
                let there: Vec<String> = words(&shown.text).into_iter().collect();
                if there.is_empty() || shown.path != NOTE {
                    return; // in a copy: the note may still have it
                }
                let word = there[self.roll(there.len())].clone();
                self.typed.remove(&word);
                if word.starts_with('f') {
                    self.clock.0.borrow_mut().taken.insert(word.clone());
                } else {
                    self.deleted.push((self.now(), word.clone()));
                }
                self.edit(|lines, _| {
                    lines.retain(|line| *line != word);
                    for line in lines {
                        *line = line.replace(&format!(" {word}"), "").replace(&word, "");
                    }
                });
            }
            9 => {
                let done = tick(&self.bench);
                self.log(format!("tick {done}"));
            }
            10 => {
                let done = link(&self.bench);
                self.log(format!("link {done}"));
            }
            11 => {
                if self.bench.root().join("Old.md").exists() {
                    // Refused while typed text waits.
                    let done = self.bench.notes.rename("Old.md", "New").is_ok();
                    self.log(format!("rename {done}"));
                } else {
                    rename(&self.bench);
                }
                // Links are written on threads that do not know this clock.
                let mut world = self.clock.0.borrow_mut();
                let text = fs::read_to_string(&world.file).unwrap();
                let was = &world.held.last().unwrap().1;
                if text.replace("\r\n", "\n") != *was {
                    world.file_has(US);
                }
            }
            12 => self.bench.look(),
            13 => {
                self.log("closes and opens".into());
                self.shown = None;
            }
            14 => {
                let word = self.clock.0.borrow_mut().word('m');
                self.typed.insert(word.clone());
                self.log(format!("adds {word}"));
                let added = self.bench.notes.append(NOTE, &format!("{word}\n"));
                added.unwrap();
            }
            _ => {}
        }
        self.work();
    }

    /// What is wrong at the end, if anything.
    fn check(&self) -> Option<String> {
        let files = self.bench.files();
        let texts: Vec<(&String, String)> = files
            .iter()
            .filter(|(path, _)| path.starts_with("a"))
            .map(|(path, bytes)| (path, String::from_utf8_lossy(bytes).into_owned()))
            .collect();
        let all: Words = texts.iter().flat_map(|(_, text)| words(text)).collect();
        let note = words(&self.bench.read(NOTE));
        let world = self.clock.0.borrow();
        let theirs = world.written.iter().filter(|w| world.was_lost_by_us(w));
        let lost = self.typed.iter().chain(theirs);
        let lost: Vec<_> = lost
            .filter(|word| !all.contains(*word) && !world.taken.contains(*word))
            .collect();
        if !lost.is_empty() {
            return Some(format!("lost {lost:?}"));
        }
        // Out of the file, and then in it again by us. It can only stay there
        // when the text without it went to a copy.
        let had_read = |word: &String| world.programs.iter().any(|p| p.has_read.contains(word));
        for (since, word) in &self.deleted {
            let has = |text: &String| words(text).contains(word);
            let mut steps = world.held.windows(2).filter(|pair| pair[1].0 >= *since);
            let is_back = steps.any(|pair| !has(&pair[0].1) && has(&pair[1].1) && pair[1].2);
            if is_back && note.contains(word) && !had_read(word) && texts.len() == 1 {
                return Some(format!("back again [{word}]"));
            }
            if note.contains(word) && !had_read(word) && texts.len() == 1 {
                return Some(format!("never went [{word}]"));
            }
        }
        let notices = self.bench.notes.overview().notices;
        for (path, _) in texts.iter().filter(|(path, _)| *path != NOTE) {
            let is_told = |notice: &NotesNotice| match notice {
                NotesNotice::YourVersion { copy: told, .. }
                | NotesNotice::OtherVersion { path: told } => told == *path,
                NotesNotice::NotRelinked { .. } => false,
            };
            if !notices.iter().any(is_told) {
                return Some(format!("nobody was told of {path}"));
            }
        }
        if let Some(shown) = &self.shown {
            let file = self.bench.read(&shown.path).replace("\r\n", "\n");
            if shown.text != file {
                return Some(format!("{} is not shown: {:?}", shown.path, shown.text));
            }
        }
        None
    }
}

/// None when all is well, else what is wrong and how it came to that. And the
/// number of copies.
fn play(seed: u64) -> (Option<String>, usize) {
    let mut dice = Dice(20_261_231 + seed * 104_729);
    let mut lines = vec!["The Teacher, see [[Old]]".to_string()];
    for i in 0..4 + dice.roll(8) {
        lines.push(match dice.roll(6) {
            0 | 1 => String::new(),
            2 => "- [ ] run again".into(),
            3 => format!("- [ ] do {i} 2026-12-30"),
            _ => format!("line {i}"),
        });
    }
    let start = lines.join(if dice.roll(4) == 0 { "\r\n" } else { "\n" });
    let is_off = dice.roll(2) == 0;
    let clock = |dice: &mut Dice| match is_off {
        true => dice.roll(121) as i64 - 60,
        false => 0,
    };
    let bench = Bench::new(&[("Teacher.md", "x"), ("Old.md", ""), (NOTE, &start)]);
    let began = (Instant::now(), SystemTime::now());
    let mut programs = Vec::new();
    for _ in 0..1 + dice.roll(3) {
        let mut plan = Vec::new();
        let mut at = dice.roll(6000) as u64;
        for _ in 0..1 + dice.roll(2) {
            plan.push((Duration::from_millis(at), Does::Read));
            for _ in 0..1 + dice.roll(3) {
                at += match dice.roll(3) {
                    0 => 5 + dice.roll(150) as u64,
                    1 => 50 + dice.roll(900) as u64,
                    _ => 300 + dice.roll(2500) as u64,
                };
                plan.push((Duration::from_millis(at), Does::Write));
            }
            at += dice.roll(3000) as u64;
        }
        plan.reverse();
        programs.push(Program {
            texts: Vec::new(),
            has_read: Words::new(),
            plan,
            clock: clock(&mut dice),
        });
    }
    let clock = clock(&mut dice);
    let mut world = World {
        began,
        now: Duration::ZERO,
        file: bench.root().join(NOTE),
        held: Vec::new(),
        programs,
        dice,
        count: 0,
        written: Words::new(),
        taken: Words::new(),
        log: Vec::new(),
        clock,
    };
    world.file_has("start");
    let clock = Rc::new(Played(RefCell::new(world)));
    set(Some(clock.clone()));
    let mut play = Play {
        bench,
        clock,
        shown: None,
        typed: Words::new(),
        deleted: Vec::new(),
        wake: Duration::ZERO,
    };
    for _ in 0..2 + play.roll(12) {
        let pause = match play.roll(4) {
            0 => play.roll(200),
            1 => play.roll(900),
            2 => 700 + play.roll(200), // right after a save
            _ => play.roll(3000),
        };
        let to = play.now() + Duration::from_millis(pause as u64);
        play.wait(to);
        play.act();
    }
    let ends = play.roll(4);
    if ends > 1 {
        let to = play.now() + Duration::from_secs(12);
        play.wait(to);
    }
    if ends < 3 {
        // Quit, or killed with all in the drafts; from then on nobody watches.
        for program in &mut play.clock.0.borrow_mut().programs {
            program.plan.clear();
        }
        play.shown = None;
        if ends == 0 {
            // What was overwritten just before is known by then.
            let to = play.now() + Duration::from_millis(500);
            play.wait(to);
        }
        play.bench.notes.save_drafts_now();
        if ends > 0 {
            play.log("quits".into());
            play.bench.notes.save_now();
        } else {
            play.log("is killed".into());
        }
        play.bench.crash();
        play.wake = play.now();
        let to = play.now() + Duration::from_secs(8);
        play.wait(to);
    }
    // The window hears of what changed, and shows it.
    for _ in 0..3 {
        play.bench.look();
        play.ask();
        let to = play.now() + Duration::from_secs(3);
        play.wait(to);
    }
    let wrong = play.check();
    let copies = play.bench.files();
    let copies = copies.keys().filter(|p| p.starts_with("a (")).count();
    set(None);
    let log = play.clock.0.borrow().log.join("\n");
    let there = || {
        let files = play.bench.files().into_iter();
        let files = files.filter(|(p, _)| p.starts_with('a'));
        let files = files.map(|(p, b)| format!("{p}: {:?}", String::from_utf8_lossy(&b)));
        files.collect::<Vec<_>>().join("\n")
    };
    let wrong = wrong.map(|what| format!("seed {seed}: {what}\n{log}\nat the end\n{}", there()));
    (wrong, copies)
}

#[test]
fn no_word_is_lost_whatever_happens_when() {
    let number = |name: &str, usual: u64| {
        let set = std::env::var(name).ok().and_then(|n| n.parse().ok());
        set.unwrap_or(usual)
    };
    let (first, many) = (number("SCHEDULE", 0), number("SCHEDULES", 300));
    let (mut copies, mut wrong) = (0, Vec::new());
    std::thread::scope(|scope| {
        let parts = (0..8).map(|part| {
            let seeds = (first..first + many).filter(move |seed| seed % 8 == part);
            scope.spawn(move || seeds.map(play).collect::<Vec<_>>())
        });
        for part in parts.collect::<Vec<_>>() {
            for (what, some) in part.join().unwrap() {
                copies += some;
                wrong.extend(what);
            }
        }
    });
    wrong.sort_by_key(String::len);
    for what in wrong.iter().take(number("SHOW", 3) as usize) {
        println!("{what}\n");
    }
    let mut kinds: BTreeMap<String, usize> = BTreeMap::new();
    for what in &wrong {
        let what = what.lines().next().unwrap_or_default();
        let kind = what.split([':', '[']).nth(1).unwrap_or_default();
        *kinds.entry(kind.trim().to_string()).or_default() += 1;
    }
    println!("{many} schedules, {copies} copies, {} wrong", wrong.len());
    println!("{kinds:?}");
    assert!(wrong.is_empty());
}
