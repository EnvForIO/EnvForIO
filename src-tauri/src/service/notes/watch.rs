//! The notes we have just written, watched for a moment.
//!
//! VS Code looks at a file, empties it and writes it, one after the other; an
//! agent reads a file and writes it a second later. If a save of ours falls in
//! between, it is overwritten without a trace. So for a moment after each
//! write of ours, typed text, a tick, a link or a rename, the file is looked at
//! again and again. All of that is one `Watch` per note:
//! - `there` is what the file holds, as far as we know
//! - `goal` is what it should hold: `there`, and with it what others missed
//! - `before` is what it held until just now, one text after the other
//!
//! Notable rules:
//! - every text we find is judged once, when we first see it (`Watch::saw`). It
//!   was made from the one before that it is nearest to. If that is not the
//!   last one, what came after it was missed, and is put into the file again;
//!   and only that, so a word typed in one step and taken out in the next does
//!   not come back
//! - a program that has all we wrote since then missed nothing
//! - a program goes on from its own text, not from what we make of it. So that
//!   is one of `before` too, and for longer than what we wrote
//! - when it could be from either of two, and it matters, or both changed the
//!   same place, what the file should have held goes to a note of its own
//! - just the text from before one of our changes, written again: a tick or a
//!   link was taken back on purpose. But words that somebody typed or added go
//!   to a note of their own, as nobody can tell
//! - the time of a file is another clock's on a network drive. It counts only
//!   between our last look and this one; else the text is as old as can be
//! - what cannot be put right now (the disk is full) is tried ever more
//!   seldom, but never given up
//! - what is there for less than a look (`LOOK_EVERY`), written by one program
//!   and written over by another, is never seen: nothing can be made of it
//! - a watch ends in one place only, `State::look_at_watched`, and only when
//!   nobody can have missed anything any more

use std::collections::HashMap;
use std::fs;
use std::io::ErrorKind;
use std::time::{Duration, Instant};

use super::clock;
use super::desk::Desk;
use super::editing::{overwrite, write_copy, Session};
use super::files::{self, inside};
use super::State;
use crate::domain::notes::merge::{is_too_far, merge};
use crate::domain::notes::nearness::{distance, distance_of_lines, Lines};
use crate::domain::notes::text::{decode, version};
use crate::errors::{AppError, AppResult};

/// A text can be written over by somebody who has read it for so long after it
/// went. Later, what is missing was taken out on purpose.
const RACE: Duration = Duration::from_secs(1);
/// The same for a text of another program: that goes on from what it wrote.
const RACE_AGAIN: Duration = Duration::from_secs(3);
const LOOK_EVERY: Duration = Duration::from_millis(150);
/// Instead, after so many looks that failed.
const LOOK_AFTER_FAILS: [Duration; 4] = [
    LOOK_EVERY,
    Duration::from_secs(1),
    Duration::from_secs(5),
    Duration::from_secs(30),
];
/// Of the texts before. Typing makes two in a second, but ticking can be quick.
const MOST_TEXTS: usize = 12;
const MOST_BYTES: usize = 16_000_000;
const TRIES: usize = 8; // while another program writes again and again

pub(super) type Watched = HashMap<String, Watch>;

pub(super) struct Watch {
    before: Vec<Text>, // oldest first
    there: String,
    by: By,           // who wrote `there`
    has_missed: bool, // the one who wrote it
    goal: String,
    ours: Ours, // in `goal`
    /// What the file should have held when it could not be put into it.
    kept_apart: Vec<(String, Ours)>,
    seen: Instant, // `there` in the file
    look_at: Instant,
    fails: usize, // looks in a row
}

/// What we have written.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Ours {
    /// A tick or a link: it can be made again.
    Mark,
    /// Words that EnvForIO puts at the end of a note.
    Added,
    /// By somebody, in this session.
    Typed(u32),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum By {
    Others,
    Us { has_words: bool },
}

impl From<Ours> for By {
    fn from(ours: Ours) -> Self {
        By::Us {
            has_words: ours != Ours::Mark,
        }
    }
}

struct Text {
    text: String,
    until: Instant,
    by: By,
    has_missed: bool,
}

impl Text {
    fn can_be_read(&self, at: Instant) -> bool {
        let is_theirs = self.by == By::Others;
        at < self.until + if is_theirs { RACE_AGAIN } else { RACE }
    }
}

