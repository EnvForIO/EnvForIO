//! `AppState`: what every command can reach through `tauri::State`.
//!
//! The database connection, the undo stack and how the last backup went. SQLite connections are not
//! `Sync`, so the connection sits behind a mutex; EnvForIO is single-user and its queries
//! are small, so one connection is enough. Lock order: database, then undo.

use std::path::PathBuf;
use std::sync::atomic::AtomicU64;
use std::sync::{Mutex, MutexGuard};

use chrono::{DateTime, Local};
use rusqlite::Connection;
use tauri::{AppHandle, Manager};

use crate::db;
use crate::db::rescue::Rescued;
use crate::db::trouble::{Kind, Trouble};
use crate::entity::task::Task;
use crate::errors::AppResult;
use crate::service::settings;
use crate::service::undo::UndoStack;

// Kept from before the rename to EnvForIO, so existing data opens.
const DATABASE_FILE: &str = "envio.db";

pub struct AppState {
    pub database: PathBuf, // the file; its backups are next to it
    /// Goes up at each disconnect, so a reading under way knows not to connect again.
    pub zotero_disconnects: AtomicU64,
    db: Mutex<Connection>,
    undo: Mutex<UndoStack>,
    pub started: DateTime<Local>,
    pub backup_failure: Mutex<Option<String>>, // why the last daily backup failed
    pub rescued: Mutex<Option<Rescued>>,       // the database was lost at this start; told once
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
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        // Without the user's folder: the log may be attached to a public bug report.
        let home = app.path().home_dir().ok();
        log::info!(
            "opening database at {}",
            crate::domain::feedback::shareable_path(&path, None, home.as_deref())
        );
        let conn = db::open(&path)?;
        // The saved day start decides what "today" is, so apply it before any command runs.
        settings::apply(&conn)?;
        Ok(Self {
            database: path,
            zotero_disconnects: AtomicU64::new(0),
            db: Mutex::new(conn),
            undo: Mutex::new(UndoStack::default()),
            started: Local::now(),
            backup_failure: Mutex::new(None),
            rescued: Mutex::new(None),
        })
    }

    pub fn db(&self) -> MutexGuard<'_, Connection> {
        // A poisoned lock only means another command panicked mid-query; the connection is still usable.
        self.db
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn undo_stack(&self) -> MutexGuard<'_, UndoStack> {
        self.undo
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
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

    /// Create a task so the creation can be undone (undo deletes it).
    pub fn creating(
        &self,
        label: &str,
        create: impl FnOnce(&Connection) -> AppResult<Task>,
    ) -> AppResult<Task> {
        self.changing(label, &[], |db| create(db))
    }
}
