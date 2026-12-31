//! A rename or move, and after it the links to what moved and the paths in
//! it (`domain::notes::moves` says which).
//!
//! What is to be done is put on record first, so that a crash in the middle
//! leaves no links behind: the next start finishes it. A note whose links
//! cannot be updated, or where it is not certain what is a link, stays as it
//! is and is named to the user.

use std::fs;
use std::mem;
use std::path::Path;
use std::thread;

use super::arrange::known;
use super::desk::Desk;
use super::editing::take_back;
use super::files::{self, inside};
use super::folder::{Body, Folder};
use super::heard::Event;
use super::record::MoveRecord;
use super::saving::{self, To};
use super::swap::{self, Swapped};
use super::watch::Ours;
use super::{no_folder, State};
use crate::domain::notes::links::find;
use crate::domain::notes::moves::{relink, swap_targets, Move};
use crate::domain::notes::places::{escaped, Places};
use crate::domain::notes::text::{decode, encode, version};
use crate::domain::notes::{file_name, folder_of, is_within, join, note_name};
use crate::entity::note::{MovedNote, NotesNotice};
use crate::errors::{AppError, AppResult};

const WRITERS: usize = 16;
const MOST_NAMES: usize = 500; // looked for in files that are not text

#[cfg(test)]
static DIED: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

/// A note to update.
pub(super) struct Update {
    pub path: String, // now
    pub before: u64,  // the version `text` was made from
    pub text: String,
    pub swaps: Vec<(String, String)>,
}

/// How that went; `now` is None when it could not be done.
struct Updated {
    update: Update,
    now: Option<u64>,
    /// What the file held and what we put there; None if it needed nothing
    /// after all.
    texts: Option<(String, String)>,
    displaced: Option<String>,
}

impl State {
    /// The rename itself, then the links. If the rename fails, nothing has
    /// changed.
    pub(super) fn move_note(
        &mut self,
        from: &str,
        to: String,
        app_data: &Path,
        desk: &Desk,
    ) -> AppResult<MovedNote> {
        let folder = self.folder.as_ref().ok_or_else(no_folder)?;
        known(folder, from)?;
        // Its text would go to the old path.
        let mut sessions = self.sessions.iter();
        if let Some(s) = sessions.find(|s| s.is_pending() && is_within(&s.path, from)) {
            return Err(AppError::refused("error.notes.unsaved").with("path", &s.path));
        }
        if folder.is_broken(from) {
            return Err(AppError::refused("error.notes.saving").with("path", from));
        }
        let mut result = MovedNote {
            path: to.clone(),
            relinked: 0,
            not_relinked: Vec::new(),
        };
        if from == to {
            return Ok(result);
        }
        let moved = Move {
            from: from.to_string(),
            to,
        };
        let (before, after) = (
            inside(&folder.root, from)?,
            inside(&folder.root, &moved.to)?,
        );

        let new = places_after(&moved, folder.notes.keys(), folder.files.iter());
        let (mut updates, mut to_update) = (Vec::new(), Vec::new());
        let unread = MayMention::new(folder, &moved);
        for (path, entry) in &folder.notes {
            let here = moved.apply(path);
            let Some(body) = &entry.body else {
                if unread.is_in(folder, path) {
                    result.not_relinked.push(here);
                }
                continue;
            };
            let found = body.found();
            let relinked = relink(&moved, folder.places(), &new, path, &body.text, &found);
            if relinked.is_unsure {
                result.not_relinked.push(here.clone());
            }
            if let Some(text) = relinked.text {
                to_update.push(path.clone());
                updates.push(Update {
                    path: here,
                    before: body.version,
                    text,
                    swaps: relinked.swaps,
                });
            }
        }

        if !updates.is_empty() {
            let record = MoveRecord {
                root: folder.shown.clone(),
                from: moved.from.clone(),
                to: moved.to.clone(),
                notes: folder.notes.keys().cloned().collect(),
                files: folder.files.iter().cloned().collect(),
                to_update,
            };
            record.save(app_data).map_err(|e| {
                AppError::refused("error.file.rename")
                    .with("path", from)
                    .with("why", &e)
            })?;
        }
        if let Err(e) = files::rename_new(&before, &after) {
            MoveRecord::forget(app_data, &folder.shown);
            return Err(files::failed(files::Doing::Rename, from, &e));
        }
        let (from, to) = (moved.from.clone(), moved.to.clone());
        folder.heard.put(folder, Event::Moved { from, to });
        if let Some(folder) = &mut self.folder {
            folder.move_notices(|path| moved.apply(path));
        }
        for session in &mut self.sessions {
            let path = moved.apply(&session.path);
            if path != session.path {
                desk.moved(session.id, &path);
                session.path = path;
            }
        }
        let watched = mem::take(&mut self.watched).into_iter();
        let watched = watched.map(|(path, watch)| (moved.apply(&path), watch));
        self.watched = watched.collect();
        self.todos.moved(moved);
        let (count, failed) = self.update_links(updates, desk);
        #[cfg(test)]
        if self.folder.as_ref().is_some_and(|f| f.dies_after.is_some()) {
            return Ok(result);
        }
        MoveRecord::forget(app_data, &self.root);
        result.relinked = u32::try_from(count).unwrap_or(u32::MAX);
        result.not_relinked.extend(failed);
        result.not_relinked.sort();
        result.not_relinked.dedup();
        Ok(result)
    }