/// What a text we find says of what we wrote.
#[derive(Debug, PartialEq, Eq)]
enum Found {
    /// All of ours is in it, or was taken out on purpose.
    Knew,
    /// This is how it would be if it had known all.
    Missed(String),
    /// Both changed the same place, or nobody can tell from what it was made.
    Apart,
}

impl Watch {
    fn new(there: String) -> Self {
        Self {
            before: Vec::new(),
            goal: there.clone(),
            there,
            by: By::Others,
            has_missed: false,
            ours: Ours::Mark,
            kept_apart: Vec::new(),
            seen: clock::now(),
            look_at: clock::now(),
            fails: 0,
        }
    }

    pub fn holds(&self, text: &str) -> bool {
        self.there == text
    }

    /// The file holds another text than before. Returns whether whoever wrote
    /// it knew of ours.
    fn saw(&mut self, now: &str, written: Instant) -> bool {
        let found = self.judge(now, written);
        let knew = found == Found::Knew;
        self.goal = match found {
            Found::Knew => now.to_string(),
            Found::Missed(goal) => goal,
            Found::Apart => {
                self.goes_apart();
                now.to_string()
            }
        };
        self.is_there(now, written, By::Others);
        self.has_missed = !knew;
        knew
    }

    fn goes_apart(&mut self) {
        let ours = std::mem::replace(&mut self.ours, Ours::Mark);
        self.kept_apart.push((std::mem::take(&mut self.goal), ours));
    }

    /// We wrote `now` over `before`.
    fn wrote(&mut self, before: &str, now: &str, ours: Ours) {
        let time = clock::now();
        if !self.holds(before) {
            self.saw(before, time); // it came in the moment before
        }
        match merge(before, &self.goal, now) {
            Some(goal) => self.goal = goal,
            None => {
                self.goes_apart();
                self.goal = now.to_string();
            }
        }
        self.ours = match (self.ours, ours) {
            (old, Ours::Mark) | (old @ Ours::Typed(_), Ours::Added) => old,
            (_, new) => new,
        };
        self.is_there(now, time, ours.into());
    }

    fn is_there(&mut self, now: &str, since: Instant, by: By) {
        self.before.push(Text {
            text: std::mem::replace(&mut self.there, now.to_string()),
            until: since,
            by: std::mem::replace(&mut self.by, by),
            has_missed: std::mem::take(&mut self.has_missed),
        });
        self.seen = since;
        let time = clock::now();
        // Those between stay: they say what was ours.
        let first = self.before.iter().position(|text| text.can_be_read(time));
        self.before.drain(..first.unwrap_or(self.before.len()));
        let size = |texts: &[Text]| texts.iter().map(|text| text.text.len()).sum::<usize>();
        while self.before.len() > MOST_TEXTS
            || (self.before.len() > 1 && size(&self.before) > MOST_BYTES)
        {
            // From the middle: the oldest one has the most to lose, and one
            // between two is near to both.
            self.before.remove(self.before.len() / 2);
        }
    }

    /// Whether we have looked since anybody can have missed something.
    fn is_over(&self) -> bool {
        self.goal == self.there
            && self.kept_apart.is_empty()
            && !self.before.iter().any(|text| text.can_be_read(self.seen))
    }

    /// Whether `now` has all that we wrote ourselves after `text` was there,
    /// as far as it is still wanted.
    fn has_ours_since(&self, text: &str, now: &str) -> bool {
        let there = (self.there.as_str(), self.by);
        let texts = self.before.iter().map(|t| (t.text.as_str(), t.by));
        let texts: Vec<_> = texts.chain([there]).collect();
        let from = texts.iter().rposition(|(t, _)| *t == text).unwrap_or(0);
        let (goal, now) = (Lines::of(&self.goal), Lines::of(now));
        let steps = texts[from..]
            .windows(2)
            .filter(|pair| pair[1].1 != By::Others);
        let steps: Vec<_> = steps
            .map(|pair| (Lines::of(pair[0].0), Lines::of(pair[1].0)))
            .collect();
        // By ourselves: what another program made of a line is no reason.
        let went = |line: &str, later: &[(Lines, Lines)]| {
            goal.count(line) == 0 && later.iter().any(|(b, a)| a.count(line) < b.count(line))
        };
        steps.iter().enumerate().all(|(i, (before, after))| {
            let mut changed = after.not_as_often_in(before).peekable();
            // Only moved: that cannot be told.
            changed.peek().is_some()
                && changed.all(|line| match (after.count(line), before.count(line)) {
                    // There twice, and the other one may be meant.
                    (new, old) if new > old && goal.count(line) > 1 => false,
                    (new, old) if new > old => now.count(line) > 0 || went(line, &steps[i + 1..]),
                    _ => now.count(line) <= goal.count(line),
                })
        })
    }

