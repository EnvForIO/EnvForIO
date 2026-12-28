//! Why the database could not be opened, as far as it changes what the user
//! can do about it.

use rusqlite::ErrorCode;

use crate::errors::AppError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Damaged,
    Missing,    // the file is gone, though there are backups or a -wal of it
    Failed,     // readable, but could not be brought up to date
    Newer,      // made by a newer EnvForIO
    Locked,     // another program has it
    NotAllowed, // read-only, or no permission
    Full,
    Unreadable, // the disk, not the file, as far as SQLite can tell
}

#[derive(Debug, Clone)]
pub struct Trouble {
    pub kind: Kind,
    pub why: String, // for the details line and the log
}

impl Trouble {
    pub fn new(kind: Kind, why: impl Into<String>) -> Self {
        Self {
            kind,
            why: why.into(),
        }
    }

    /// Is it the file itself? Then trying again does not help, a backup may.
    pub fn is_lost(&self) -> bool {
        matches!(self.kind, Kind::Damaged | Kind::Missing | Kind::Failed)
    }
}

impl From<rusqlite::Error> for Trouble {
    fn from(e: rusqlite::Error) -> Self {
        let kind = match e.sqlite_error_code() {
            Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase) => Kind::Damaged,
            Some(
                ErrorCode::DatabaseBusy
                | ErrorCode::DatabaseLocked
                | ErrorCode::FileLockingProtocolFailed,
            ) => Kind::Locked,
            Some(ErrorCode::ReadOnly | ErrorCode::PermissionDenied | ErrorCode::CannotOpen) => {
                Kind::NotAllowed
            }
            Some(ErrorCode::DiskFull) => Kind::Full,
            Some(ErrorCode::SystemIoFailure) => Kind::Unreadable,
            _ => Kind::Failed,
        };
        Self::new(kind, e.to_string())
    }
}

impl From<std::io::Error> for Trouble {
    fn from(e: std::io::Error) -> Self {
        // ERROR_SHARING_VIOLATION and ERROR_LOCK_VIOLATION; other systems
        // have no such locks.
        let in_use = cfg!(windows) && matches!(e.raw_os_error(), Some(32 | 33));
        let kind = match e.kind() {
            _ if in_use => Kind::Locked,
            std::io::ErrorKind::PermissionDenied | std::io::ErrorKind::ReadOnlyFilesystem => {
                Kind::NotAllowed
            }
            std::io::ErrorKind::StorageFull | std::io::ErrorKind::QuotaExceeded => Kind::Full,
            _ => Kind::Unreadable,
        };
        Self::new(kind, e.to_string())
    }
}

impl From<AppError> for Trouble {
    fn from(e: AppError) -> Self {
        let why = match e {
            AppError::Invalid { message } => message,
            other => other.to_string(),
        };
        Self::new(Kind::Failed, why)
    }
}

impl From<Trouble> for AppError {
    fn from(t: Trouble) -> Self {
        Self::invalid(match t.kind {
            Kind::Damaged => format!("the file is damaged ({})", t.why),
            Kind::Newer => "it was made by a newer EnvForIO".into(),
            _ => t.why,
        })
    }
}
