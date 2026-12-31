//! Text on its way to a file.
//!
//! The editor sends every change to the desk at once (`desk.rs`), so what was
//! typed does not depend on the window any more, and a moment later it is in
//! a draft. From there it is collected and, when the typing pauses, written
//! to the note. That way it makes no difference whether the user goes to
//! another note, closes the window to the tray or quits.
//!
//! Notable rules:
//! - text that equals what the file holds is not written
//! - a file that changed since it was read, as when it is open in VS Code
//!   too: if only one side has something new, the other follows. If both do,
//!   they are merged; if they changed the same place, the text goes to a new
//!   note beside it, and the user is told
//! - text that could not be saved is kept and tried again until it is

use std::collections::HashMap;
use std::fs;
use std::io::ErrorKind;
use std::path::Path;
use std::time::{Duration, Instant};

use chrono::Local;

use super::config::{self, Draft};
use super::desk::{Desk, OnDesk};
use super::files::{self, inside};
use super::folder::{Folder, LARGEST};
use super::last_save::{Foreign, Saves};
use super::swap::{self, Swapped};
use super::todo_line::{goes_back, TodoLines};
use super::{no_folder, News, Notes, State};
use crate::domain::notes::last_words::mark;
use crate::domain::notes::merge::merge;
use crate::domain::notes::moves::swap_targets;
use crate::domain::notes::name::of_version;
use crate::domain::notes::text::{decode, encode, version};
use crate::domain::notes::{folder_of, is_within, join, note_name};
use crate::entity::note::{NoteSaving, NoteStatus, NotesNotice, OpenNote};
use crate::errors::{AppError, AppResult};

const SAVE_AFTER: Duration = Duration::from_millis(700); // of not typing
const SAVE_AT_LATEST: Duration = Duration::from_secs(5); // while typing on
const TRY_AGAIN_AFTER: Duration = Duration::from_secs(5);
const KEPT_SESSIONS: usize = 20; // for changes that arrive after a text was read again
const KEPT_NOTES: usize = 200; // whose last session the window may still have open

/// A text being edited, and the version of the file it is based on.
pub(super) struct Session {
    pub id: u32,
    pub path: String,
    base: Option<u64>, // None: there was no file
    /// What the window had when the file was last read or written. The file
    /// can hold more: what another program wrote and was merged.
    saved: String,
    common: Option<String>, // the same; None when a draft did not say
    pending: Option<Pending>,
    is_outdated: bool,   // the file has something the window does not show yet
    has_old_links: bool, // the window does, since a rename; see `relinked`
}

struct Pending {
    text: String,
    first: Instant, // change that is not saved
    last: Instant,
    failed: Option<(Instant, AppError)>,
}

impl Session {
    pub fn is_pending(&self) -> bool {
        self.pending.is_some()
    }

    fn save_at(&self) -> Option<Instant> {
        let pending = self.pending.as_ref()?;
        Some(match &pending.failed {
            Some((at, _)) => *at + TRY_AGAIN_AFTER,
            None => (pending.last + SAVE_AFTER).min(pending.first + SAVE_AT_LATEST),
        })
    }
}

// ---------------------------------------------------------------------------
// What the window asks for

impl Notes {
    /// The text of a note: what is typed but not saved yet, else the file's.
    pub fn open(&self, path: &str) -> AppResult<OpenNote> {
        self.open_again(path, None)
    }

    /// The same for a window that shows the text of the session `shown` now.
    /// What that one has is never passed over: neither what waits to be saved
    /// nor that it went to a note of its own.
    pub fn open_again(&self, path: &str, shown: Option<u32>) -> AppResult<OpenNote> {
        let mut state = self.state();
        state.collect(&self.desk);
        let waits = |s: &Session| s.path == path && s.is_pending();
        let had_waiting = state.sessions.iter().any(waits);
        let opened = state.open(&self.desk, path, shown);
        let is_saved = had_waiting && !state.sessions.iter().any(waits);
        state.remember(&self.app_data);
        drop(state);
        if is_saved {
            (self.tell)(News::Saved);
        }
        opened
    }