    fn judge(&self, now: &str, written: Instant) -> Found {
        // Just as before a change of ours: somebody took it back. That is meant,
        // but it could also be written again by one that did not know of it.
        // One that had missed something may have written the same once more.
        let is_back = |t: &Text| {
            let is_again = t.has_missed && written < t.until + RACE;
            t.text == now && t.can_be_read(written) && !is_again
        };
        if let Some(at) = self.before.iter().rposition(is_back) {
            let since = self.before[at + 1..].iter().map(|t| t.by);
            let mut since = since.chain([self.by]);
            return match since.any(|by| by == By::Us { has_words: true }) {
                true => Found::Apart,
                false => Found::Knew,
            };
        }
        let before = self.before.iter();
        let before: Vec<_> = before.filter(|text| text.can_be_read(written)).collect();
        if is_too_far(&self.there, now) {
            return match before.is_empty() && self.goal == self.there {
                true => Found::Knew,
                false => Found::Apart,
            };
        }
        let made = |from: &str| merge(from, &self.goal, now);
        let mut near = (distance(&self.there, now), self.there.as_str());
        let mut others = Vec::new();
        for text in before.iter().rev().map(|text| text.text.as_str()) {
            let one = (distance(text, now), text);
            others.push(match one.0 < near.0 {
                true => std::mem::replace(&mut near, one),
                false => one,
            });
        }
        let result = match near.1 != self.there && self.has_ours_since(near.1, now) {
            true => Some(now.to_string()),
            false => made(near.1),
        };
        // With a change of its own elsewhere, it is as much further from
        // another text as that one is from its own. Else it is between them.
        let is_between = |text: &str, distance: fn(&str, &str) -> usize| {
            let further = distance(text, now).saturating_sub(distance(near.1, now));
            2 * further <= distance(text, near.1)
        };
        // Or the two ways to measure do not agree; or it is by a program that
        // goes on without what it missed before, and moves lines.
        let has_missed = |text: &str| before.iter().any(|t| t.has_missed && t.text == text);
        let of_near = distance_of_lines(near.1, now);
        let is_doubt = others.iter().any(|(_, text)| {
            let is_close = is_between(text, distance) && is_between(text, distance_of_lines);
            *text != near.1
                && (is_close || distance_of_lines(text, now) < of_near || has_missed(text))
                && made(text) != result
                // Nothing is at stake when all we did since that one is in it.
                // Else one of ours may have been taken out of the last one.
                && !(*text != self.there
                    && (result.as_ref()).is_some_and(|goal| self.has_ours_since(text, goal)))
        });
        match result {
            _ if is_doubt => Found::Apart,
            Some(goal) if goal == now => Found::Knew,
            Some(goal) => Found::Missed(goal),
            None => Found::Apart,
        }
    }
}

// ---------------------------------------------------------------------------

impl State {
    /// We wrote `now` over `before`. Every write of ours to a note that is
    /// there comes here.
    pub(super) fn wrote(&mut self, path: &str, before: &str, now: &str, ours: Ours) {
        let fresh = || Watch::new(before.to_string());
        let watch = self.watched.entry(path.to_string()).or_insert_with(fresh);
        watch.wrote(before, now, ours);
        watch.look_at = clock::now() + LOOK_EVERY;
    }

    /// Looks at the file of a watched note, and puts right what is to be put
    /// right. Returns whether there was something new.
    pub(super) fn follow(&mut self, path: &str, desk: &Desk) -> bool {
        let mut is_news = false;
        for _ in 0..TRIES {
            let is_done = self.put_right(path, desk, &mut is_news);
            let Some(watch) = self.watched.get_mut(path) else {
                break;
            };
            match is_done {
                Ok(false) => {}
                Ok(true) => {
                    watch.fails = 0;
                    break;
                }
                Err(e) => {
                    if watch.fails == 0 {
                        log::warn!("a note just written cannot be looked after, trying again: {e}");
                    }
                    watch.fails += 1;
                    break;
                }
            }
        }
        is_news
    }

