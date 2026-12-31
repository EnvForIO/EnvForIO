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

use super::clock;
use super::config::{self, Draft};
use super::desk::{Desk, OnDesk};
use super::files::{self, inside};
use super::folder::{Folder, LARGEST};
use super::swap::{self, Swapped};
use super::todo_line::goes_back;
use super::watch::{Ours, Watch};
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
const TRIES: usize = 8; // while another program writes again and again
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
    pub is_outdated: bool, // the file has something the window does not show yet
    has_old_links: bool,   // the window does, since a rename; see `relinked`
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
        self.state().watched.clear();
    }

    /// Writes the notes whose time has come.
    pub(super) fn save_due(&self, now: Instant) {
        let mut state = self.state();
        state.collect(&self.desk);
        if state.folder.is_none() {
            return;
        }
        let mut saved = state.look_at_watched(now, &self.desk);
        for i in 0..state.sessions.len() {
            if state.sessions[i].save_at().is_some_and(|at| at <= now) {
                if let Err(e) = state.save_session(i, &self.desk) {
                    log::warn!("a note could not be saved, trying again: {e}");
                }
                saved = true;
            }
        }
        state.remember(&self.app_data);
        drop(state);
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
            self.follow(path, desk);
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
            let text = decode(&bytes).unwrap_or_default();
            if self
                .watched
                .get(path)
                .is_none_or(|watch| watch.holds(&text))
            {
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

    /// What is typed in this session goes to its file, over what the file is
    /// known to hold.
    fn save_session(&mut self, i: usize, desk: &Desk) -> AppResult<()> {
        for _ in 0..TRIES {
            if !self.sessions[i].is_pending() {
                return Ok(());
            }
            let path = self.sessions[i].path.clone();
            self.follow(&path, desk);
            // It can have gone to a note of its own just now.
            let session = &mut self.sessions[i];
            let folder = self.folder.as_mut().ok_or_else(no_folder)?;
            let watch = self.watched.get(&session.path);
            let Some((path, swapped)) = session.save(folder, desk, watch)? else {
                continue;
            };
            let id = session.id;
            if let Some((before, now)) = swapped {
                self.wrote(&path, &before, &now, Ours::Typed(id));
            }
            return Ok(());
        }
        let session = &mut self.sessions[i];
        let e = AppError::refused("error.notes.changing").with("path", &session.path);
        session.failed(e.clone());
        Err(e)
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
        self.is_by(path, &saved, self.last_session);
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
        for path in self.watched.keys().cloned().collect::<Vec<_>>() {
            self.follow(&path, desk);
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
        // What it held just now is looked into by `wrote`.
        let written = write(folder, path, old, None, &both)?;
        let written = written.ok_or_else(|| AppError::fault("nothing was in the way"))?;
        if let Some((before, now)) = &written.swapped {
            self.wrote(path, before, now, Ours::Added);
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
        self.follow(path, desk);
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
            self.wrote(path, &before, &text, Ours::Mark);
            for session in self.sessions.iter_mut().filter(|s| s.path == path) {
                session.is_outdated = true;
            }
            return Ok(());
        }
        Err(AppError::refused("error.notes.changing").with("path", path))
    }

    /// Forgets the texts of notes that are deleted, `path` or in it.
    pub(super) fn drop_sessions(&mut self, path: &str, desk: &Desk) {
        self.watched.retain(|note, _| !is_within(note, path));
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
        let first = saves.chain(self.next_look()).min()?;
        Some(first.saturating_duration_since(clock::now()))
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

    /// Returns where the text is now, and what was written over what, if
    /// anything was. None when the file holds something new: that has to be
    /// looked at first (`State::follow`).
    #[allow(clippy::type_complexity)]
    fn save(
        &mut self,
        folder: &mut Folder,
        desk: &Desk,
        watch: Option<&Watch>,
    ) -> AppResult<Option<(String, Option<(String, String)>)>> {
        let Some(pending) = &self.pending else {
            return Ok(Some((self.path.clone(), None)));
        };
        let old = Old {
            base: self.base,
            common: self.common.as_deref(),
        };
        let written = match write(folder, &self.path, old, watch, &pending.text) {
            Ok(Some(written)) => written,
            Ok(None) => return Ok(None),
            Err(e) => {
                self.failed(e.clone());
                return Err(e);
            }
        };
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
        self.path.clone_from(&written.path);
        Ok(Some((written.path, written.swapped)))
    }

    fn failed(&mut self, why: AppError) {
        if let Some(pending) = &mut self.pending {
            pending.failed = Some((clock::now(), why));
        }
    }

    /// Its text is in the note `copy` now, with `text`; what is typed since
    /// goes there too.
    pub(super) fn goes_to(&mut self, copy: &str, base: u64, text: &str, desk: &Desk) {
        self.path = copy.to_string();
        self.base = Some(base);
        self.is_outdated = text != self.saved;
        desk.is_saved(self.id, copy, base, &self.saved);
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
/// text goes to a new note beside it. None when the file is watched and holds
/// something nobody has looked at.
fn write(
    folder: &mut Folder,
    path: &str,
    old: Old,
    watch: Option<&Watch>,
    text: &str,
) -> AppResult<Option<Written>> {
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
            Ok(Some(Written {
                path: path.to_string(),
                version: version(bytes),
                has_more: false,
                swapped,
            }))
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
        if watch.is_some_and(|watch| !watch.holds(&theirs)) {
            return Ok(None);
        }
        if theirs == text {
            return done(folder, path, &now, None);
        }
        let is_known = Some(version(&now)) == old.base;
        let common = old.common.or(is_known.then_some(theirs.as_str()));
        let Some(merged) = common.and_then(|common| merge(common, text, &theirs)) else {
            break;
        };
        let has_more = |written: Option<Written>, has_more| {
            Ok(written.map(|written| Written {
                has_more,
                ..written
            }))
        };
        let is_more = merged != text;
        if merged == theirs {
            return has_more(done(folder, path, &now, None)?, is_more);
        }
        let bytes = encode(&now, &merged);
        let written = match swap::replace(&full, &now, &bytes, &folder.safety).map_err(fail)? {
            Swapped::Changed => continue,
            Swapped::Done => done(folder, path, &bytes, Some((theirs, merged)))?,
            Swapped::Displaced(name) => {
                let other = join(folder_of(path), &name);
                match take_back(folder, path, &theirs, &bytes, &other) {
                    Some(bytes) => {
                        let both = decode(&bytes).unwrap_or_default();
                        let written = done(folder, path, &bytes, Some((theirs, both)))?;
                        return has_more(written, true);
                    }
                    None => {
                        folder.tell(NotesNotice::OtherVersion { path: other });
                        done(folder, path, &bytes, Some((theirs, merged)))?
                    }
                }
            }
        };
        return has_more(written, is_more);
    }
    let copy = write_copy(folder, path, text)?;
    done(folder, &copy, text.as_bytes(), None)
}

/// `text` in a new note beside the one at `path`. The user is told.
pub(super) fn write_copy(folder: &mut Folder, path: &str, text: &str) -> AppResult<String> {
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
                folder.wrote(&copy, text.as_bytes());
                return Ok(copy);
            }
            Err(e) => last = Some(e),
        }
    }
    let last = last.expect("both were tried");
    Err(files::failed(files::Doing::Save, path, &last))
}

/// `text` in place of `before`. False when the file holds something else by
/// now.
pub(super) fn overwrite(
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