    /// Goes on with a rename that a crash cut short, if there is one.
    pub(super) fn finish_move(&mut self, app_data: &Path, desk: &Desk) {
        let Some(record) = MoveRecord::left(app_data, &self.root) else {
            return;
        };
        let Some(folder) = &self.folder else { return };
        let is_there = |path: &str| inside(&folder.root, path).is_ok_and(|full| full.exists());
        let moved = Move {
            from: record.from,
            to: record.to,
        };
        // Not even begun. (With a change of case only, both seem to be there.)
        let is_case = moved.from.to_lowercase() == moved.to.to_lowercase();
        if !is_there(&moved.to) || (is_there(&moved.from) && !is_case) {
            MoveRecord::forget(app_data, &self.root);
            return;
        }
        log::info!("finishing a rename that was cut short");
        let old = Places::new(record.notes.iter(), record.files.iter());
        let new = places_after(&moved, record.notes.iter(), record.files.iter());
        let (mut updates, mut failed) = (Vec::new(), Vec::new());
        for path in &record.to_update {
            let here = moved.apply(path);
            let read = inside(&folder.root, &here).map(fs::read);
            let bytes = match read {
                Ok(Ok(bytes)) => bytes,
                Ok(Err(e)) if e.kind() == std::io::ErrorKind::NotFound => continue,
                _ => {
                    failed.push(here);
                    continue;
                }
            };
            let text = decode(&bytes).unwrap_or_default();
            let relinked = relink(&moved, &old, &new, path, &text, &find(&text));
            match relinked.text {
                None => {} // done before the crash
                // Also when it was changed since: its links still lead nowhere.
                Some(text) => updates.push(Update {
                    path: here,
                    before: version(&bytes),
                    text,
                    swaps: relinked.swaps,
                }),
            }
        }
        failed.extend(self.update_links(updates, desk).1);
        MoveRecord::forget(app_data, &self.root);
        let Some(folder) = &mut self.folder else {
            return;
        };
        if !failed.is_empty() {
            folder.tell(NotesNotice::NotRelinked {
                name: note_name(&moved.to).to_string(),
                notes: failed,
            });
        }
    }

    /// Writes them, and tells the sessions of the open ones. Returns how many
    /// were changed, and those that could not be written.
    pub(super) fn update_links(
        &mut self,
        updates: Vec<Update>,
        desk: &Desk,
    ) -> (usize, Vec<String>) {
        let Some(folder) = &mut self.folder else {
            return (0, Vec::new());
        };
        let (mut count, mut failed) = (0, Vec::new());
        for done in write_all(folder, updates) {
            let Updated {
                update,
                now,
                texts,
                displaced,
            } = done;
            count += usize::from(texts.is_some());
            if let (Some(path), Some(folder)) = (displaced, &mut self.folder) {
                folder.tell(NotesNotice::OtherVersion { path });
            }
            let Some(now) = now else {
                failed.push(update.path);
                continue;
            };
            if let Some((before, text)) = &texts {
                self.wrote(&update.path, before, text, Ours::Mark);
            }
            for session in self.sessions.iter_mut().filter(|s| s.path == update.path) {
                session.relinked(desk, update.before, now, &update.text, &update.swaps);
            }
        }
        (count, failed)
    }
}

impl Body {
    pub(super) fn found(&self) -> crate::domain::notes::links::Found {
        crate::domain::notes::links::Found {
            links: self.links.clone(),
            unsure: self.unsure.clone(),
        }
    }
}

fn places_after<'a>(
    moved: &Move,
    notes: impl Iterator<Item = &'a String>,
    files: impl Iterator<Item = &'a String>,
) -> Places {
    let notes: Vec<String> = notes.map(|path| moved.apply(path)).collect();
    let files: Vec<String> = files.map(|path| moved.apply(path)).collect();
    Places::new(notes.iter(), files.iter())
}

