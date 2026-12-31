//! What the window is typing, and its drafts in the app data folder.
//!
//! Apart from everything else (`State`), whose lock is held while the notes
//! drive is read and written: a drive that hangs must keep nobody from
//! typing, and what is typed must still reach a draft. Nothing here touches
//! the notes folder.
//!
//! Lock order: `State`, then `writing`, then `notes`.

use std::collections::HashMap;
use std::mem;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use super::config::Draft;
use super::signal::Signal;
use crate::domain::notes::moves::swap_targets;
use crate::errors::{AppError, AppResult};

const DRAFT_AFTER: Duration = Duration::from_millis(150); // since the first change

pub struct Desk {
    app_data: PathBuf,
    start: u128, // in the names of drafts, so no two starts share one
    notes: Mutex<HashMap<u32, OnDesk>>, // by session
    writing: Mutex<()>, // so an old draft is never written after a save removed it
    pub drafts_due: Signal,
}

/// A note that is open in the window.
pub struct OnDesk {
    pub root: String,
    pub path: String,
    pub base: Option<u64>, // the version it is typed over; None: there was no file
    pub saved: String,     // the text of that version
    common: Option<String>, // the same; None when a draft did not say
    pub unsaved: Option<String>, // the whole text since a change
    /// The changes not collected for saving yet, by when they came.
    fresh: Option<Fresh>,
    behind: Option<Instant>, // since when the draft is
    drafts: Vec<String>,     // the files that hold it: this start's, or last time's
    /// Links a rename changed in the file while the window shows the old ones.
    swaps: Vec<(String, String)>,
}

#[derive(Clone, Copy)]
pub struct Fresh {
    pub first: Instant,
    pub last: Instant,
}

impl OnDesk {
    pub fn new(root: &str, path: &str, base: Option<u64>, saved: String) -> Self {
        Self {
            root: root.into(),
            path: path.into(),
            base,
            common: Some(saved.clone()),
            saved,
            unsaved: None,
            fresh: None,
            behind: None,
            drafts: Vec::new(),
            swaps: Vec::new(),
        }
    }

    fn forget_drafts(&mut self, app_data: &Path) {
        for name in self.drafts.drain(..) {
            Draft::forget(app_data, &name);
        }
    }

    fn draft(&self) -> Option<Draft> {
        Some(Draft {
            root: self.root.clone(),
            path: self.path.clone(),
            base: self.base,
            common: self.common.clone(),
            text: self.unsaved.clone()?,
        })
    }
}

impl Desk {
    pub fn new(app_data: PathBuf) -> Self {
        Self {
            app_data,
            start: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_or(0, |time| time.as_nanos()),
            notes: Mutex::default(),
            writing: Mutex::default(),
            drafts_due: Signal::default(),
        }
    }

    fn notes(&self) -> MutexGuard<'_, HashMap<u32, OnDesk>> {
        self.notes.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn writing(&self) -> MutexGuard<'_, ()> {
        self.writing.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn put(&self, session: u32, note: OnDesk) {
        self.notes().insert(session, note);
    }

    pub fn take_away(&self, session: u32) {
        self.notes().remove(&session);
    }

    /// The whole text after a change. Never waits for a disk.
    pub fn typed(&self, session: u32, text: String) -> AppResult<()> {
        let mut notes = self.notes();
        let note = notes
            .get_mut(&session)
            .ok_or_else(|| AppError::refused("error.notes.notOpen"))?;
        let text = match note.swaps.is_empty() {
            true => text,
            false => swap_targets(&text, &note.swaps),
        };
        // An editor may report the text it was given.
        if note.unsaved.is_none() && text == note.saved {
            return Ok(());
        }
        let now = Instant::now();
        note.unsaved = Some(text);
        note.behind.get_or_insert(now);
        note.fresh = Some(Fresh {
            first: note.fresh.map_or(now, |fresh| fresh.first),
            last: now,
        });
        drop(notes);
        self.drafts_due.give();
        Ok(())
    }

    /// What is typed in the note at `path` and not saved yet.
    pub fn unsaved_at(&self, path: &str) -> Option<String> {
        let notes = self.notes();
        let typed = notes.iter().filter(|(_, note)| note.path == path);
        let last = typed.filter(|(_, note)| note.unsaved.is_some());
        last.max_by_key(|(session, _)| **session)?.1.unsaved.clone()
    }

