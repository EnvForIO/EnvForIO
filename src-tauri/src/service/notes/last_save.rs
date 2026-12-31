//! What we wrote to a file in the last second, as steps: the texts it held,
//! one after the other, each but the first by us.
//!
//! VS Code looks at a file, empties it and writes it, one after the other.
//! If a save of ours falls in between, it is overwritten without a trace, and
//! the file seems to have changed after it. So the steps are kept for a
//! moment, by the path of the note: typing, ticks, links and renames are steps
//! of one row.
//!
//! Notable rules:
//! - a foreign text was made from the step it is nearest to. If that is not
//!   the last one, what we did after it is made again, and only that: a word
//!   typed in one step and taken out in the next does not come back
//! - of two that are as near it is the newer one
//! - when it could be from either, and it matters, that is `Doubt`: the
//!   caller keeps both texts

use std::collections::HashMap;
use std::time::{Duration, Instant, SystemTime};

use crate::domain::notes::compare::runs::runs;
use crate::domain::notes::is_within;
use crate::domain::notes::merge::merge;
use crate::domain::notes::moves::Move;

pub const RACE: Duration = Duration::from_secs(1);
/// Of the steps. Typing makes two in a second, but ticking can be quick.
const MOST_STEPS: usize = 12;
const MOST_BYTES: usize = 16_000_000;

struct Step {
    text: String,
    until: SystemTime, // when we wrote over it
}

struct LastSave {
    before: Vec<Step>, // oldest first, at least one
    written: String,   // the last step: maybe more than the window shows
    at: Instant,
}

/// How long after a write its file is looked at once more.
const LOOK_AFTER: Duration = Duration::from_millis(1700); // RACE and a bit

/// What a foreign text says of our last steps.
#[derive(Debug, PartialEq, Eq)]
pub enum Foreign {
    /// All of ours is in it, or was taken out on purpose.
    Knew,
    /// It did not know of the last ones. This is how it would be if it had;
    /// None when both changed the same place.
    Missed(Option<String>),
    Doubt,
}

impl LastSave {
    fn new(before: String, written: String) -> Self {
        Self {
            before: vec![Step {
                text: before,
                until: SystemTime::now(),
            }],
            written,
            at: Instant::now(),
        }
    }

    fn left(&self, text: &str) -> bool {
        self.written == text
    }

    /// We wrote the file once more, over `before`. Returns whether what was
    /// written until then can still be lost:
    /// - it was still what the file held: that is one more step
    /// - a program that did not know of it had written over it just then: the
    ///   steps stay, and that is noticed as if we had not written
    /// - else that program knew of them, and only the last one can be lost
    fn goes_on(&mut self, before: &str, written: &str) -> bool {
        let now = SystemTime::now();
        self.at = Instant::now();
        if self.left(before) {
            let text = std::mem::replace(&mut self.written, written.to_string());
            self.before.push(Step { text, until: now });
            self.forget(now);
            return true;
        }
        if self.of(before, now) != Foreign::Knew {
            for step in &mut self.before {
                step.until = now;
            }
            return true;
        }
        *self = Self::new(before.to_string(), written.to_string());
        false
    }

    /// Steps nobody can write over any more, and those there is no room for.
    fn forget(&mut self, now: SystemTime) {
        self.before.retain(|step| now < step.until + RACE);
        let size = |steps: &[Step]| steps.iter().map(|step| step.text.len()).sum::<usize>();
        while self.before.len() > MOST_STEPS
            || (self.before.len() > 1 && size(&self.before) > MOST_BYTES)
        {
            // From the middle: the oldest one has the most to lose, and one
            // between two is near to both.
            self.before.remove(self.before.len() / 2);
        }
    }

    /// Whether the text `now`, written at `modified`, knew of our steps.
    fn foreign(&self, now: &str, modified: Option<SystemTime>) -> Foreign {
        modified.map_or(Foreign::Knew, |at| self.of(now, at))
    }

    fn of(&self, now: &str, modified: SystemTime) -> Foreign {
        let steps = self.before.iter();
        let steps = steps.filter(|step| modified < step.until + RACE);
        let steps: Vec<&str> = steps.map(|step| step.text.as_str()).collect();
        // Just as one of them: someone took the change back. That is meant.
        if steps.is_empty() || self.left(now) || steps.contains(&now) {
            return Foreign::Knew;
        }
        let made = |from: &str| merge(from, &self.written, now);
        let mut near = (distance(&self.written, now), self.written.as_str());
        let mut others = Vec::new();
        for text in steps.into_iter().rev() {
            let one = (distance(text, now), text);
            others.push(match one.0 < near.0 {
                true => std::mem::replace(&mut near, one),
                false => one,
            });
        }
        let result = match near.1 == self.written {
            true => Some(now.to_string()),
            false => made(near.1),
        };
        // With a change of its own elsewhere, it is as much further from
        // another step as that one is from its own. Else it is between them.
        let is_doubt = others.iter().any(|(far, text)| {
            let apart = distance(text, near.1);
            2 * (far - near.0) <= apart
                && apart > 0
                && made(text) != result
                // Nothing is at stake when it has all we did since that step.
                && !(near.1 == self.written && has_all(text, &self.written, now))
        });
        match result {
            _ if is_doubt => Foreign::Doubt,
            Some(both) if both == now => Foreign::Knew,
            both => Foreign::Missed(both),
        }
    }
}