/// Side by side: each waits for the disk, and a well-known note can have
/// links in thousands of others.
fn write_all(folder: &Folder, updates: Vec<Update>) -> Vec<Updated> {
    let share = updates.len().div_ceil(WRITERS).max(1);
    let mut updates = updates.into_iter();
    let mut shares = Vec::new();
    loop {
        let some: Vec<Update> = updates.by_ref().take(share).collect();
        if some.is_empty() {
            break;
        }
        shares.push(some);
    }
    let write = &|update: Update| {
        let (now, texts, displaced) = rewrite(folder, &update).unwrap_or_else(|e| {
            log::warn!("links in a note could not be updated: {e}");
            (None, None, None)
        });
        Updated {
            update,
            now,
            texts,
            displaced,
        }
    };
    thread::scope(|scope| {
        let writers: Vec<_> = shares
            .into_iter()
            .map(|some| scope.spawn(move || some.into_iter().map(write).collect::<Vec<_>>()))
            .collect();
        let done = writers.into_iter().map(|w| w.join().unwrap_or_default());
        done.flatten().collect()
    })
}

/// The version there now, the texts if that is by us, and the note that holds
/// what another program wrote.
type Rewritten = (Option<u64>, Option<(String, String)>, Option<String>);

fn rewrite(folder: &Folder, update: &Update) -> AppResult<Rewritten> {
    #[cfg(test)]
    if folder
        .dies_after
        .is_some_and(|n| DIED.fetch_add(1, std::sync::atomic::Ordering::SeqCst) >= n)
    {
        return Ok((None, None, None)); // the program is gone: nothing more happens
    }
    let path = &update.path;
    let fail = |e| files::failed(files::Doing::Relink, path, &e);
    let full = inside(&folder.root, path)?;
    saving::mend(&folder.safety, &full, To::Old).map_err(fail)?;
    for _ in 0..4 {
        let mut now = fs::read(&full).map_err(fail)?;
        let mut text = update.text.clone();
        if version(&now) != update.before {
            // Saved by another program meanwhile, still with the old links.
            now = files::read_settled(&full).map_err(fail)?;
            let theirs = decode(&now).unwrap_or_default();
            text = swap_targets(&theirs, &update.swaps);
            if text == theirs {
                return Ok((Some(version(&now)), None, None));
            }
        }
        let bytes = encode(&now, &text);
        match swap::replace(&full, &now, &bytes, &folder.safety).map_err(fail)? {
            Swapped::Changed => {}
            Swapped::Done => {
                let before = decode(&now).unwrap_or_default();
                return Ok((Some(version(&bytes)), Some((before, text)), None));
            }
            Swapped::Displaced(name) => {
                let other = join(folder_of(path), &name);
                let before = decode(&now).unwrap_or_default();
                return Ok(match take_back(folder, path, &before, &bytes, &other) {
                    Some(bytes) => {
                        let both = decode(&bytes).unwrap_or_default();
                        (Some(version(&bytes)), Some((before, both)), None)
                    }
                    None => (Some(version(&bytes)), Some((before, text)), Some(other)),
                });
            }
        }
    }
    Err(AppError::refused("error.notes.changing").with("path", path))
}

// ---------------------------------------------------------------------------
// Notes whose text is not known

/// Whether a file that is not UTF-8, is very large or cannot be read has
/// the old name in it, and so maybe a link.
struct MayMention<'a> {
    moved: &'a Move,
    needles: Vec<Vec<u8>>,
    any: Option<regex::bytes::Regex>,
    is_ascii: bool,
}

impl<'a> MayMention<'a> {
    fn new(folder: &Folder, moved: &'a Move) -> Self {
        let notes = folder.notes.keys().filter(|p| is_within(p, &moved.from));
        let mut names: Vec<&str> = notes.map(|path| note_name(path)).collect();
        names.push(note_name(file_name(&moved.from)));
        let mut patterns = Vec::new();
        let mut needles = Vec::new();
        for name in &names {
            patterns.push(regex::escape(name));
            patterns.push(regex::escape(&escaped(name)));
            let wide = name.encode_utf16();
            needles.push(wide.clone().flat_map(u16::to_le_bytes).collect());
            needles.push(wide.flat_map(u16::to_be_bytes).collect());
        }
        let pattern = format!("(?i){}", patterns.join("|"));
        Self {
            moved,
            needles,
            any: regex::bytes::Regex::new(&pattern)
                .ok()
                .filter(|_| names.len() <= MOST_NAMES),
            is_ascii: names.iter().all(|name| name.is_ascii()),
        }
    }

    fn is_in(&self, folder: &Folder, path: &str) -> bool {
        let read = inside(&folder.root, path).ok().map(fs::read);
        let (Some(Ok(bytes)), Some(any)) = (read, &self.any) else {
            return true; // who knows
        };
        // The paths in a note that goes to another folder change too.
        let goes = folder_of(&self.moved.apply(path)) != folder_of(path);
        let has = |needle: &[u8]| bytes.windows(needle.len()).any(|part| part == needle);
        (goes && has(b"](")) // a path in it
            || any.is_match(&bytes)
            // UTF-16 has zeros in it, other text has not.
            || (bytes.contains(&0) && self.needles.iter().any(|needle| has(needle)))
            // In an encoding we do not know, "论文" can be any bytes.
            || (!self.is_ascii && decode(&bytes).is_none() && has(b"[["))
    }
}