    /// The whole text after a change. Does not wait for the notes drive.
    pub fn edit(&self, session: u32, text: String) -> AppResult<()> {
        self.desk.typed(session, text)?;
        self.wake.give();
        Ok(())
    }

    pub fn status(&self, session: u32) -> AppResult<NoteStatus> {
        let mut state = self.state();
        state.collect(&self.desk);
        let session = state.sessions.iter().find(|s| s.id == session);
        let session = session.ok_or_else(|| AppError::refused("error.notes.notOpen"))?;
        let problem = session.pending.as_ref().and_then(|p| p.failed.as_ref());
        Ok(NoteStatus {
            path: session.path.clone(),
            saving: match (&session.pending, problem) {
                (None, _) => NoteSaving::Saved,
                (Some(_), None) => NoteSaving::Waiting,
                (Some(_), Some(_)) => NoteSaving::Failed,
            },
            is_outdated: session.is_outdated,
            problem: problem.map(|(_, why)| why.clone()),
        })
    }

    /// As if a while had passed since the last saves.
    #[cfg(test)]
    pub(super) fn forget_last_saves(&self) {
        self.state().saves.clear();
    }

    /// Writes the notes whose time has come.
    pub(super) fn save_due(&self, now: Instant) {
        let mut state = self.state();
        state.collect(&self.desk);
        if state.folder.is_none() {
            return;
        }
        let mut saved = false;
        for i in 0..state.sessions.len() {
            if state.sessions[i].save_at().is_some_and(|at| at <= now) {
                if let Err(e) = state.save_session(i, &self.desk) {
                    log::warn!("a note could not be saved, trying again: {e}");
                }
                saved = true;
            }
        }
        for path in state.saves.due(now) {
            saved |= state.check(&path);
            match state.save_pending(&path, &self.desk) {
                Ok(()) => state.saves.forget(&path), // all is well
                Err(e) => {
                    log::warn!("a note could not be saved, trying again: {e}");
                    state.saves.look_later(&path);
                }
            }
        }
        let repeated = state.look_at_lines(&self.desk, now);
        state.remember(&self.app_data);
        drop(state);
        if repeated {
            (self.tell)(News::Changed);
        }
        if saved {
            (self.tell)(News::Saved);
        }
    }
}

// ---------------------------------------------------------------------------
// Saving

impl State {
    fn open(&mut self, desk: &Desk, path: &str, shown: Option<u32>) -> AppResult<OpenNote> {
        let root = self.open_folder()?.root.clone();
        let of_path = |s: &&Session| s.path == path;
        let shown_one = |state: &Self| {
            let one = state.sessions.iter().find(|s| Some(s.id) == shown);
            one.map(Session::opened)
        };
        let mut sessions = self.sessions.iter();
        match sessions.find(|s| Some(s.id) == shown) {
            Some(s) if s.path != path || s.is_pending() => return Ok(s.opened()),
            Some(_) => {} // others that still wait go to the file first, below
            None => {
                let waiting = self.sessions.iter().rev().filter(of_path);
                if let Some(session) = waiting.into_iter().find(|s| s.is_pending()) {
                    return Ok(session.opened());
                }
            }
        }

        let full = inside(&root, path)?;
        let fail = |e| files::failed(files::Doing::Open, path, &e);
        let mut bytes = Vec::new();
        // Again when the file changes between the two steps.
        for _ in 0..3 {
            // Overwritten a moment ago by a program that did not know of our
            // save? Then first both into the file, or the window would drop
            // its own.
            let folder = self.folder.as_mut().ok_or_else(no_folder)?;
            folder.mend(path)?;
            self.check(path);
            if self.save_pending(path, desk).is_err() {
                // Held just now: tried again soon.
                let mut held = self.sessions.iter().filter(of_path);
                let held = held.find(|s| s.is_pending()).map(Session::opened);
                if let Some(opened) = shown_one(self).or(held) {
                    return Ok(opened);
                }
            }
            let size = match fs::metadata(&full) {
                // Git and some editors replace a file: it is gone for a moment.
                Err(e) if e.kind() == ErrorKind::NotFound => {
                    let _ = files::read_settled(&full);
                    fs::metadata(&full)
                }
                size => size,
            };
            if size.map_err(fail)?.len() > LARGEST {
                return Err(AppError::refused("error.notes.tooLarge"));
            }
            bytes = fs::read(&full).map_err(fail)?;
            let mut known = self.sessions.iter().filter(of_path);
            if known.clone().next().is_none() || known.any(|s| s.base == Some(version(&bytes))) {
                break;
            }
            bytes = files::read_settled(&full).map_err(fail)?;
            let modified = fs::metadata(&full).and_then(|meta| meta.modified()).ok();
            let text = decode(&bytes).unwrap_or_default();
            if self.saves.foreign(path, &text, modified) == Foreign::Knew {
                break;
            }
        }
        // Its own text may just have gone to another note.
        if let Some(moved) = shown_one(self).filter(|opened| opened.path != path) {
            return Ok(moved);
        }
        let text = decode(&bytes).ok_or_else(|| AppError::refused("error.notes.notUtf8"))?;
        let base = Some(version(&bytes));

        // The same text as in the window already: it can stay as it is.
        let is_same = |s: &&Session| s.path == path && s.base == base && !s.is_outdated;
        let mut known = self.sessions.iter().rev().filter(is_same);
        let shown = known.clone().find(|s| Some(s.id) == shown);
        if let Some(session) = shown.or_else(|| known.next()) {
            return Ok(session.opened());
        }
        Ok(self.start(desk, path, base, text).opened())
    }

