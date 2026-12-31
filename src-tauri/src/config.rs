//! `AppState`: what every command can reach through `tauri::State`.
//!
//! The database connection, the undo stack and how the last backup went. SQLite connections are not
//! `Sync`, so the connection sits behind a mutex; EnvForIO is single-user and its queries
//! are small, so one connection is enough. Lock order: database, then undo, then the texts of reviews.

use std::ops::{Deref, DerefMut};
use std::path::PathBuf;
use std::sync::atomic::AtomicU64;
use std::sync::{Mutex, MutexGuard};
use std::thread::ThreadId;

use chrono::{DateTime, Local};
use rusqlite::Connection;
use tauri::{AppHandle, Manager};

use crate::db;
use crate::db::rescue::Rescued;
use crate::db::trouble::{Kind, Trouble};
use crate::entity::task::Task;
use crate::errors::{AppError, AppResult};
use crate::service::citations::Cache;
use crate::service::find::index::{self, Index};
use crate::service::settings;
use crate::service::submissions::texts::{self, Texts};
use crate::service::undo::UndoStack;

// Kept from before the rename to EnvForIO, so existing data opens.
const DATABASE_FILE: &str = "envio.db";

pub struct AppState {
    pub database: PathBuf, // the file; its backups are next to it
    /// Goes up at each disconnect, so a reading under way knows not to connect again.
    pub zotero_disconnects: AtomicU64,
    /// The sentences of the user's papers, in a file of its own.
    pub sentences: Index,
    /// The words of reviews, in a file that no backup has.
    pub reviews: Texts,
    pub citations: Cache, // the papers to cite, as last read
    db: Mutex<Connection>,
    db_holder: Mutex<Option<ThreadId>>,
    undo: Mutex<UndoStack>,
    pub started: DateTime<Local>,
    pub backup_failure: Mutex<Option<AppError>>, // why the last daily backup failed
    pub rescued: Mutex<Option<Rescued>>,         // the database was lost at this start; told once
}

/// A poisoned lock only means another command panicked while it had it; what
/// is in it is still usable.
fn lock<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// The locked database.
#[clippy::has_significant_drop]
pub struct Database<'a> {
    conn: MutexGuard<'a, Connection>,
    holder: &'a Mutex<Option<ThreadId>>,
}

impl Drop for Database<'_> {
    fn drop(&mut self) {
        *lock(self.holder) = None; // before `conn` is let go
    }
}

impl Deref for Database<'_> {
    type Target = Connection;
    fn deref(&self) -> &Connection {
        &self.conn
    }
}

impl DerefMut for Database<'_> {
    fn deref_mut(&mut self) -> &mut Connection {
        &mut self.conn
    }
}

pub fn database_path(app: &AppHandle) -> Result<PathBuf, Trouble> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| Trouble::new(Kind::Unreadable, format!("no app data folder: {e}")))?;
    Ok(dir.join(DATABASE_FILE))
}

impl AppState {
    /// Open the database in the app data folder
    /// (`%APPDATA%\io.github.envforio` on Windows).
    pub fn open(app: &AppHandle) -> Result<Self, Trouble> {
        let path = database_path(app)?;
        // Without the user's folder: the log may be attached to a public bug report.
        let home = app.path().home_dir().ok();
        log::info!(
            "opening database at {}",
            crate::domain::feedback::shareable_path(&path, None, home.as_deref())
        );
        Self::open_at(path)
    }

