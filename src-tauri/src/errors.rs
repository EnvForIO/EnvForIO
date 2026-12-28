//! The one error type returned by EnvForIO commands.
//!
//! Tagged with `type` so the frontend can match on the kind of failure
//! (see the generated `AppError` in `src/lib/bindings.ts`).

use serde::Serialize;
use specta::Type;

#[derive(Debug, Clone, Serialize, Type)]
#[serde(tag = "type")]
pub enum AppError {
    /// The row asked for does not exist (deleted, or a stale id from the UI).
    NotFound { what: String, id: i64 },
    /// The input breaks a rule, e.g. an empty title.
    Invalid { message: String },
    /// A lookup or download failed (offline, timeout, server error).
    Network { message: String },
    /// SQLite failed. Its own words are in the log, not in the message.
    Database { message: String },
}

impl AppError {
    pub fn invalid(message: impl Into<String>) -> Self {
        Self::Invalid {
            message: message.into(),
        }
    }

    pub fn network(message: impl Into<String>) -> Self {
        Self::Network {
            message: message.into(),
        }
    }

    /// What to tell the user, without the kind of failure.
    pub fn message(&self) -> String {
        match self {
            Self::Invalid { message } | Self::Network { message } | Self::Database { message } => {
                message.clone()
            }
            Self::NotFound { .. } => self.to_string(),
        }
    }

    pub fn not_found(what: &str, id: i64) -> Self {
        Self::NotFound {
            what: what.to_string(),
            id,
        }
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        use rusqlite::ErrorCode::{DatabaseBusy, DatabaseLocked, DiskFull, ReadOnly};
        log::error!("database error: {e}");
        let message = match e.sqlite_error_code() {
            Some(DiskFull) => "the disk is full. Make some room, then try again.",
            Some(DatabaseBusy | DatabaseLocked) => {
                "another program is using EnvForIO's database. Close it, then try again."
            }
            Some(ReadOnly) => "EnvForIO's database is read-only",
            _ => "EnvForIO could not use its database. Restart it, then try again.",
        };
        Self::Database {
            message: message.into(),
        }
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotFound { what, id } => write!(f, "{what} {id} not found"),
            Self::Invalid { message } => write!(f, "invalid input: {message}"),
            Self::Network { message } => write!(f, "network error: {message}"),
            Self::Database { message } => write!(f, "database error: {message}"),
        }
    }
}

impl std::error::Error for AppError {}

pub type AppResult<T> = Result<T, AppError>;
