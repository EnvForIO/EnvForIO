//! One to-do of a note changed from outside the editor: ticked in My Day, given
//! another day, or put back by Undo.
//!
//! The file may hold another text than the one the window has read, be open
//! with typed text that is not saved, or be written by another program at
//! this very moment. So, like every other save:
//! - what was typed goes to the file first
//! - the line is found again in what the file holds now (`todos::locate`),
//!   and only a line that still says the same is changed. For any other the
//!   caller learns what became of it, and nothing is written
//! - `swap::replace` writes only over the text the line was found in; when
//!   another program was faster, the line is looked for once more. Nothing is
//!   merged here, so there is never a second note
//! - a program that looked at the file before and writes after it does not
//!   know of the change. It is noticed a moment later (`LineSave`)

use std::fs;
use std::io::ErrorKind;
use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime};

use chrono::NaiveDate;

use super::desk::Desk;

use super::files::{self, inside};
use super::folder::{Body, Folder};
use super::last_save::RACE;
use super::swap::{self, Swapped};
use super::{no_folder, News, Notes, State};
use crate::domain::notes::moves::Move;
use crate::domain::notes::templates::is_template;
use crate::domain::notes::text::{decode, encode, version};
use crate::domain::notes::todos::{self, locate, locate_words, Found, Said, Todo};
use crate::domain::notes::{folder_of, join, note_name};
use crate::entity::note::NotesNotice;
use crate::errors::{AppError, AppResult};

const TRIES: usize = 12; // while another program writes again and again
const KEPT_TEXTS: usize = 1000; // that a window may still show lines of
const KEPT_MOVES: usize = 200;
const LOOK_AGAIN_AFTER: Duration = Duration::from_millis(1700); // RACE and a bit
const MOST_REPEATS: u32 = 3;

/// A to-do as the window has it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct At {
    pub path: String,
    pub version: u64, // of the text it was read in
    pub line: usize,
    pub said: Said,
}

/// A change that was made, and all that is needed to take it back.
#[derive(Debug, Clone)]
pub struct LineEdit {
    root: String, // the notes folder
    pub path: String,
    after: Arc<Body>, // the whole text it left
    line: usize,      // in that
    pub was: Said,
    pub now: Said,
}

pub enum LineChange {
    Done(LineEdit),
    /// Another program has changed it. This is what it says now.
    Reworded(String, Arc<Body>, Todo),
    /// It was ticked, or unticked, there already.
    Already,
    Gone,
}

/// What this file keeps in `State`.
#[derive(Default)]
pub(super) struct TodoLines {
    /// The texts whose to-dos were given to a window, oldest first.
    seen: Vec<(String, Arc<Body>)>,
    saves: Vec<LineSave>,
    /// Ticked here, and the day it was: shown as done until then.
    ticked: Vec<(NaiveDate, String, Said)>,
    /// Notes and folders that got another path, for Undo.
    moves: Vec<Move>,
}

/// Lines of a file that were changed a moment ago. VS Code looks at a file,
/// empties it and writes it: a change that falls in between is overwritten
/// without a trace. The same is watched after a save (`last_save.rs`).
struct LineSave {
    path: String,
    changes: Vec<(usize, Said, Said)>, // the line, what it said and says
    due: Instant,                      // for a look whether they are there
    is_lost: bool,
    repeats: u32,
}

impl TodoLines {
    /// When a file has to be looked at again.
    pub fn next(&self) -> Option<Instant> {
        let due = self.saves.iter().map(|save| save.due);
        due.min()
    }

    pub fn moved(&mut self, moved: Move) {
        for (_, path, _) in &mut self.ticked {
            *path = moved.apply(path);
        }
        for save in &mut self.saves {
            save.path = moved.apply(&save.path);
        }
        self.moves.push(moved);
        if self.moves.len() > KEPT_MOVES {
            self.moves.remove(0);
        }
    }

    /// Another program knew of the changes until now: they are there for good.
    pub fn known(&mut self, path: &str) {
        self.saves.retain(|save| save.path != path || save.is_lost);
    }

    /// The file is another program's, and what we changed in it is not there.
    pub fn lost(&mut self, path: &str) {
        for save in self.saves.iter_mut().filter(|save| save.path == path) {
            save.is_lost = true;
            save.due = Instant::now();
        }
    }