    /// Text from a draft of last time.
    pub fn recovered(&self, session: u32, file: String, text: String, common: Option<String>) {
        let now = Instant::now();
        if let Some(note) = self.notes().get_mut(&session) {
            note.drafts.push(file);
            note.unsaved = Some(text);
            note.common = common;
            note.fresh = Some(Fresh {
                first: now,
                last: now,
            });
        }
    }

    /// The texts changed since the last time, to save them.
    pub fn collect(&self) -> Vec<(u32, String, Fresh)> {
        let mut notes = self.notes();
        let fresh = notes.iter_mut().filter_map(|(session, note)| {
            let fresh = note.fresh.take()?;
            Some((*session, note.unsaved.clone()?, fresh))
        });
        fresh.collect()
    }

    /// `text` is in the file now, which is at `path`.
    pub fn is_saved(&self, session: u32, path: &str, base: u64, text: &str) {
        let _writing = self.writing();
        let mut notes = self.notes();
        let Some(note) = notes.get_mut(&session) else {
            return;
        };
        note.path = path.into();
        note.base = Some(base);
        note.saved = text.into();
        note.common = Some(text.into());
        if note.unsaved.as_deref() == Some(text) {
            note.unsaved = None;
            note.behind = None;
            note.forget_drafts(&self.app_data);
        } else if note.unsaved.is_some() {
            note.behind = Some(Instant::now()); // typed on meanwhile
        }
    }

    /// The note is at another path now.
    pub fn moved(&self, session: u32, path: &str) {
        let _writing = self.writing();
        if let Some(note) = self.notes().get_mut(&session) {
            note.path = path.into();
            note.behind = note.unsaved.as_ref().map(|_| Instant::now());
        }
    }

    /// A rename changed links in the file, which holds `text` now.
    pub fn relinked(&self, session: u32, base: u64, text: &str, swaps: &[(String, String)]) {
        let _writing = self.writing();
        if let Some(note) = self.notes().get_mut(&session) {
            note.base = Some(base);
            note.saved = text.into();
            note.common = Some(text.into());
            // In the window's text a link may still be the one before the last.
            for (_, now) in &mut note.swaps {
                if let Some((_, next)) = swaps.iter().find(|(before, _)| before == now) {
                    *now = next.clone();
                }
            }
            note.swaps.extend_from_slice(swaps);
            if let Some(unsaved) = &mut note.unsaved {
                *unsaved = swap_targets(unsaved, swaps);
                note.behind = Some(Instant::now());
                let now = Instant::now();
                note.fresh.get_or_insert(Fresh {
                    first: now,
                    last: now,
                });
            }
        }
    }

    /// The note is deleted: its text must not bring it back.
    pub fn discard(&self, session: u32) {
        let _writing = self.writing();
        let closed = self.notes().remove(&session);
        if let Some(mut note) = closed {
            note.forget_drafts(&self.app_data);
        }
    }

    /// Writes the drafts that are behind for long enough at `now`.
    pub fn draft_due(&self, now: Instant) {
        self.draft(|behind| behind + DRAFT_AFTER <= now);
    }

    pub fn draft_all(&self) {
        self.draft(|_| true);
    }

    fn draft(&self, is_due: impl Fn(Instant) -> bool) {
        let _writing = self.writing();
        let mut due = Vec::new();
        for (session, note) in self.notes().iter_mut() {
            if note.behind.is_some_and(&is_due) {
                note.behind = None;
                due.extend(note.draft().map(|draft| (*session, draft)));
            }
        }
        for (session, draft) in due {
            let name = format!("{:x}-{session}.json", self.start);
            if let Err(e) = draft.save(&self.app_data, &name) {
                log::error!("no draft of a note: {e}");
                continue;
            }
            // It holds all that was in the one of last time.
            if let Some(note) = self.notes().get_mut(&session) {
                let older = note.drafts.extract_if(.., |older| *older != name);
                older.for_each(|older| Draft::forget(&self.app_data, &older));
                if note.drafts.is_empty() {
                    note.drafts.push(name);
                }
            }
        }
    }

    /// One round of the thread that writes drafts: waits until one is due.
    pub fn work(&self) {
        let behind = self.notes().values().filter_map(|n| n.behind).min();
        match behind {
            Some(since) => {
                let rest = (since + DRAFT_AFTER).saturating_duration_since(Instant::now());
                std::thread::sleep(rest);
                self.draft_due(Instant::now());
            }
            None => self.drafts_due.wait(Duration::from_secs(60)),
        }
    }

    /// For another notes folder. Texts not saved stay as drafts.
    pub fn clear(&self) {
        self.draft_all();
        drop(mem::take(&mut *self.notes()));
    }
}
