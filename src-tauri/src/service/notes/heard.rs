//! What happens to the texts of the notes, for whoever keeps their history
//! (`service::note_history`). The notes only put it down here: that takes no
//! disk and waits for nothing, so whatever goes wrong with the history,
//! typing and saving never notice.

use std::mem;
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, SystemTime};

use super::folder::{Body, Folder};
use crate::domain::notes::text::version;

/// Who changed a note.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum By {
    EnvForIO,
    Others,
}

pub struct Seen {
    pub path: String,
    pub body: Option<Arc<Body>>, // None: not UTF-8, too large or not read yet
    pub modified: Option<SystemTime>,
}

pub enum Event {
    /// All notes there are; what changed since the last time is `by`.
    Looked { by: By, notes: Vec<Seen> },
    /// A note was saved, over `before`.
    Saved {
        path: String,
        before: Option<String>,
        body: Arc<Body>,
    },
    /// A note or folder has another path.
    Moved { from: String, to: String },
}

/// Events, each with the notes folder it is of, until they are taken.
#[derive(Default)]
pub struct Heard {
    events: Mutex<Vec<(String, Event)>>,
    came: Condvar,
}

impl Heard {
    fn events(&self) -> MutexGuard<'_, Vec<(String, Event)>> {
        self.events.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(super) fn put(&self, folder: &Folder, event: Event) {
        self.events().push((folder.shown.clone(), event));
        self.came.notify_all();
    }

    pub(super) fn looked(&self, folder: &Folder, by: By) {
        let notes = folder.notes.iter().map(|(path, entry)| Seen {
            path: path.clone(),
            body: entry.body.clone(),
            modified: entry.stat.modified,
        });
        let notes = notes.collect();
        self.put(folder, Event::Looked { by, notes });
    }

    /// Right after `folder.wrote`, so what it knows of the note is `bytes`.
    pub(super) fn saved(&self, folder: &Folder, path: &str, bytes: &[u8], before: Option<&String>) {
        let known = folder.notes.get(path).and_then(|entry| entry.body.clone());
        // Else the file was gone at once, and the next look finds out.
        if let Some(body) = known.filter(|body| body.version == version(bytes)) {
            let event = Event::Saved {
                path: path.to_string(),
                before: before.cloned(),
                body,
            };
            self.put(folder, event);
        }
    }

    pub fn take(&self) -> Vec<(String, Event)> {
        mem::take(&mut *self.events())
    }

    /// Returns when there is something to take, or after `most`.
    pub fn wait(&self, most: Duration) {
        let events = self.events();
        let waited = self
            .came
            .wait_timeout_while(events, most, |events| events.is_empty());
        drop(waited);
    }
}