    /// Another folder is in use.
    pub fn clear(&mut self) {
        *self = Self::default();
    }

    fn see(&mut self, path: &str, body: &Arc<Body>) {
        let is_it = |(p, b): &(String, Arc<Body>)| p == path && b.version == body.version;
        self.seen.retain(|one| !is_it(one));
        self.seen.push((path.to_string(), body.clone()));
        let spare = self.seen.len().saturating_sub(KEPT_TEXTS);
        self.seen.drain(..spare);
    }

    fn seen(&self, path: &str, version: u64) -> Option<Arc<Body>> {
        let mut seen = self.seen.iter();
        let found = seen.find(|(p, body)| p == path && body.version == version);
        found.map(|(_, body)| body.clone())
    }

    /// For the list of what was done today.
    fn turned(&mut self, today: NaiveDate, path: &str, was: &Said, now: &Said) {
        if was.is_done == now.is_done {
            return;
        }
        self.ticked.retain(|(day, _, _)| *day == today);
        let is_it = |(_, p, said): &(NaiveDate, String, Said)| p == path && said.words == was.words;
        match now.is_done {
            true => self.ticked.push((today, path.to_string(), now.clone())),
            false => {
                if let Some(at) = self.ticked.iter().rposition(is_it) {
                    self.ticked.remove(at);
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------

/// The to-dos of one note that a window is given.
pub struct Listed {
    pub path: String,
    pub body: Arc<Body>,
    pub todos: Vec<Todo>,
}

impl Notes {
    /// The open to-dos whose day `is_wanted`, by note, from memory.
    pub fn planned(&self, is_wanted: impl Fn(&todos::Day) -> bool) -> Vec<Listed> {
        let state = self.state();
        let Some(folder) = &state.folder else {
            return Vec::new();
        };
        let mut listed = Vec::new();
        for (path, entry) in &folder.notes {
            let Some(body) = entry.body.as_ref().filter(|body| !body.todos.is_empty()) else {
                continue;
            };
            if is_template(path) {
                continue;
            }
            let wanted = body.todos.iter();
            let wanted = wanted.filter(|todo| todo.day.as_ref().is_some_and(&is_wanted));
            let todos: Vec<Todo> = wanted.cloned().collect();
            if !todos.is_empty() {
                listed.push(Listed {
                    path: path.clone(),
                    body: body.clone(),
                    todos,
                });
            }
        }
        listed
    }

    /// Those ticked here `today` that still are.
    pub fn ticked(&self, today: NaiveDate) -> Vec<Listed> {
        let state = self.state();
        let Some(folder) = &state.folder else {
            return Vec::new();
        };
        let of_today = state
            .todos
            .ticked
            .iter()
            .filter(|(day, _, _)| *day == today);
        let listed = of_today.filter_map(|(_, path, said)| {
            let body = folder.notes.get(path)?.body.as_ref()?;
            let mut todos = todos::find(&body.text);
            todos.retain(|todo| todo.said(&body.text) == *said);
            todos.truncate(1);
            (!todos.is_empty()).then(|| Listed {
                path: path.clone(),
                body: body.clone(),
                todos,
            })
        });
        listed.collect()
    }

    /// The window is given lines of these texts, and may ask to change them.
    pub fn show_lines<'a>(&self, texts: impl Iterator<Item = (&'a str, &'a Arc<Body>)>) {
        let mut state = self.state();
        texts.for_each(|(path, body)| state.todos.see(path, body));
    }

    /// Makes a to-do say what `to` gives for its words.
    pub fn change_todo(
        &self,
        at: &At,
        today: NaiveDate,
        to: impl Fn(&Said) -> Said,
    ) -> AppResult<LineChange> {
        self.on_line(|state| {
            let old = state.todos.seen(&at.path, at.version);
            let old = old.as_ref().map(|body| body.text.as_str());
            let path = state.path_now(&at.path);
            state.change_line(&self.desk, &path, (old, at.line), &at.said, today, &to)
        })
    }

    /// Takes a change back. Returns the opposite, for Redo.
    pub fn put_back(&self, edit: &LineEdit, today: NaiveDate) -> AppResult<LineEdit> {
        let changed = self.on_line(|state| {
            if state.root != edit.root {
                return Err(AppError::refused("error.noteTodo.otherFolder"));
            }
            let path = state.path_now(&edit.path);
            let old = (Some(edit.after.text.as_str()), edit.line);
            let to = |_: &Said| edit.was.clone();
            state.change_line(&self.desk, &path, old, &edit.now, today, &to)
        })?;
        match changed {
            LineChange::Done(back) => Ok(back),
            _ => {
                Err(AppError::refused("error.noteTodo.changed").with("note", note_name(&edit.path)))
            }
        }
    }

    /// The text up to the end of a to-do's line, as short as it can be to be
    /// found again, and whether that is still the line that was asked for.
    pub fn mark_of_todo(&self, at: &At) -> AppResult<(String, Option<String>)> {
        let state = self.state();
        let path = state.path_now(&at.path);
        let folder = state.open_folder()?;
        let body = folder.notes.get(&path).and_then(|e| e.body.as_ref());
        let body = body.ok_or_else(|| AppError::refused("error.notes.gone").with("path", &path))?;
        let found = match state.todos.seen(&at.path, at.version) {
            Some(old) => locate(&old.text, at.line, &at.said, &body.text),
            None => locate_words(&at.said, at.line, &body.text),
        };
        Ok(match found {
            Found::Same(todo) | Found::Turned(todo) | Found::Reworded(todo) => {
                (path, Some(mark(&body.text, todo.words.end)))
            }
            Found::Gone => (path, None),
        })
    }

    /// `[[...]]` around it leads to the note at `path`.
    pub fn wiki_to(&self, path: &str) -> Option<String> {
        let state = self.state();
        Some(state.folder.as_ref()?.places().wiki_to("", path))
    }

    fn on_line<T>(&self, work: impl FnOnce(&mut State) -> AppResult<T>) -> AppResult<T> {
        let mut state = self.state();
        let result = work(&mut state);
        // Whatever it found that was not known: the lists show it soon.
        state.look_at = Instant::now();
        state.remember(&self.app_data);
        drop(state);
        self.wake.give();
        (self.tell)(News::Changed);
        result
    }

    /// As if a while had passed since the last change of a line.
    #[cfg(test)]
    pub(super) fn look_at_lines(&self) {
        self.state()
            .look_at_lines(&self.desk, Instant::now() + Duration::from_secs(60));
    }
}

/// `editor/last-place.ts` looks for the last place that has the mark.
fn mark(text: &str, end: usize) -> String {
    let mut start = end;
    loop {
        start = text[..start.saturating_sub(1).min(start)]
            .rfind('\n')
            .map_or(0, |at| at + 1);
        let mark = &text[start..end];
        if start == 0 || text.rfind(mark) == Some(start) {
            return mark.to_string();
        }
    }
}

// ---------------------------------------------------------------------------

/// A line that is found, and the file it is in.
struct Hold<'a> {
    path: &'a str,
    bytes: &'a [u8],
    text: &'a str,
}

/// What a file held and holds.
struct Put {
    before: String,
    body: Arc<Body>,
}

impl State {
    /// Where the note is that was at `path`, if it moved since.
    fn path_now(&self, path: &str) -> String {
        let is_there = |path: &str| {
            let folder = self.folder.as_ref();
            folder.is_some_and(|folder| folder.notes.contains_key(path))
        };
        let mut now = path.to_string();
        for moved in &self.todos.moves {
            if is_there(&now) {
                break;
            }
            now = moved.apply(&now);
        }
        now
    }

    fn change_line(
        &mut self,
        desk: &Desk,
        path: &str,
        (old, line): (Option<&str>, usize),
        said: &Said,
        today: NaiveDate,
        to: &dyn Fn(&Said) -> Said,
    ) -> AppResult<LineChange> {
        self.save_typed(desk, path)?;
        self.check_lines(path);
        let folder = self.folder.as_mut().ok_or_else(no_folder)?;
        if !folder.root.is_dir() {
            return Err(AppError::refused("error.notes.unreachable"));
        }
        let full = inside(&folder.root, path)?;
        let fail = |e| files::failed(files::Doing::Save, path, &e);
        let mut is_settled = false;
        for _ in 0..TRIES {
            folder.mend(path)?;
            let read = match is_settled {
                true => files::read_settled(&full),
                false => fs::read(&full),
            };
            let bytes = match read {
                Ok(bytes) => bytes,
                Err(e) if !is_settled && files::is_passing(&e) => {
                    is_settled = true;
                    continue;
                }
                Err(e) if e.kind() == ErrorKind::NotFound => return Ok(LineChange::Gone),
                Err(e) => return Err(fail(e)),
            };
            let text = decode(&bytes);
            let text = text.ok_or_else(|| AppError::refused("error.notes.saveAsUtf8"))?;
            let found = match old {
                Some(old) => locate(old, line, said, &text),
                None => locate_words(said, line, &text),
            };
            let todo = match found {
                Found::Same(todo) => todo,
                // Maybe only half of what another program is writing.
                _ if !is_settled => {
                    is_settled = true;
                    continue;
                }
                _ if text.is_empty() && old.is_some_and(|old| !old.is_empty()) && is_new(&full) => {
                    continue;
                }
                Found::Turned(_) => return Ok(LineChange::Already),
                Found::Reworded(todo) => {
                    let Some(body) = Body::new(&bytes).map(Arc::new) else {
                        return Ok(LineChange::Gone);
                    };
                    self.todos.see(path, &body);
                    return Ok(LineChange::Reworded(path.to_string(), body, todo));
                }
                Found::Gone => return Ok(LineChange::Gone),
            };
            let was = todo.said(&text);
            let now = to(&was);
            let hold = Hold {
                path,
                bytes: &bytes,
                text: &text,
            };
            let Some(put) = put(folder, &hold, &todo, &now)? else {
                is_settled = false;
                continue;
            };
            let line = match locate_words(&now, todo.line, &put.body.text) {
                Found::Same(todo) => todo.line,
                _ => todo.line,
            };
            self.line_saved(path, &put, (line, was.clone(), now.clone()), 0);
            self.todos.turned(today, path, &was, &now);
            return Ok(LineChange::Done(LineEdit {
                root: self.root.clone(),
                path: path.to_string(),
                after: put.body,
                line,
                was,
                now,
            }));
        }
        Err(AppError::refused("error.notes.changing").with("path", path))
    }

    /// What the window has more than the file goes there first. While that
    /// fails, nothing else may be written either.
    fn save_typed(&mut self, desk: &Desk, path: &str) -> AppResult<()> {
        self.collect(desk);
        self.check(path);
        self.save_pending(path, desk)
    }

    /// Before the next line of a note: the last ones, if they were lost.
    fn check_lines(&mut self, path: &str) {
        let mut saves = self.todos.saves.iter();
        let Some(at) = saves.position(|save| save.path == path && save.is_lost) else {
            return;
        };
        let save = self.todos.saves.swap_remove(at);
        if let Err(e) = self.repeat(&save) {
            log::warn!("a line of a note could not be changed again: {e}");
        }
    }

    fn line_saved(&mut self, path: &str, put: &Put, change: (usize, Said, Said), repeats: u32) {
        self.wrote(path, &put.before, &put.body.text);
        let due = Instant::now() + LOOK_AGAIN_AFTER;
        let saves = &mut self.todos.saves;
        match saves.iter_mut().find(|save| save.path == path) {
            Some(save) => {
                save.changes.push(change);
                save.due = due;
            }
            None => saves.push(LineSave {
                path: path.to_string(),
                changes: vec![change],
                due,
                is_lost: false,
                repeats,
            }),
        }
    }

    /// Whether the last changes are there. A program that did not know of them
    /// and changed the same place has the file now: then they are made again,
    /// where the lines still say the same as before.
    pub(super) fn look_at_lines(&mut self, desk: &Desk, now: Instant) -> bool {
        let is_due = |save: &&LineSave| save.due <= now;
        let due: Vec<String> = self
            .todos
            .saves
            .iter()
            .filter(is_due)
            .map(|save| save.path.clone())
            .collect();
        let mut repeated = false;
        for path in due {
            if self.save_typed(desk, &path).is_err() {
                let mut saves = self.todos.saves.iter_mut();
                if let Some(save) = saves.find(|save| save.path == path) {
                    save.due = Instant::now() + LOOK_AGAIN_AFTER; // held just now
                }
                continue;
            }
            let Some(at) = self.todos.saves.iter().position(|save| save.path == path) else {
                continue;
            };
            let save = self.todos.saves.swap_remove(at);
            if save.is_lost {
                match self.repeat(&save) {
                    Ok(done) => repeated |= done,
                    Err(e) => log::warn!("a line of a note could not be changed again: {e}"),
                }
            }
        }
        repeated
    }

    fn repeat(&mut self, save: &LineSave) -> AppResult<bool> {
        let mut repeated = false;
        if save.repeats >= MOST_REPEATS {
            return Ok(false);
        }
        for (line, was, now) in &save.changes {
            // Again when the file changes between the two steps.
            for _ in 0..TRIES {
                let folder = self.folder.as_mut().ok_or_else(no_folder)?;
                let full = inside(&folder.root, &save.path)?;
                let Ok(bytes) = files::read_settled(&full) else {
                    return Ok(repeated); // gone
                };
                let Some(text) = decode(&bytes) else {
                    return Ok(repeated);
                };
                let Found::Same(todo) = locate_words(was, *line, &text) else {
                    break; // it says something else now: that is meant
                };
                let hold = Hold {
                    path: &save.path,
                    bytes: &bytes,
                    text: &text,
                };
                let Some(put) = put(folder, &hold, &todo, now)? else {
                    continue;
                };
                log::info!("a change of a line was overwritten, making it again");
                repeated = true;
                let change = (todo.line, was.clone(), now.clone());
                self.line_saved(&save.path, &put, change, save.repeats + 1);
                break;
            }
        }
        Ok(repeated)
    }
}

fn is_new(path: &Path) -> bool {
    let modified = fs::metadata(path).and_then(|meta| meta.modified());
    let age = modified.ok().and_then(|at: SystemTime| at.elapsed().ok());
    age.is_none_or(|age| age < RACE)
}

/// Puts the text of the note `other` in place of our `written`.
pub(super) fn goes_back(
    folder: &Folder,
    full: &Path,
    written: &[u8],
    other: &str,
) -> AppResult<bool> {
    let other = inside(&folder.root, other)?;
    let Ok(theirs) = fs::read(&other) else {
        return Ok(false);
    };
    let is_back = swap::replace(full, written, &theirs, &folder.safety);
    let is_back = is_back.is_ok_and(|swapped| swapped == Swapped::Done);
    if is_back {
        let _ = fs::remove_file(other); // all of it is in the note
    }
    Ok(is_back)
}

/// Writes the line. None when the file holds something else by now.
fn put(folder: &mut Folder, hold: &Hold, todo: &Todo, now: &Said) -> AppResult<Option<Put>> {
    let Hold { path, bytes, text } = hold;
    let full = inside(&folder.root, path)?;
    let fail = |e| files::failed(files::Doing::Save, path, &e);
    let written = encode(bytes, &todo.saying(text, now));
    match swap::replace(&full, bytes, &written, &folder.safety).map_err(fail)? {
        Swapped::Changed => return Ok(None),
        Swapped::Done => {}
        // Not on Windows. The text of another program came in the last
        // moment and is in a note of its own: back into this one.
        // It goes back as it is, and the line is looked for in that.
        Swapped::Displaced(name) => {
            let other = join(folder_of(path), &name);
            if !goes_back(folder, &full, &written, &other)? {
                folder.tell(NotesNotice::OtherVersion { path: other });
            }
            return Ok(None);
        }
    }
    folder.wrote(path, &written);
    folder
        .heard
        .saved(folder, path, &written, Some(&text.to_string()));
    let known = folder.notes.get(*path).and_then(|e| e.body.clone());
    let body = known.filter(|body| body.version == version(&written));
    let body = match body {
        Some(body) => body,
        None => match Body::new(&written) {
            Some(body) => Arc::new(body),
            None => return Err(AppError::fault("a written note is text")),
        },
    };
    Ok(Some(Put {
        before: text.to_string(),
        body,
    }))
}