    /// Whether a program that did not know of our last steps has written over
    /// them. What is certain is put right; else the text of the one who typed
    /// waits to be saved again, and goes to a note of its own. Returns whether
    /// there was something.
    pub(super) fn check(&mut self, path: &str) -> bool {
        let of_path = |s: &Session| s.path == path;
        if self.sessions.iter().any(|s| of_path(s) && s.is_pending()) {
            return false; // `write` looks itself
        }
        for _ in 0..4 {
            let Some(folder) = &mut self.folder else {
                return false;
            };
            let Ok(full) = inside(&folder.root, path) else {
                return false;
            };
            let there = fs::read(&full).ok().and_then(|bytes| decode(&bytes));
            if there.is_none_or(|text| self.saves.is_left(path, &text)) {
                return false;
            }
            let Ok(bytes) = files::read_settled(&full) else {
                return false;
            };
            let modified = fs::metadata(&full).and_then(|meta| meta.modified()).ok();
            let now = decode(&bytes).unwrap_or_default();
            match self.saves.foreign(path, &now, modified) {
                Foreign::Knew => return false,
                Foreign::Missed(Some(both)) => {
                    log::info!("a save was overwritten, making it again");
                    match overwrite(folder, path, &bytes, &now, &both) {
                        Ok(true) => {}
                        Ok(false) => continue,
                        Err(e) => {
                            log::warn!("a save was overwritten and could not be made again: {e}");
                            return false;
                        }
                    }
                    self.saves.renew(path, &now, &both);
                    for session in self.sessions.iter_mut().filter(|s| s.path == path) {
                        session.is_outdated = true;
                    }
                }
                Foreign::Missed(None) | Foreign::Doubt => {
                    let by = self.saves.by(path);
                    let mut sessions = self.sessions.iter_mut();
                    match sessions.find(|s| s.path == path && Some(s.id) == by) {
                        Some(session) => session.is_typed_again(),
                        // Ticks and links only: no reason for a second note.
                        None => {
                            self.saves.forget(path);
                            self.todos.lost(path);
                        }
                    }
                }
            }
            return true;
        }
        false
    }

    /// We wrote the file for something else than what is typed: a line that was
    /// ticked, a link. What was typed just before can still be lost.
    pub(super) fn wrote(&mut self, path: &str, before: &str, now: &str) {
        if !self.saves.wrote(path, before, now) {
            self.todos.known(path);
        }
    }

    fn save_session(&mut self, i: usize, desk: &Desk) -> AppResult<()> {
        let folder = self.folder.as_mut().ok_or_else(no_folder)?;
        self.sessions[i].save(folder, desk, &mut self.saves, &mut self.todos)
    }

    /// What is typed in this note goes to its file now.
    pub(super) fn save_pending(&mut self, path: &str, desk: &Desk) -> AppResult<()> {
        for i in 0..self.sessions.len() {
            if self.sessions[i].path == path {
                self.save_session(i, desk)?;
            }
        }
        Ok(())
    }