// ---------------------------------------------------------------------------

/// What was written just now, by note.
#[derive(Default)]
pub struct Saves(HashMap<String, Ours>);

struct Ours {
    last: LastSave,
    /// The session whose text it is, if somebody typed.
    by: Option<u32>,
}

impl Saves {
    /// We wrote `now` over `before`. Returns whether what was written until
    /// then can still be lost, see `LastSave::goes_on`.
    pub fn wrote(&mut self, path: &str, before: &str, now: &str) -> bool {
        if let Some(ours) = self.0.get_mut(path) {
            return ours.last.goes_on(before, now);
        }
        self.renew(path, before, now);
        false
    }

    /// The same when all that was lost is in `now` again.
    pub fn renew(&mut self, path: &str, before: &str, now: &str) {
        let last = LastSave::new(before.into(), now.into());
        let by = self.by(path);
        self.0.insert(path.into(), Ours { last, by });
    }

    /// The text of the note is that of this session.
    pub fn is_by(&mut self, path: &str, session: u32) {
        if let Some(ours) = self.0.get_mut(path) {
            ours.by = Some(session);
        }
    }

    pub fn by(&self, path: &str) -> Option<u32> {
        self.0.get(path)?.by
    }

    /// Whether the file still holds what we wrote last.
    pub fn is_left(&self, path: &str, text: &str) -> bool {
        self.0.get(path).is_none_or(|ours| ours.last.left(text))
    }

    pub fn foreign(&self, path: &str, now: &str, modified: Option<SystemTime>) -> Foreign {
        let ours = self.0.get(path);
        ours.map_or(Foreign::Knew, |ours| ours.last.foreign(now, modified))
    }

    pub fn paths(&self) -> Vec<String> {
        self.0.keys().cloned().collect()
    }

    /// When the first file has to be looked at again.
    pub fn next(&self) -> Option<Instant> {
        self.0.values().map(|ours| ours.last.at + LOOK_AFTER).min()
    }

    /// Those nobody can write over any more without knowing.
    pub fn due(&self, now: Instant) -> Vec<String> {
        let is_due =
            |ours: &Ours| ours.last.at + LOOK_AFTER <= now && ours.last.at.elapsed() > RACE;
        let due = self.0.iter().filter(|(_, ours)| is_due(ours));
        due.map(|(path, _)| path.clone()).collect()
    }

    /// The file is held just now: looked at again after a while.
    pub fn look_later(&mut self, path: &str) {
        if let Some(ours) = self.0.get_mut(path) {
            ours.last.at = Instant::now();
        }
    }

    pub fn forget(&mut self, path: &str) {
        self.0.remove(path);
    }

    /// All of `path`, a note or a folder.
    pub fn drop_in(&mut self, path: &str) {
        self.0.retain(|note, _| !is_within(note, path));
    }

    pub fn moved(&mut self, moved: &Move) {
        let all = std::mem::take(&mut self.0).into_iter();
        self.0 = all.map(|(path, ours)| (moved.apply(&path), ours)).collect();
    }

    pub fn clear(&mut self) {
        self.0.clear();
    }
}

/// Whether all that leads from `before` to `written` is in `now`: the new
/// lines at their place among the others and as often, blank ones too, and
/// none of those that went, not only moved.
fn has_all(before: &str, written: &str, now: &str) -> bool {
    let lines = |text| str::split(text, '\n').collect::<Vec<&str>>();
    let (before, written, now) = (lines(before), lines(written), lines(now));
    let count = |among: &[&str], line: &str| among.iter().filter(|l| **l == line).count();
    let there = runs(&written, &now);
    let is_there = |i: usize| there.iter().any(|run| run.is_same && run.old.contains(&i));
    let ours = runs(&before, &written).into_iter();
    ours.filter(|run| !run.is_same).all(|mut run| {
        let mut gone = before[run.old].iter();
        run.new
            .all(|i| is_there(i) && count(&now, written[i]) >= count(&written, written[i]))
            && gone.all(|line| {
                let left = count(&written, line);
                left < count(&before, line) && count(&now, line) <= left
            })
    })
}

