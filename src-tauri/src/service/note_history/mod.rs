//! The version history of the notes, in a file of its own beside the
//! database: never in the notes folder, and in no backup.
//!
//! - `recorder.rs` when a text becomes a version
//! - `store.rs`    the versions; what is kept, and for how long
//! - `file.rs`     the file
//!
//! It only listens to the notes (`notes::heard`), on a thread of its own.
//! When versions cannot be stored they wait in memory, the notes are saved as
//! always, and the user is told once.
//!
//! It can be turned off (`turn`). Then no text is kept, except the one that a
//! restored version takes the place of. The notes themselves know nothing of
//! it: drafts, merging and copies on a conflict are theirs.
//!
//! Lock order: never call `Notes` while holding `inner`.

mod file;
mod recorder;
mod store;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use chrono::Local;
use rusqlite::Connection;

use self::recorder::{Job, Recorder, What};
use crate::domain::notes::compare::{compare, Summary};
use crate::entity::note_history::{
    CompareWith, DeletedNote, HistorySize, HistoryTrouble, NoteVersions, VersionBy, VersionText,
};
use crate::errors::{AppError, AppResult, Said};
use crate::service::notes::heard::Heard;
use crate::service::notes::{Body, Notes};

pub use self::file::beside;

const LONGEST_REST: i64 = 3_600_000; // ms
const TRY_AGAIN_AFTER: i64 = 60_000; // ms
const TIDY_EVERY: i64 = 6 * 3_600_000; // ms
const MOST_WAITING: usize = 20_000; // jobs, while nothing can be stored

/// What a window has to know.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum News {
    /// There are other versions than before.
    Changed,
    /// See `take_trouble`.
    Trouble,
}

pub struct NoteHistory {
    path: PathBuf,
    heard: Arc<Heard>,
    tell: Box<dyn Fn(News) + Send + Sync>,
    inner: Mutex<Inner>,
}

#[derive(Default)]
struct Inner {
    recorder: Recorder,
    waiting: Vec<Job>, // to be stored, in this order
    conn: Option<Connection>,
    problem: Option<Said>, // why they cannot be stored
    untold: Option<HistoryTrouble>,
    was_told: bool,
    tidied_at: Option<i64>,
}

fn now() -> i64 {
    Local::now().timestamp_millis()
}

/// The key of a few words, to go into a sentence.
fn why(e: &rusqlite::Error) -> &'static str {
    use rusqlite::ErrorCode::{
        CannotOpen, DatabaseBusy, DatabaseLocked, DiskFull, PermissionDenied, ReadOnly,
    };
    match e.sqlite_error_code() {
        Some(DiskFull) => "error.why.diskFull",
        Some(DatabaseBusy | DatabaseLocked) => "error.why.fileInUse",
        Some(ReadOnly | CannotOpen | PermissionDenied) => "error.why.historyReadOnly",
        _ => "error.why.historyUnusable",
    }
}

impl NoteHistory {
    pub fn new(
        path: PathBuf,
        heard: Arc<Heard>,
        tell: impl Fn(News) + Send + Sync + 'static,
    ) -> Self {
        let mut inner = Inner::default();
        inner.recorder.is_off = file::is_off(&path);
        Self {
            path,
            heard,
            tell: Box::new(tell),
            inner: Mutex::new(inner),
        }
    }

    fn inner(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(PoisonError::into_inner)
    }

    // -----------------------------------------------------------------------
    // In the background

    /// One round of the thread: waits for something to happen, or for a
    /// version to be due, and stores it.
    pub fn work(&self) {
        let rest = {
            let inner = self.inner();
            let due = inner.recorder.next_due(now()).unwrap_or(LONGEST_REST);
            match inner.waiting.is_empty() {
                true => due.min(LONGEST_REST),
                false => due.min(TRY_AGAIN_AFTER),
            }
        };
        self.heard
            .wait(Duration::from_millis(rest.unsigned_abs().max(20)));
        self.round(now());
    }

    fn round(&self, now: i64) {
        let mut inner = self.inner();
        inner.listen(&self.heard, now);
        inner.recorder.finish_due(now);
        let stored = inner.store(&self.path);
        inner.tidy(&self.path, now);
        self.told(inner, stored.is_ok_and(|any| any));
    }

    fn told(&self, inner: MutexGuard<'_, Inner>, is_changed: bool) {
        let trouble = inner.untold.is_some();
        drop(inner);
        if is_changed {
            (self.tell)(News::Changed);
        }
        if trouble {
            (self.tell)(News::Trouble);
        }
    }

    /// Before EnvForIO ends, after the notes were saved.
    pub fn finish(&self) {
        let mut inner = self.inner();
        inner.listen(&self.heard, now());
        inner.recorder.finish_all();
        let _ = inner.store(&self.path);
    }

    /// Why versions are not kept, or that the history began anew; once.
    pub fn take_trouble(&self) -> Option<HistoryTrouble> {
        self.inner().untold.take()
    }

