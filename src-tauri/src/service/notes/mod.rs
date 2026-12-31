//! Notes: Markdown files in a folder the user chose. The files are the only
//! copy that counts. What is known about them (`folder.rs`) lives in memory
//! and is read again at each start, so there is nothing in the database, and
//! restoring a backup changes no note.
//!
//! - `files.rs`    paths, listing and new files
//! - `swap.rs`     a new text in place of a file, losing nobody's;
//!   `saving.rs` for a crash in the middle
//! - `folder.rs`   what is in the folder, kept up to date by looking often
//! - `desk.rs`     what is being typed, and its drafts
//! - `editing.rs`  text on its way to a file: saving, conflicts
//! - `last_save.rs` what we wrote just now, and who did not know of it
//! - `arrange.rs`  create, rename, move, delete
//! - `relink.rs`   the links after a rename; `record.rs` for after a crash
//! - `todo_line.rs` one to-do changed from outside the editor
//! - `query.rs`    search, links, suggestions
//! - `sections.rs` links to a heading; `unlinked.rs` notes named without a link
//! - `tagged.rs`  the tags and properties in use, and searching for a tag
//! - `heard.rs`    what happens to the texts, for their history
//! - `graph.rs`    all notes and what they link to, for the graph
//! - `left.rs`     where the user stopped writing
//! - `refs.rs`     links to ideas, papers, projects (reads the database)
//! - `run_refs.rs` links to runs; `mentions.rs` links in the notes kept in the
//!   database
//! - `images.rs`   pasted and shown images
//! - `for_export.rs` files as an exported note writes them
//! - `for_templates.rs` the templates, and the notes about runs and papers
//! - `config.rs`   the folders used, and drafts, in the app data folder
//!
//! Lock order: never hold the database while calling anything here.

mod arrange;
mod config;
mod desk;
mod editing;
mod files;
mod folder;
mod for_export;
mod for_templates;
pub mod graph;
pub mod heard;
mod images;
mod last_save;
mod left;
pub mod mentions;
mod query;
mod record;
pub mod refs;
mod relink;
pub mod run_refs;
mod saving;
mod sections;
mod signal;
mod swap;
mod tagged;
mod todo_line;
mod unlinked;

use std::mem;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use self::config::Config;
use self::desk::Desk;
use self::editing::Session;
use self::folder::Folder;
use self::heard::Heard;
use self::last_save::Saves;
use self::saving::To;
use self::signal::Signal;
use self::todo_line::TodoLines;
use crate::entity::note::{NotesFolder, NotesNotice, NotesState};
use crate::errors::{AppError, AppResult};

pub use self::folder::Body;
pub use self::images::NoteImage;
pub use self::todo_line::{At, LineChange, LineEdit, Listed};

const SAFETY: &str = "note-saves"; // in the app data folder
const SHORTEST_REST: Duration = Duration::from_millis(20);
const LONGEST_REST: Duration = Duration::from_secs(30);

/// What a window has to read again.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum News {
    /// A text was saved, or could not be.
    Saved,
    /// Notes came, went, or were changed by another program.
    Changed,
}

/// Moves a file or folder to the recycle bin; a function so tests need none.
type Recycle = fn(&Path) -> Result<(), String>;

pub struct Notes {
    app_data: PathBuf,
    recycle: Recycle,
    tell: Box<dyn Fn(News) + Send + Sync>,
    state: Mutex<State>,
    pub desk: Desk,
    /// What happened to the texts, for their history.
    pub heard: Arc<Heard>,
    wake: Signal,
}

struct State {
    heard: Arc<Heard>,
    config: Config,
    root: String, // of `folder`, as people write it
    folder: Option<Folder>,
    problem: Option<AppError>, // why there is no folder, or it cannot be read
    sessions: Vec<Session>,
    last_session: u32,
    page_open: bool,
    saves: Saves,
    todos: TodoLines,
    look_at: Instant, // when to look at the folder again
}

pub fn recycle(path: &Path) -> Result<(), String> {
    // Never deletes for good: where there is no recycle bin, it fails.
    trash::delete(path).map_err(|e| e.to_string())
}