/// How many characters have to go and to come to make one text the other,
/// word by word. Among lines that are there twice there is more than one way:
/// the shorter one, of looking from the top and from the bottom.
fn distance(a: &str, b: &str) -> usize {
    let lines = |text| str::split_inclusive(text, '\n').collect::<Vec<&str>>();
    let (mut a, mut b) = (lines(a), lines(b));
    let from_top = apart(&a, &b);
    a.reverse();
    b.reverse();
    from_top.min(apart(&a, &b))
}

fn apart(a: &[&str], b: &[&str]) -> usize {
    let mut sum = 0;
    for run in runs(a, b).into_iter().filter(|run| !run.is_same) {
        let (old, new) = (a[run.old].concat(), b[run.new].concat());
        let (old, new) = (words(&old), words(&new));
        let runs = runs(&old, &new);
        // Nothing in common but signs: other lines, not changed ones.
        let is_word = |word: &&str| word.contains(char::is_alphanumeric);
        let mut same = runs.iter().filter(|run| run.is_same);
        let is_changed = same.any(|run| old[run.old.clone()].iter().any(is_word));
        for run in runs.iter().filter(|run| !run.is_same || !is_changed) {
            let changed = old[run.old.clone()].iter().chain(&new[run.new.clone()]);
            sum += changed.map(|word| word.chars().count()).sum::<usize>();
        }
    }
    sum
}

/// Words, and every other sign for itself.
fn words(text: &str) -> Vec<&str> {
    let mut words = Vec::new();
    let mut start = 0;
    let mut in_word = false;
    for (at, sign) in text.char_indices() {
        let is_word = sign.is_ascii_alphanumeric();
        if at > start && !(in_word && is_word) {
            words.push(&text[start..at]);
            start = at;
        }
        in_word = is_word;
    }
    if start < text.len() {
        words.push(&text[start..]);
    }
    words
}

#[cfg(test)]
mod tests {
    use super::*;

    fn steps(texts: &[&str]) -> LastSave {
        let mut last = LastSave::new(texts[0].into(), texts[1].into());
        for pair in texts[1..].windows(2) {
            assert!(last.goes_on(pair[0], pair[1]));
        }
        last
    }

    #[test]
    fn a_text_is_told_from_the_step_it_was_made_from() {
        let last = steps(&["a\n\nb\n", "a x\n\nb\n", "a\n\nb\n", "a y\n\nb\n"]);
        let of = |text: &str| last.foreign(text, Some(SystemTime::now()));
        for from in ["a\n\nb new\n", "a x\n\nb new\n"] {
            let both = Some("a y\n\nb new\n".to_string());
            assert_eq!(of(from), Foreign::Missed(both), "{from:?}");
        }
        assert_eq!(of("a y\n\nb new\n"), Foreign::Knew);
        assert_eq!(of("a x\n\nb\n"), Foreign::Knew); // taken back
                                                     // At the same place, and near to both: a copy.
        assert!(matches!(
            of("a z\n\nb\n"),
            Foreign::Doubt | Foreign::Missed(None)
        ));
        let late = SystemTime::now() + 2 * RACE;
        assert_eq!(last.foreign("a\n\nb new\n", Some(late)), Foreign::Knew);
    }

    #[test]
    fn lines_that_are_there_twice_confuse_nobody() {
        let start = "a\nyes\n- [ ] do\na\nplan\nend";
        let typed = start.replacen('a', "a word", 1);
        let ticked = typed.replace("[ ]", "[x]");
        let twice = ticked.replace("\na\n", "\na\na\n");
        assert_eq!(distance(start, &twice), 5 + 2 + 2);
        let last = steps(&[start, &typed, &ticked, &twice]);
        let theirs = start.replace("plan", "plan changed");
        let both = Some(twice.replace("plan", "plan changed"));
        let of = last.foreign(&theirs, Some(SystemTime::now()));
        assert_eq!(of, Foreign::Missed(both));
    }

    #[test]
    fn the_steps_take_little_room() {
        let texts: Vec<String> = (0..40).map(|i| format!("{i}\n\nend\n")).collect();
        let texts: Vec<&str> = texts.iter().map(String::as_str).collect();
        let last = steps(&texts);
        assert_eq!(last.before.len(), MOST_STEPS);
        // The oldest is still known.
        let both = last.foreign("0\n\nend new\n", Some(SystemTime::now()));
        assert_eq!(both, Foreign::Missed(Some("39\n\nend new\n".into())));
        let large = "x".repeat(MOST_BYTES / 3);
        let texts: Vec<String> = (0..9).map(|i| format!("{i}{large}")).collect();
        let last = steps(&texts.iter().map(String::as_str).collect::<Vec<_>>());
        assert!(last.before.len() <= 3);
    }
}