    // -----------------------------------------------------------------------
    // What the window asks for

    /// Runs `ask` on the versions as they are now, for the notes folder.
    fn ask<T>(&self, ask: impl FnOnce(&Connection, &str) -> rusqlite::Result<T>) -> AppResult<T> {
        let mut inner = self.inner();
        inner.listen(&self.heard, now());
        let stored = inner.store(&self.path);
        let root = inner.recorder.root().cloned().unwrap_or_default();
        let answer = inner.with(&self.path, |conn| ask(conn, &root));
        self.told(inner, stored.is_ok_and(|any| any));
        answer.map_err(|e| {
            log::error!("the history of notes: {e}");
            AppError::refused("error.history.read").with_words("why", why(&e))
        })
    }

    /// The versions of a note that has the text `text` now.
    pub fn list(&self, path: &str, text: &str) -> AppResult<NoteVersions> {
        let (versions, (now, same_as_now)) = self.ask(|conn, root| {
            Ok(match store::note_at(conn, root, path)? {
                Some(note) => (
                    store::list(conn, note)?,
                    store::compare_now(conn, note, text)?,
                ),
                None => (Vec::new(), (Summary::default(), None)),
            })
        })?;
        let inner = self.inner();
        Ok(NoteVersions {
            versions,
            now,
            same_as_now,
            problem: inner.problem.clone(),
            is_on: !inner.recorder.is_off,
        })
    }

    /// A version, compared with the one before it or with the text of `now`.
    pub fn version(&self, id: i64, with: CompareWith, now: &str) -> AppResult<VersionText> {
        let (text, before) = self.ask(|conn, _| {
            let before = match store::before(conn, id)? {
                Some(before) if with == CompareWith::Before => store::text(conn, before)?,
                _ => None,
            };
            Ok((store::text(conn, id)?, before))
        })?;
        let text = text.ok_or_else(gone)?;
        let comparison = match with {
            CompareWith::Before => before.map(|before| compare(&before, &text)),
            CompareWith::Now => Some(compare(now, &text)),
        };
        Ok(VersionText { text, comparison })
    }

    /// Makes a version of `text`, which a note has now and is about to lose.
    /// Unlike the versions made by themselves it must succeed. Returns the
    /// note, to find it again after a rename; None if there was no text.
    pub fn keep(&self, path: &str, text: &str) -> AppResult<Option<i64>> {
        let body =
            Body::new(text.as_bytes()).ok_or_else(|| AppError::refused("error.history.text"))?;
        let mut inner = self.inner();
        inner.listen(&self.heard, now());
        inner.recorder.finish(path);
        let root = inner
            .recorder
            .root()
            .cloned()
            .ok_or_else(|| AppError::refused("error.notes.noFolder"))?;
        let from = inner.recorder.take_jobs();
        inner.waiting.extend(from);
        let before = inner.waiting.len();
        inner.waiting.push(Job {
            root: root.clone(),
            what: What::Version {
                path: path.to_string(),
                body: Arc::new(body),
                at: now(),
                by: VersionBy::BeforeRestore,
            },
            adds: true, // also when turned off, or restoring would lose it
        });
        let stored = inner.store(&self.path);
        if stored.is_err() {
            inner.waiting.truncate(before); // nothing is restored, so no such version
        }
        let note =
            stored.and_then(|_| inner.with(&self.path, |conn| store::note_at(conn, &root, path)));
        self.told(inner, note.is_ok());
        note.map_err(|e| AppError::refused("error.history.notRestored").with_words("why", why(&e)))
    }

    /// Where the note is now.
    pub fn path_of(&self, note: i64) -> AppResult<String> {
        let path = self.ask(|conn, root| store::path_of(conn, root, note))?;
        path.ok_or_else(|| AppError::refused("error.history.noteGone"))
    }

    /// Puts `text` into a note that is not in the editor any more, as if it
    /// was typed there. `over` is the text it should have: another one is
    /// kept as a version first. Returns the note's path.
    pub fn put_text(&self, notes: &Notes, note: i64, text: &str, over: &str) -> AppResult<String> {
        let path = self.path_of(note)?;
        let open = notes.open(&path)?;
        if open.text != over {
            self.keep(&path, &open.text)?;
        }
        notes.edit(open.session, text.to_string())?;
        Ok(path)
    }

    pub fn deleted(&self) -> AppResult<Vec<DeletedNote>> {
        self.ask(store::deleted)
    }

    /// Makes a deleted note again with its last text; its versions come back
    /// with it. Returns its path.
    pub fn bring_back(&self, notes: &Notes, note: i64) -> AppResult<String> {
        let last = self.ask(|conn, root| store::last(conn, root, note))?;
        let store::Last { path, text, form } = last.ok_or_else(gone)?;
        match notes.start_in_form(&path, &text, &form)? {
            (path, None) => Ok(path),
            (path, Some(_)) => Err(AppError::refused("error.history.nameTaken").with("path", path)),
        }
    }