impl Notes {
    /// Knows the folder of last time but does not open it yet: that may be a
    /// slow drive, and the window should not wait for it. `work` does it.
    pub fn new(
        app_data: PathBuf,
        recycle: Recycle,
        tell: impl Fn(News) + Send + Sync + 'static,
    ) -> Self {
        let heard = Arc::new(Heard::default());
        let state = State {
            heard: heard.clone(),
            config: Config::load(&app_data),
            root: String::new(),
            folder: None,
            problem: None,
            sessions: Vec::new(),
            last_session: 0,
            page_open: false,
            saves: Saves::default(),
            todos: TodoLines::default(),
            look_at: Instant::now(),
        };
        Self {
            desk: Desk::new(app_data.clone()),
            heard,
            app_data,
            recycle,
            tell: Box::new(tell),
            state: Mutex::new(state),
            wake: Signal::default(),
        }
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn overview(&self) -> NotesState {
        let state = self.state();
        let mut known = state.config.folders.iter();
        let current = known.next();
        let is_there = |note: &String| {
            let folder = state.folder.as_ref();
            folder.is_none_or(|f| f.notes.contains_key(note))
        };
        NotesState {
            folder: current.map(|used| named(&used.path)),
            problem: state.problem.clone(),
            reading: state.problem.is_none()
                && current.is_some()
                && !state.folder.as_ref().is_some_and(|f| f.is_read),
            last_note: current
                .and_then(|used| used.last_note.clone())
                .filter(is_there),
            open_notes: current
                .map(|used| used.open_notes.iter().filter(|n| is_there(n)).cloned())
                .map_or(Vec::new(), Iterator::collect),
            recent: known.map(|used| named(&used.path)).collect(),
            notices: state
                .folder
                .as_ref()
                .map_or(Vec::new(), |f| f.notices.clone()),
        }
    }

    /// Makes an existing folder the notes folder. Changes nothing in it.
    pub fn use_folder(&self, path: &str) -> AppResult<()> {
        let folder = Folder::open(Path::new(path))?;
        let mut state = self.state();
        // What cannot be saved stays as a draft, and is saved when this
        // folder is used again.
        state.save_all(&self.desk);
        state.remember(&self.app_data);
        state.config.use_folder(folder.shown.clone());
        state.config.save(&self.app_data);
        state.take(folder, &self.app_data, &self.desk);
        drop(state);
        self.wake.give();
        (self.tell)(News::Changed);
        Ok(())
    }

    /// Makes a new folder `name` in `parent` and uses it.
    pub fn create_folder_to_use(&self, parent: &str, name: &str) -> AppResult<()> {
        crate::domain::notes::name::check(name)?;
        let path = Path::new(parent).join(name);
        std::fs::create_dir_all(parent)
            .map_err(|e| files::failed(files::Doing::Create, parent, &e))?;
        std::fs::create_dir(&path)
            .map_err(|e| files::failed(files::Doing::Create, &path.to_string_lossy(), &e))?;
        self.use_folder(&path.to_string_lossy())
    }

    /// Whether the Notes page is on screen: then the folder is looked at
    /// every few seconds, else now and then.
    pub fn set_page_open(&self, open: bool) {
        let mut state = self.state();
        state.page_open = open;
        if open {
            state.look_at = Instant::now();
        }
        drop(state);
        self.wake.give();
    }

    /// What is open side by side, for the next start.
    pub fn set_open(&self, open: Vec<String>, in_use: Option<String>) {
        self.state().config.notes_open(open, in_use, &self.app_data);
    }

    /// The window was brought to the front: maybe from another editor.
    pub fn look_soon(&self) {
        self.state().look_at = Instant::now();
        self.wake.give();
    }

    /// One round of the background thread: saves what is due, and looks at
    /// the folder when it is time and `visible`. Then waits for the next.
    pub fn work(&self, visible: bool) {
        self.save_due(Instant::now());
        if visible && Instant::now() >= self.state().look_at {
            self.look();
        }
        let state = self.state();
        // Being shown, being typed in and all else that matters wakes it.
        let look = match visible && !state.config.folders.is_empty() {
            true => state.look_at.saturating_duration_since(Instant::now()),
            false => LONGEST_REST,
        };
        let save = state.next_save().unwrap_or(LONGEST_REST);
        let rest = look.min(save).clamp(SHORTEST_REST, LONGEST_REST);
        drop(state);
        self.wake.wait(rest);
    }

    /// Before EnvForIO ends. The drafts first: writing the notes can hang on
    /// their drive, and the caller must not wait for that forever.
    pub fn save_drafts_now(&self) {
        self.desk.draft_all();
    }

    pub fn save_now(&self) {
        let mut state = self.state();
        state.save_all(&self.desk);
        state.remember(&self.app_data);
    }

    /// The user has read `seen`; one that came meanwhile stays.
    pub fn dismiss_notices(&self, seen: &[NotesNotice]) {
        let mut state = self.state();
        if let Some(folder) = &mut state.folder {
            folder.notices.retain(|notice| !seen.contains(notice));
        }
        state.remember(&self.app_data);
        drop(state);
        (self.tell)(News::Changed);
    }
}

impl State {
    fn take(&mut self, mut folder: Folder, app_data: &Path, desk: &Desk) {
        self.sessions.clear();
        self.saves.clear();
        self.todos.clear();
        desk.clear();
        self.root = folder.shown.clone();
        folder.safety = app_data.join(SAFETY);
        folder.heard = self.heard.clone();
        let found = mem::take(&mut folder.notices);
        folder.notices = self
            .config
            .folders
            .first()
            .map_or(Vec::new(), |used| used.notices.clone());
        found.into_iter().for_each(|notice| folder.tell(notice));
        folder.mend_all(To::New);
        self.folder = Some(folder);
        self.find_templates();
        self.recover_drafts(app_data, desk);
        self.finish_move(app_data, desk);
        self.remember(app_data);
        self.problem = None;
        self.look_at = Instant::now();
    }

    fn open_folder(&self) -> AppResult<&Folder> {
        self.folder.as_ref().ok_or_else(no_folder)
    }
}

fn no_folder() -> AppError {
    AppError::refused("error.notes.noFolder")
}

fn named(path: &str) -> NotesFolder {
    let name = path
        .trim_end_matches(['/', '\\'])
        .rsplit(['/', '\\'])
        .next();
    NotesFolder {
        name: name.filter(|n| !n.is_empty()).unwrap_or(path).to_string(),
        path: path.to_string(),
    }
}

#[cfg(test)]
pub mod tests;