    pub fn open_at(path: PathBuf) -> Result<Self, Trouble> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let conn = db::open(&path)?;
        // The saved day start decides what "today" is, so apply it before any command runs.
        settings::apply(&conn)?;
        let reviews = Texts::open(&texts::beside(&path));
        let used = texts::used(&conn)?;
        if let Err(e) = reviews.tidy(&used, Local::now().timestamp_millis()) {
            log::warn!("the texts of reviews were not looked through: {e}");
        }
        Ok(Self {
            sentences: Index::open(&index::beside(&path)),
            reviews,
            database: path,
            zotero_disconnects: AtomicU64::new(0),
            citations: Cache::default(),
            db: Mutex::new(conn),
            db_holder: Mutex::new(None),
            undo: Mutex::new(UndoStack::default()),
            started: Local::now(),
            backup_failure: Mutex::new(None),
            rescued: Mutex::new(None),
        })
    }

    /// Panics when this thread holds it already: waiting for itself would
    /// freeze EnvForIO for good. Clippy finds the usual way there, a lock
    /// taken in the head of an `if let` or `match`, which lasts to its end.
    pub fn db(&self) -> Database<'_> {
        let me = std::thread::current().id();
        let holder = *lock(&self.db_holder);
        assert!(
            holder != Some(me),
            "the database is locked twice by one thread"
        );
        let conn = lock(&self.db);
        *lock(&self.db_holder) = Some(me);
        Database {
            conn,
            holder: &self.db_holder,
        }
    }

    pub fn undo_stack(&self) -> MutexGuard<'_, UndoStack> {
        lock(&self.undo)
    }

    /// Change the tasks `ids`, or add tasks, so that it can be undone.
    pub fn changing<T>(
        &self,
        label: &str,
        ids: &[i64],
        change: impl FnOnce(&mut Connection) -> AppResult<T>,
    ) -> AppResult<T> {
        let mut db = self.db();
        self.undo_stack().change(&mut db, label, ids, change)
    }

    /// `changing`, for a change that is announced with an Undo button: returns
    /// the change's id, None when it changed nothing.
    pub fn changing_with_undo<T>(
        &self,
        label: &str,
        ids: &[i64],
        change: impl FnOnce(&mut Connection) -> AppResult<T>,
    ) -> AppResult<Option<i64>> {
        let mut db = self.db();
        let mut undo = self.undo_stack();
        let before = undo.latest();
        undo.change(&mut db, label, ids, change)?;
        Ok(undo.latest().filter(|id| Some(*id) != before))
    }

    /// `changing_with_undo`, for rows of other tables than tasks: (table, id).
    pub fn editing<T>(
        &self,
        label: &str,
        rows: &[(&str, i64)],
        change: impl FnOnce(&mut Connection) -> AppResult<T>,
    ) -> AppResult<Option<i64>> {
        let mut db = self.db();
        let mut undo = self.undo_stack();
        let before = undo.latest();
        undo.change_rows(&mut db, label, &[], rows, change)?;
        Ok(undo.latest().filter(|id| Some(*id) != before))
    }

    /// `changing`, for rows of other tables too: (table, id). Also gives the
    /// change's id, None when it changed nothing.
    pub fn changing_rows<T>(
        &self,
        label: &str,
        tasks: &[i64],
        rows: &[(&str, i64)],
        change: impl FnOnce(&mut Connection) -> AppResult<T>,
    ) -> AppResult<(T, Option<i64>)> {
        let mut db = self.db();
        let mut undo = self.undo_stack();
        let before = undo.latest();
        let done = undo.change_rows(&mut db, label, tasks, rows, change)?;
        Ok((done, undo.latest().filter(|id| Some(*id) != before)))
    }

    /// Delete the row `id` of `table` so it can be undone, with all that goes
    /// with it. Returns the change's id, for the Undo button of its toast.
    pub fn removing(
        &self,
        label: &str,
        table: &str,
        id: i64,
        remove: impl FnOnce(&Connection) -> AppResult<()>,
    ) -> AppResult<i64> {
        let mut db = self.db();
        self.undo_stack().remove(&mut db, label, table, id, remove)
    }

    /// `removing`, for several tasks: one undo brings all of them back.
    pub fn removing_tasks(
        &self,
        label: &str,
        ids: &[i64],
        remove: impl FnOnce(&Connection) -> AppResult<()>,
    ) -> AppResult<i64> {
        let mut db = self.db();
        self.undo_stack()
            .remove_all(&mut db, label, "tasks", ids, remove)
    }

    /// `removing`, for rows of several tables: (table, ids).
    pub fn removing_parts(
        &self,
        label: &str,
        parts: &[(&str, &[i64])],
        remove: impl FnOnce(&Connection) -> AppResult<()>,
    ) -> AppResult<i64> {
        let mut db = self.db();
        self.undo_stack()
            .remove_parts(&mut db, label, parts, remove)
    }

    /// `removing_parts`, which also changes these tasks and rows, that stay.
    pub fn removing_and_moving(
        &self,
        label: &str,
        parts: &[(&str, &[i64])],
        moved: (&[i64], &[(&str, i64)]),
        remove: impl FnOnce(&Connection) -> AppResult<()>,
    ) -> AppResult<i64> {
        let mut db = self.db();
        self.undo_stack()
            .remove_moving(&mut db, label, parts, moved, remove)
    }

    /// Create a task so the creation can be undone (undo deletes it).
    pub fn creating(
        &self,
        label: &str,
        create: impl FnOnce(&Connection) -> AppResult<Task>,
    ) -> AppResult<Task> {
        self.changing(label, &[], |db| create(db))
    }
}