    /// Takes over what was typed since the last time.
    pub(super) fn collect(&mut self, desk: &Desk) {
        for (id, text, fresh) in desk.collect() {
            let Some(session) = self.sessions.iter_mut().find(|s| s.id == id) else {
                continue; // its note was deleted
            };
            match &mut session.pending {
                Some(pending) => {
                    pending.text = text;
                    pending.last = fresh.last;
                }
                None => {
                    session.pending = Some(Pending {
                        text,
                        first: fresh.first,
                        last: fresh.last,
                        failed: None,
                    });
                }
            }
        }
    }

    fn start(&mut self, desk: &Desk, path: &str, base: Option<u64>, saved: String) -> &mut Session {
        // Notes stay open side by side for hours while others change: the last
        // session of a note is kept, or typing in it would come to nothing.
        let mut last: HashMap<&str, u32> = HashMap::new();
        for session in &self.sessions {
            last.insert(&session.path, session.id);
        }
        let mut last: Vec<u32> = last.into_values().collect();
        last.sort_unstable();
        let open = last.split_off(last.len().saturating_sub(KEPT_NOTES));
        let mut spare = self.sessions.len().saturating_sub(KEPT_SESSIONS);
        self.sessions.retain(|s| {
            let keep = s.is_pending() || spare == 0 || open.binary_search(&s.id).is_ok();
            spare = spare.saturating_sub(1);
            if !keep {
                desk.take_away(s.id);
            }
            keep
        });
        self.last_session += 1;
        if self.saves.is_left(path, &saved) {
            self.saves.is_by(path, self.last_session);
        }
        let root = self.root.as_str();
        desk.put(
            self.last_session,
            OnDesk::new(root, path, base, saved.clone()),
        );
        self.sessions.push(Session {
            id: self.last_session,
            path: path.to_string(),
            base,
            common: Some(saved.clone()),
            saved,
            pending: None,
            is_outdated: false,
            has_old_links: false,
        });
        self.sessions.last_mut().expect("just added")
    }

    /// Everything typed, now. Stops at nothing; what fails stays pending.
    pub(super) fn save_all(&mut self, desk: &Desk) {
        self.collect(desk);
        if self.folder.is_none() {
            return;
        }
        // Nobody may look again after this: EnvForIO ends, or the folder goes.
        for path in self.saves.paths() {
            self.check(&path);
        }
        for i in 0..self.sessions.len() {
            if let Err(e) = self.save_session(i, desk) {
                log::warn!("a note could not be saved: {e}");
            }
        }
    }

    /// Adds `text` at the end of a note's file, below what it has. The window
    /// is not asked: it follows, as when another program writes. Returns the
    /// path the text is at.
    pub(super) fn append(&mut self, path: &str, text: &str) -> AppResult<String> {
        let folder = self.folder.as_mut().ok_or_else(no_folder)?;
        let full = inside(&folder.root, path)?;
        let bytes = fs::read(&full).map_err(|e| files::failed(files::Doing::Open, path, &e))?;
        let before = decode(&bytes).ok_or_else(|| AppError::refused("error.notes.saveAsUtf8"))?;
        let both = match before.trim_end() {
            "" => text.to_string(),
            before => format!("{before}\n\n{text}"),
        };
        let old = Old {
            base: Some(version(&bytes)),
            common: Some(&before),
        };
        // By itself: what it holds just now is not looked into.
        let written = write(folder, path, old, &Saves::default(), &both)?;
        if let Some((before, now)) = &written.swapped {
            self.wrote(path, before, now);
        }
        Ok(written.path)
    }

