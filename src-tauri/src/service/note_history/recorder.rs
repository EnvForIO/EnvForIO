//! Makes versions of what happened to the notes: one when a note has not
//! changed for a while, one when somebody else goes on with it, and the text
//! from before its first change. Knows no disk: it only says what to store,
//! in order.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::domain::notes::is_within;
use crate::entity::note_history::VersionBy;
use crate::service::notes::heard::{By, Event, Seen};
use crate::service::notes::Body;

const PAUSE: i64 = 60_000; // ms without a change
const AT_LATEST: i64 = 600_000; // ms while typing on

/// Something to store, for the notes folder `root`.
pub struct Job {
    pub root: Arc<str>,
    pub what: What,
}

pub enum What {
    /// Left out if the note's newest version has the same text.
    Version {
        path: String,
        body: Arc<Body>,
        at: i64, // Unix ms
        by: VersionBy,
    },
    Moved {
        from: String,
        to: String,
    },
    Gone {
        path: String,
        at: i64,
    },
    /// EnvForIO wrote this text, and it is in no version yet. If EnvForIO is
    /// ended before it is, the next start knows whose text it was.
    Saved {
        path: String,
        body: Arc<Body>,
        at: i64,
    },
    /// A note that was not there before: maybe a gone one under a new name.
    Came {
        path: String,
        body: Arc<Body>,
        written: i64,
        at: i64, // when it was seen
        by: VersionBy,
    },
    /// The first look at a folder: all notes in it, by path. Without a text
    /// where that is not known, or known better already.
    Opened {
        notes: Vec<Found>,
        at: i64,
    },
}

pub struct Found {
    pub path: String,
    pub body: Option<Arc<Body>>,
    pub modified: i64, // Unix ms
}

struct Note {
    body: Option<Arc<Body>>,
    modified: i64, // Unix ms
    change: Option<Change>,
    is_version: bool, // `body` was made one
}

/// The text of the note is not in a version yet.
struct Change {
    by: By,
    first: i64,
    last: i64,
}

#[derive(Default)]
pub struct Recorder {
    root: Option<Arc<str>>,
    is_looked: bool, // at all of `root`
    notes: HashMap<String, Note>,
    jobs: Vec<Job>,
}

fn ms(time: Option<SystemTime>, now: i64) -> i64 {
    let since = time.and_then(|time| time.duration_since(UNIX_EPOCH).ok());
    let ms = since.and_then(|since| i64::try_from(since.as_millis()).ok());
    ms.unwrap_or(now).min(now) // a drive's clock can be ahead
}

impl From<By> for VersionBy {
    fn from(by: By) -> Self {
        match by {
            By::EnvForIO => Self::EnvForIO,
            By::Others => Self::OtherProgram,
        }
    }
}

impl Recorder {
    pub fn root(&self) -> Option<&Arc<str>> {
        self.root.as_ref()
    }

    /// What to store since the last time.
    pub fn take_jobs(&mut self) -> Vec<Job> {
        std::mem::take(&mut self.jobs)
    }

    fn job(&mut self, what: What) {
        let root = self.root.clone().expect("a folder is open");
        self.jobs.push(Job { root, what });
    }

    pub fn hear(&mut self, root: &str, event: Event, now: i64) {
        if self.root.as_deref() != Some(root) {
            self.finish_all();
            *self = Self {
                root: Some(root.into()),
                jobs: std::mem::take(&mut self.jobs),
                ..Self::default()
            };
        }
        match event {
            Event::Looked { by, notes } => self.looked(by, notes, now),
            Event::Moved { from, to } => self.moved(&from, to),
            Event::Saved { path, before, body } => {
                self.saved(&path, before, body, now);
            }
        }
    }

    fn saved(&mut self, path: &str, before: Option<String>, body: Arc<Body>, now: i64) {
        // What another program wrote, and was merged or typed over before
        // any look at the folder found it.
        if let Some(mut before) = before.and_then(|text| Body::new(text.as_bytes())) {
            before.form.clone_from(&body.form); // a save keeps the one the file had
            match self.notes.contains_key(path) {
                true => self.changed(path, Arc::new(before), now, By::Others, now),
                false => self.know(path.to_string(), Some(Arc::new(before)), now),
            }
        }
        match self.notes.contains_key(path) {
            true => self.changed(path, body, now, By::EnvForIO, now),
            false => self.came(path.to_string(), body, now, By::EnvForIO, now),
        }
    }

    fn know(&mut self, path: String, body: Option<Arc<Body>>, modified: i64) {
        let note = Note {
            body,
            modified,
            change: None,
            is_version: false,
        };
        self.notes.insert(path, note);
    }

    fn came(&mut self, path: String, body: Arc<Body>, modified: i64, by: By, now: i64) {
        self.job(What::Came {
            path: path.clone(),
            body: body.clone(),
            written: modified,
            at: now,
            by: by.into(),
        });
        self.know(path, Some(body), modified);
    }

