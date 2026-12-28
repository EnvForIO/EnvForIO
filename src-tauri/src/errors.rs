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
    /// A web service wants no more requests until `retry_at` (Unix ms).
    Limited { retry_at: i64 },
    /// SQLite failed. The message is for logs; the UI shows a generic error.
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

    pub fn limited(seconds: i64) -> Self {
        Self::Limited {
            retry_at: chrono::Utc::now().timestamp_millis() + seconds.max(1) * 1000,
        }
    }

    /// What to tell the user, without the kind of failure.
    pub fn message(&self) -> String {
        match self {
            Self::Invalid { message } | Self::Network { message } | Self::Database { message } => {
                message.clone()
            }
            Self::NotFound { .. } | Self::Limited { .. } => self.to_string(),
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
        log::error!("database error: {e}");
        Self::Database {
            message: e.to_string(),
        }
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotFound { what, id } => write!(f, "{what} {id} not found"),
            Self::Invalid { message } => write!(f, "invalid input: {message}"),
            Self::Network { message } => write!(f, "network error: {message}"),
            Self::Limited { .. } => write!(f, "too many requests, try again later"),
            Self::Database { message } => write!(f, "database error: {message}"),
        }
    }
}

impl std::error::Error for AppError {}

pub type AppResult<T> = Result<T, AppError>;