    /// Changes one place in a note that may be open in the window, too, and in
    /// another program: `change` gets the text as it is in the file right
    /// then, with all that is typed, and looks for the place itself. The
    /// window follows, as when another program writes.
    pub(super) fn change(
        &mut self,
        path: &str,
        desk: &Desk,
        change: impl Fn(&str) -> AppResult<String>,
    ) -> AppResult<()> {
        self.collect(desk);
        self.check(path);
        if self.save_pending(path, desk).is_err() {
            return Err(AppError::refused("error.notes.unsaved").with("path", path));
        }
        let folder = self.folder.as_mut().ok_or_else(no_folder)?;
        folder.mend(path)?;
        let full = inside(&folder.root, path)?;
        let fail = |e| files::failed(files::Doing::Save, path, &e);
        for _ in 0..4 {
            let now = files::read_settled(&full).map_err(fail)?;
            let before = decode(&now).ok_or_else(|| AppError::refused("error.notes.saveAsUtf8"))?;
            let mut text = change(&before)?;
            if text == before {
                return Ok(());
            }
            let mut bytes = encode(&now, &text);
            match swap::replace(&full, &now, &bytes, &folder.safety).map_err(fail)? {
                Swapped::Changed => continue, // look for the place again
                Swapped::Done => {}
                Swapped::Displaced(name) => {
                    let other = join(folder_of(path), &name);
                    match take_back(folder, path, &before, &bytes, &other) {
                        Some(both) => {
                            text = decode(&both).unwrap_or(text);
                            bytes = both;
                        }
                        None => folder.tell(NotesNotice::OtherVersion { path: other }),
                    }
                }
            }
            folder.wrote(path, &bytes);
            folder.heard.saved(folder, path, &bytes, Some(&before));
            self.wrote(path, &before, &text);
            for session in self.sessions.iter_mut().filter(|s| s.path == path) {
                session.is_outdated = true;
            }
            return Ok(());
        }
        Err(AppError::refused("error.notes.changing").with("path", path))
    }

    /// Forgets the texts of notes that are deleted, `path` or in it.
    pub(super) fn drop_sessions(&mut self, path: &str, desk: &Desk) {
        self.saves.drop_in(path);
        self.sessions.retain(|s| {
            let keep = !is_within(&s.path, path);
            if !keep {
                desk.discard(s.id);
            }
            keep
        });
        if let Some(folder) = &mut self.folder {
            folder.notices.retain(|notice| match notice {
                NotesNotice::YourVersion { copy: gone, .. }
                | NotesNotice::OtherVersion { path: gone } => !is_within(gone, path),
                NotesNotice::NotRelinked { .. } => true,
            });
        }
    }

    /// Text that did not reach its file last time goes there now, by the
    /// same rules: if the file changed, to a note of its own.
    pub(super) fn recover_drafts(&mut self, app_data: &Path, desk: &Desk) {
        for (file, draft) in Draft::left(app_data, &self.root) {
            log::info!("saving text left from last time");
            let saved = draft.common.clone().unwrap_or_default();
            let session = self.start(desk, &draft.path, draft.base, saved);
            session.common = draft.common.clone();
            let id = session.id;
            desk.recovered(id, file, draft.text, draft.common);
        }
        self.collect(desk);
    }

    pub(super) fn next_save(&self) -> Option<Duration> {
        let saves = self.sessions.iter().filter_map(Session::save_at);
        let first = saves
            .chain(self.saves.next())
            .chain(self.todos.next())
            .min()?;
        Some(first.saturating_duration_since(Instant::now()))
    }
}

impl Session {
    fn opened(&self) -> OpenNote {
        let typed = self.pending.as_ref().map(|p| &p.text);
        OpenNote {
            session: self.id,
            path: self.path.clone(),
            text: typed.unwrap_or(&self.saved).clone(),
        }
    }

    fn save(
        &mut self,
        folder: &mut Folder,
        desk: &Desk,
        saves: &mut Saves,
        todos: &mut TodoLines,
    ) -> AppResult<()> {
        let Some(pending) = &mut self.pending else {
            return Ok(());
        };
        let old = Old {
            base: self.base,
            common: self.common.as_deref(),
        };
        match write(folder, &self.path, old, saves, &pending.text) {
            Ok(written) => {
                if pending.text != self.saved {
                    folder.written = Some(config::Written {
                        path: written.path.clone(),
                        mark: mark(&self.saved, &pending.text),
                    });
                }
                self.saved = self.pending.take().map(|p| p.text).unwrap_or_default();
                self.common = Some(self.saved.clone());
                desk.is_saved(self.id, &written.path, written.version, &self.saved);
                self.base = Some(written.version);
                self.is_outdated = written.has_more || self.has_old_links;
                if written.path != self.path {
                    // The file is theirs, ticks made just now too.
                    saves.forget(&self.path);
                    todos.lost(&self.path);
                }
                if let Some((before, now)) = &written.swapped {
                    // With what was lost, if anything was.
                    if !saves.is_left(&written.path, before) {
                        saves.renew(&written.path, before, now);
                        todos.known(&written.path);
                    } else if !saves.wrote(&written.path, before, now) {
                        todos.known(&written.path);
                    }
                    saves.is_by(&written.path, self.id);
                }
                self.path = written.path;
                Ok(())
            }
            Err(e) => {
                pending.failed = Some((Instant::now(), e.clone()));
                Err(e)
            }
        }
    }