    /// One step of it. Returns whether that was the last one.
    fn put_right(&mut self, path: &str, desk: &Desk, is_news: &mut bool) -> AppResult<bool> {
        self.keep_apart(path, desk)?;
        let (Some(folder), Some(watch)) = (&mut self.folder, self.watched.get_mut(path)) else {
            return Ok(true);
        };
        let full = inside(&folder.root, path)?;
        folder.mend(path)?; // not our own half of a text
        let started = clock::now();
        let mut read = fs::read(&full);
        let found = clock::now();
        // Gone, maybe for a moment only: the next look finds out.
        let is_gone = |e: &std::io::Error| e.kind() == ErrorKind::NotFound;
        if read.as_ref().is_err_and(is_gone) && watch.goal == watch.there {
            watch.seen = started;
            return Ok(true);
        }
        let is_known = |bytes: &Vec<u8>| decode(bytes).is_some_and(|text| watch.holds(&text));
        if !read.as_ref().is_ok_and(is_known) {
            read = files::read_settled(&full);
        }
        let bytes = read.map_err(|e| files::failed(files::Doing::Open, path, &e))?;
        let text = decode(&bytes).ok_or_else(|| AppError::refused("error.notes.notUtf8"))?;
        if !watch.holds(&text) {
            let written = fs::metadata(&full).and_then(|meta| meta.modified());
            let age = written.ok().and_then(clock::age);
            let written = age.and_then(|age| clock::now().checked_sub(age));
            let written = written.filter(|at| (watch.seen..=found).contains(at));
            // By another clock, or once more while we waited: as early as can be.
            let written = written.unwrap_or(watch.seen);
            *is_news = true;
            if watch.saw(&text, written) {
                self.todos.known(path);
            }
        }
        watch.seen = started.max(watch.seen);
        if !watch.kept_apart.is_empty() {
            return Ok(false);
        }
        if watch.goal == text {
            return Ok(true);
        }
        let goal = watch.goal.clone();
        if overwrite(folder, path, &bytes, &text, &goal)? {
            log::info!("a save was overwritten, and made again");
            watch.is_there(&goal, clock::now(), watch.ours.into());
            for session in self.sessions.iter_mut().filter(|s| s.path == path) {
                session.is_outdated = true;
            }
        }
        Ok(false)
    }

    /// What could not stay in the file goes to a note of its own, with the
    /// window that shows it. Ticks and links alone are no reason for that: the
    /// ticks are made again.
    fn keep_apart(&mut self, path: &str, desk: &Desk) -> AppResult<()> {
        let (Some(folder), Some(watch)) = (&mut self.folder, self.watched.get_mut(path)) else {
            return Ok(());
        };
        if watch.kept_apart.is_empty() {
            return Ok(());
        }
        while let Some((text, ours)) = watch.kept_apart.first() {
            if *ours != Ours::Mark {
                let copy = write_copy(folder, path, text)?;
                let is_it = |s: &&mut Session| Ours::Typed(s.id) == *ours && s.path == path;
                if let Some(session) = self.sessions.iter_mut().find(is_it) {
                    session.goes_to(&copy, version(text.as_bytes()), text, desk);
                }
            }
            watch.kept_apart.remove(0);
        }
        self.repeat_lines(path);
        Ok(())
    }

    /// Looks at those whose time has come. The only place where a watch ends.
    pub(super) fn look_at_watched(&mut self, now: Instant, desk: &Desk) -> bool {
        let due = self
            .watched
            .iter()
            .filter(|(_, watch)| watch.look_at <= now);
        let due: Vec<String> = due.map(|(path, _)| path.clone()).collect();
        let mut is_news = false;
        for path in due {
            let started = clock::now();
            is_news |= self.follow(&path, desk);
            let took = clock::now().duration_since(started);
            let Some(watch) = self.watched.get_mut(&path) else {
                continue;
            };
            if watch.is_over() {
                self.watched.remove(&path);
                self.todos.known(&path);
            } else {
                let rest = LOOK_AFTER_FAILS[watch.fails.saturating_sub(1).min(3)];
                watch.look_at = clock::now() + rest.max(took); // a slow drive
            }
        }
        is_news
    }

    pub(super) fn next_look(&self) -> Option<Instant> {
        self.watched.values().map(|watch| watch.look_at).min()
    }

    /// A session that begins with the text of the file.
    pub(super) fn is_by(&mut self, path: &str, text: &str, session: u32) {
        if let Some(watch) = self.watched.get_mut(path) {
            if matches!(watch.ours, Ours::Typed(_)) && watch.goal == text {
                watch.ours = Ours::Typed(session);
            }
        }
    }
}

#[cfg(test)]
mod tests;