    fn moved(&mut self, from: &str, to: String) {
        let paths: Vec<String> = self
            .notes
            .keys()
            .filter(|path| is_within(path, from))
            .cloned()
            .collect();
        for path in paths {
            if let Some(note) = self.notes.remove(&path) {
                self.notes
                    .insert(format!("{to}{}", &path[from.len()..]), note);
            }
        }
        let from = from.to_string();
        self.job(What::Moved { from, to });
    }

    fn looked(&mut self, by: By, seen: Vec<Seen>, now: i64) {
        if !self.is_looked {
            self.is_looked = true;
            let known = &self.notes;
            let first = seen.iter().map(|note| {
                let is_known = known.contains_key(&note.path);
                Found {
                    path: note.path.clone(),
                    body: note.body.clone().filter(|_| !is_known),
                    modified: ms(note.modified, now),
                }
            });
            let notes = first.collect();
            for note in &seen {
                if !self.notes.contains_key(&note.path) {
                    let modified = ms(note.modified, now);
                    self.know(note.path.clone(), note.body.clone(), modified);
                }
            }
            self.job(What::Opened { notes, at: now });
        }

        // Those that are gone first: a new one may be one of them.
        let mut gone: Vec<String> = {
            let there: HashSet<&str> = seen.iter().map(|note| note.path.as_str()).collect();
            let known = self.notes.keys();
            known
                .filter(|path| !there.contains(path.as_str()))
                .cloned()
                .collect()
        };
        gone.sort();
        for path in gone {
            // Also of a note that was never changed: this is all there is.
            self.finish(&path);
            self.notes.remove(&path);
            self.job(What::Gone { path, at: now });
        }
        for note in seen {
            // Not readable just now: what is known of it still holds.
            let Some(body) = note.body else {
                if !self.notes.contains_key(&note.path) {
                    self.know(note.path, None, now);
                }
                continue;
            };
            let modified = ms(note.modified, now);
            match self.notes.contains_key(&note.path) {
                true => self.changed(&note.path, body, modified, by, now),
                false => self.came(note.path, body, modified, by, now),
            }
        }
    }

    fn changed(&mut self, path: &str, body: Arc<Body>, modified: i64, by: By, now: i64) {
        let Some(note) = self.notes.get(path) else {
            return;
        };
        let is_same = |known: &Arc<Body>| known.text == body.text;
        if !note.body.as_ref().is_some_and(is_same) {
            match &note.change {
                // The same one goes on.
                Some(change) if change.by == by => {}
                _ => self.finish(path),
            }
            let note = self.notes.get_mut(path).expect("looked up above");
            let change = note.change.get_or_insert(Change {
                by,
                first: now,
                last: now,
            });
            change.last = now;
            note.is_version = false;
            if by == By::EnvForIO {
                self.job(What::Saved {
                    path: path.to_string(),
                    body: body.clone(),
                    at: now,
                });
            }
        }
        if let Some(note) = self.notes.get_mut(path) {
            note.body = Some(body);
            note.modified = modified;
        }
    }

    /// Makes a version of what `path` has now, if it is not one yet. Without
    /// a change that is how the note was found.
    pub fn finish(&mut self, path: &str) {
        let Some(note) = self.notes.get_mut(path) else {
            return;
        };
        let Some(body) = note.body.clone().filter(|_| !note.is_version) else {
            return;
        };
        note.is_version = true;
        let (at, by) = match note.change.take() {
            Some(change) if change.by == By::EnvForIO => (change.last, change.by.into()),
            Some(change) => (note.modified, change.by.into()),
            None => (note.modified, VersionBy::First),
        };
        self.job(What::Version {
            path: path.to_string(),
            body,
            at,
            by,
        });
    }

    fn finish_those(&mut self, is_time: impl Fn(&Change) -> bool) {
        let due = self.notes.iter().filter_map(|(path, note)| {
            let change = note.change.as_ref()?;
            is_time(change).then(|| path.clone())
        });
        let mut due: Vec<String> = due.collect();
        due.sort();
        for path in due {
            self.finish(&path);
        }
    }

    pub fn finish_all(&mut self) {
        self.finish_those(|_| true);
    }

    pub fn finish_due(&mut self, now: i64) {
        // `last` is ahead when the clock was set back.
        self.finish_those(|change| due_at(change) <= now || change.last > now);
    }

    /// In how many ms there is something to do, if nothing happens before.
    pub fn next_due(&self, now: i64) -> Option<i64> {
        let changes = self.notes.values().filter_map(|note| note.change.as_ref());
        Some((changes.map(due_at).min()? - now).max(0))
    }

    /// The versions are lost: what a note has now is in none any more.
    pub fn forget_versions(&mut self) {
        for note in self.notes.values_mut() {
            note.is_version = false;
        }
    }

    /// All versions were deleted: also those about to be made.
    pub fn forget_changes(&mut self) {
        self.forget_versions();
        self.jobs.clear();
        for note in self.notes.values_mut() {
            note.change = None;
        }
    }
}

fn due_at(change: &Change) -> i64 {
    (change.last + PAUSE).min(change.first + AT_LATEST)
}