    /// What was saved last was overwritten, and is to be saved again.
    fn is_typed_again(&mut self) {
        let at = Instant::now();
        self.pending = Some(Pending {
            text: self.saved.clone(),
            first: at,
            last: at,
            failed: None,
        });
    }

    /// The file has other links now, by a rename. The window still shows the
    /// old ones, and may be typed in: the desk swaps them in what comes.
    pub(super) fn relinked(
        &mut self,
        desk: &Desk,
        before: u64,
        now: u64,
        text: &str,
        swaps: &[(String, String)],
    ) {
        if self.base != Some(before) {
            return;
        }
        self.base = Some(now);
        self.saved = text.to_string();
        self.common = Some(text.to_string());
        self.is_outdated = true;
        self.has_old_links = true;
        if let Some(pending) = &mut self.pending {
            pending.text = swap_targets(&pending.text, swaps);
        }
        desk.relinked(self.id, now, text, swaps);
    }
}

struct Written {
    path: String,
    version: u64,
    has_more: bool, // than our text: another program's was merged
    /// What the file held, and what it got; None if it was not written.
    swapped: Option<(String, String)>,
}

/// What is known of the file from before.
#[derive(Clone, Copy)]
struct Old<'a> {
    base: Option<u64>,
    common: Option<&'a str>,
}