    pub fn size(&self) -> AppResult<HistorySize> {
        let is_on = !self.inner().recorder.is_off;
        let ((versions, notes), old) = self.ask(|conn, _| {
            let old = match is_on {
                true => 0,
                false => store::too_old(conn, now())?.len() as u32,
            };
            Ok((store::count(conn)?, old))
        })?;
        let (bytes, damaged) = file::sizes(&self.path);
        Ok(HistorySize {
            bytes,
            versions,
            notes,
            is_on,
            expiring: old,
            damaged,
        })
    }

    /// Makes new versions from now on, or none. Those that are there stay.
    pub fn turn(&self, on: bool) -> AppResult<()> {
        let mut inner = self.inner();
        file::turn(&self.path, on).map_err(|e| {
            log::error!("the history of notes was not turned on or off: {e}");
            AppError::refused("error.history.turn")
        })?;
        inner.listen(&self.heard, now());
        inner.recorder.turn(on, now());
        // What cannot be stored now is tried again, as always.
        let _ = inner.store(&self.path);
        self.told(inner, true);
        Ok(())
    }

    /// Deletes all versions of all notes, those about to be made, too.
    pub fn delete_all(&self) -> AppResult<()> {
        let mut inner = self.inner();
        inner.listen(&self.heard, now());
        inner.recorder.forget_changes();
        inner.waiting.clear();
        inner.conn = None; // an open file cannot be deleted
        inner.problem = None;
        let deleted = file::delete(&self.path);
        self.told(inner, true);
        deleted.map_err(|e| {
            log::error!("the history of notes was not deleted: {e}");
            AppError::refused("error.history.delete")
        })
    }
}

fn gone() -> AppError {
    AppError::refused("error.history.versionGone")
}

impl Inner {
    fn listen(&mut self, heard: &Heard, now: i64) {
        for (root, event) in heard.take() {
            self.recorder.hear(&root, event, now);
        }
    }

    /// Stores all that waits. Returns whether that is news for a window; what
    /// could not be stored is tried again.
    fn store(&mut self, path: &Path) -> rusqlite::Result<bool> {
        let jobs = self.recorder.take_jobs();
        self.waiting.extend(jobs);
        if self.waiting.is_empty() {
            return Ok(false);
        }
        let jobs = std::mem::take(&mut self.waiting);
        let is_news = jobs
            .iter()
            .any(|job| !matches!(job.what, What::Saved { .. }));
        let has_limit = !self.recorder.is_off; // what is there stays
        let mut done = self.with(path, |conn| store::apply(conn, &jobs, has_limit));
        if done.as_ref().is_err_and(file::is_damaged) {
            done = self.with(path, |conn| store::apply(conn, &jobs, has_limit));
            // on the new file
        }
        if let Err(e) = &done {
            log::error!("versions of notes are not kept: {e}");
            self.conn = None; // the next try looks at the file anew
            self.waiting = jobs;
            let over = self.waiting.len().saturating_sub(MOST_WAITING);
            self.waiting.drain(..over);
            self.problem = Some(Said::new(why(e)));
            if !self.was_told {
                self.was_told = true;
                self.untold = Some(HistoryTrouble::NotKept {
                    why: Said::new(why(e)),
                });
            }
        } else {
            self.problem = None;
        }
        done.map(|()| is_news)
    }

    /// Runs `work` on the file, opened when it is first needed. A damaged one
    /// is moved aside, and the next use begins anew.
    fn with<T>(
        &mut self,
        path: &Path,
        work: impl FnOnce(&Connection) -> rusqlite::Result<T>,
    ) -> rusqlite::Result<T> {
        if self.conn.is_none() {
            let mut opened = file::open(path);
            if opened.as_ref().is_err_and(file::is_damaged) {
                self.begin_anew(path);
                opened = file::open(path);
            }
            self.conn = Some(opened?);
        }
        let done = work(self.conn.as_ref().expect("just opened"));
        if done.as_ref().is_err_and(file::is_damaged) {
            self.begin_anew(path);
        }
        done
    }

    fn begin_anew(&mut self, path: &Path) {
        self.conn = None;
        log::error!("the history of notes is damaged and begins anew");
        match file::set_aside(path) {
            Ok(()) => {
                self.recorder.forget_versions();
                self.untold = Some(HistoryTrouble::BeganAnew);
            }
            Err(e) => log::error!("the damaged history could not be moved: {e}"),
        }
    }

    fn tidy(&mut self, path: &Path, now: i64) {
        let is_time = self
            .tidied_at
            .is_none_or(|at| (now - at).abs() >= TIDY_EVERY);
        if !is_time || !path.exists() {
            return;
        }
        self.tidied_at = Some(now);
        file::delete_old(path);
        if self.recorder.is_off {
            return; // what is there stays until the user deletes it
        }
        if let Err(e) = self.with(path, |conn| store::tidy(conn, now)) {
            log::warn!("old versions of notes were not deleted: {e}");
        }
    }
}

#[cfg(test)]
mod tests;