/// Puts `text` in the note at `path`, together with what another program
/// wrote there meanwhile. If both changed the same place, both are kept: the
/// text goes to a new note beside it.
fn write(
    folder: &mut Folder,
    path: &str,
    old: Old,
    saves: &Saves,
    text: &str,
) -> AppResult<Written> {
    let fail = |e| files::failed(files::Doing::Save, path, &e);
    if !folder.root.is_dir() {
        return Err(AppError::refused("error.notes.unreachable"));
    }
    let full = inside(&folder.root, path)?;
    // Not to be taken for another program's: our own half of a text.
    folder.mend(path)?;
    let done =
        |folder: &mut Folder, path: &str, bytes: &[u8], swapped: Option<(String, String)>| {
            folder.wrote(path, bytes);
            folder.heard.saved(
                folder,
                path,
                bytes,
                swapped.as_ref().map(|(before, _)| before),
            );
            Ok(Written {
                path: path.to_string(),
                version: version(bytes),
                has_more: false,
                swapped,
            })
        };
    // More than once when another program writes again and again.
    for _ in 0..4 {
        let mut now = fs::read(&full);
        if !now.as_ref().is_ok_and(|now| Some(version(now)) == old.base) {
            now = files::read_settled(&full);
        }
        let now = match now {
            Ok(now) => now,
            // Deleted or moved by another program: nothing is in the way.
            Err(e) if e.kind() == ErrorKind::NotFound => {
                if let Some(parent) = full.parent() {
                    fs::create_dir_all(parent).map_err(fail)?;
                }
                match files::write_new(&full, text.as_bytes()) {
                    Ok(()) => return done(folder, path, text.as_bytes(), None),
                    Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
                    Err(e) => return Err(fail(e)),
                }
            }
            Err(e) => return Err(fail(e)),
        };
        let Some(theirs) = decode(&now) else { break };
        if theirs == text {
            return done(folder, path, &now, None);
        }
        let is_known = Some(version(&now)) == old.base;
        let modified = fs::metadata(&full).and_then(|meta| meta.modified()).ok();
        // What the file would hold if they had known of our last saves.
        let both = match saves.foreign(path, &theirs, modified) {
            _ if is_known => theirs.clone(),
            Foreign::Knew => theirs.clone(),
            Foreign::Missed(Some(both)) => both,
            Foreign::Missed(None) | Foreign::Doubt => break,
        };
        let common = old.common.or(is_known.then_some(theirs.as_str()));
        let Some(merged) = common.and_then(|common| merge(common, text, &both)) else {
            break;
        };
        let has_more = merged != text;
        if merged == theirs {
            let mut written = done(folder, path, &now, None)?;
            written.has_more = has_more;
            return Ok(written);
        }
        let bytes = encode(&now, &merged);
        let mut written = match swap::replace(&full, &now, &bytes, &folder.safety).map_err(fail)? {
            Swapped::Changed => continue,
            Swapped::Done => done(folder, path, &bytes, Some((theirs, merged)))?,
            Swapped::Displaced(name) => {
                let other = join(folder_of(path), &name);
                match take_back(folder, path, &theirs, &bytes, &other) {
                    Some(bytes) => {
                        let both = decode(&bytes).unwrap_or_default();
                        let mut written = done(folder, path, &bytes, Some((theirs, both)))?;
                        written.has_more = true;
                        return Ok(written);
                    }
                    None => {
                        folder.tell(NotesNotice::OtherVersion { path: other });
                        done(folder, path, &bytes, Some((theirs, merged)))?
                    }
                }
            }
        };
        written.has_more = has_more;
        return Ok(written);
    }

    let time = Local::now().format("%Y-%m-%d %H.%M").to_string();
    let mut last = None;
    // The second for a name that this drive does not take.
    for name in [note_name(path), "Recovered text"] {
        let at = |name: &str| join(folder_of(path), &format!("{name}.md"));
        let taken = |name: &str| folder.root.join(at(name)).exists();
        let copy = at(&of_version(name, "your", &time, taken));
        match files::write_new(&inside(&folder.root, &copy)?, text.as_bytes()) {
            Ok(()) => {
                folder.tell(NotesNotice::YourVersion {
                    path: path.to_string(),
                    copy: copy.clone(),
                });
                return done(folder, &copy, text.as_bytes(), None);
            }
            Err(e) => last = Some(e),
        }
    }
    Err(fail(last.expect("both were tried")))
}

/// `text` in place of `before`. False when the file holds something else by
/// now.
fn overwrite(
    folder: &mut Folder,
    path: &str,
    old: &[u8],
    before: &str,
    text: &str,
) -> AppResult<bool> {
    let full = inside(&folder.root, path)?;
    let bytes = encode(old, text);
    let swapped = swap::replace(&full, old, &bytes, &folder.safety);
    match swapped.map_err(|e| files::failed(files::Doing::Save, path, &e))? {
        Swapped::Changed => return Ok(false),
        Swapped::Done => {}
        Swapped::Displaced(name) => {
            let other = join(folder_of(path), &name);
            if !goes_back(folder, &full, &bytes, &other)? {
                folder.tell(NotesNotice::OtherVersion { path: other });
            }
            return Ok(false);
        }
    }
    folder.wrote(path, &bytes);
    let before = before.to_string();
    folder.heard.saved(folder, path, &bytes, Some(&before));
    Ok(true)
}

/// Another program wrote in the moment of a swap, and its text went to the
/// note `other`. If it can be merged with the `ours` now in `path`, that note
/// is not needed. Returns what the file holds then.
pub(super) fn take_back(
    folder: &Folder,
    path: &str,
    common: &str,
    ours: &[u8],
    other: &str,
) -> Option<Vec<u8>> {
    let (full, other) = (
        inside(&folder.root, path).ok()?,
        inside(&folder.root, other).ok()?,
    );
    let theirs = decode(&fs::read(&other).ok()?)?;
    let merged = merge(common, &decode(ours)?, &theirs)?;
    let bytes = encode(ours, &merged);
    match swap::replace(&full, ours, &bytes, &folder.safety) {
        Ok(Swapped::Done) => {
            let _ = fs::remove_file(other); // all of it is in the note
            Some(bytes)
        }
        _ => None,
    }
}
