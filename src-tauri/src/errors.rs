//! The one error type returned by EnvForIO commands.
//!
//! Tagged with `type` so the frontend can match on the kind of failure
//! (see the generated `AppError` in `src/lib/bindings.ts`).
//!
//! What the user reads is never written here: an error has the key of a text
//! in `locales/` and the values in it, and the window words it in its own
//! language (`src/api/error-text.ts`). The log and the tests get the English.

use std::collections::BTreeMap;

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::domain::day;
use crate::language::english;

/// A text of `locales/en.json` by its key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct Said {
    pub key: String,
    /// `{{path}}` in the text and what stands there, as it is.
    pub values: BTreeMap<String, String>,
    /// The same for a value that is a text too: "it is gone".
    pub words: BTreeMap<String, Said>,
    /// The same for a day, 'YYYY-MM-DD', written as the language does.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub days: Option<BTreeMap<String, String>>,
}

impl Said {
    pub fn new(key: &str) -> Self {
        Self {
            key: key.into(),
            values: BTreeMap::new(),
            words: BTreeMap::new(),
            days: None,
        }
    }

    pub fn with(mut self, name: &str, value: impl ToString) -> Self {
        self.values.insert(name.into(), value.to_string());
        self
    }

    pub fn with_words(mut self, name: &str, words: impl Into<Said>) -> Self {
        self.words.insert(name.into(), words.into());
        self
    }

    pub fn with_day(mut self, name: &str, day: NaiveDate) -> Self {
        let days = self.days.get_or_insert_default();
        days.insert(name.into(), day.to_string());
        self
    }

    pub fn english(&self) -> String {
        let mut values = self.values.clone();
        for (name, words) in &self.words {
            values.insert(name.clone(), words.english());
        }
        for (name, day) in self.days.iter().flatten() {
            let today = day::today().parse().unwrap_or_default();
            let day = day.parse().map(|day| day::month_day(day, today));
            values.insert(name.clone(), day.unwrap_or_default());
        }
        english(&self.key, &values)
    }
}

/// By its key alone.
impl From<&str> for Said {
    fn from(key: &str) -> Self {
        Self::new(key)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "type")]
pub enum AppError {
    /// The row asked for does not exist (deleted, or a stale id from the UI).
    NotFound { what: String, id: i64 },
    /// What was asked for breaks a rule, or something stands in its way.
    Refused { said: Said },
    /// A lookup or download failed (offline, timeout, server error).
    Network { said: Said },
    /// SQLite failed. Its own words are in the log, not in the message.
    Database { said: Said },
    /// A sentence in English that an older version kept in a column, never
    /// made any more.
    Invalid { message: String },
}

impl AppError {
    /// The text `key` of `locales/en.json`, "error.name.empty".
    pub fn refused(key: &str) -> Self {
        Said::new(key).into()
    }

    /// Something the interface never asks for, so a fault of EnvForIO. The
    /// detail is for whoever repairs it and stays English.
    pub fn fault(detail: impl ToString) -> Self {
        Self::refused("error.fault").with("detail", detail)
    }

    /// Puts a value into the text.
    pub fn with(self, name: &str, value: impl ToString) -> Self {
        self.change(|said| said.with(name, value))
    }

    /// Puts another text into the text.
    pub fn with_words(self, name: &str, words: impl Into<Said>) -> Self {
        self.change(|said| said.with_words(name, words))
    }

    pub fn with_day(self, name: &str, day: NaiveDate) -> Self {
        self.change(|said| said.with_day(name, day))
    }

    fn change(self, change: impl FnOnce(Said) -> Said) -> Self {
        match self {
            Self::Refused { said } => Self::Refused { said: change(said) },
            Self::Network { said } => Self::Network { said: change(said) },
            Self::Database { said } => Self::Database { said: change(said) },
            other => other,
        }
    }

    /// In English, without the kind of failure.
    pub fn message(&self) -> String {
        match self {
            Self::Refused { said } | Self::Network { said } | Self::Database { said } => {
                said.english()
            }
            Self::Invalid { message } => message.clone(),
            Self::NotFound { .. } => self.to_string(),
        }
    }

    pub fn not_found(what: &str, id: i64) -> Self {
        Self::NotFound {
            what: what.to_string(),
            id,
        }
    }

    /// For a column that keeps why something failed.
    pub fn to_column(&self) -> String {
        serde_json::to_string(self).unwrap_or_else(|_| self.message())
    }

    /// Back from it. Older versions kept a sentence there.
    pub fn from_column(text: String) -> Self {
        serde_json::from_str(&text).unwrap_or(Self::Invalid { message: text })
    }
}

impl From<Said> for AppError {
    fn from(said: Said) -> Self {
        Self::Refused { said }
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        use rusqlite::ErrorCode::{DatabaseBusy, DatabaseLocked, DiskFull, ReadOnly};
        log::error!("database error: {e}");
        let said = Said::new(match e.sqlite_error_code() {
            Some(DiskFull) => "error.database.full",
            Some(DatabaseBusy | DatabaseLocked) => "error.database.busy",
            Some(ReadOnly) => "error.database.readOnly",
            _ => "error.database.other",
        });
        Self::Database { said }
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotFound { what, id } => write!(f, "{what} {id} not found"),
            Self::Refused { said } => write!(f, "refused: {}", said.english()),
            Self::Network { said } => write!(f, "network error: {}", said.english()),
            Self::Database { said } => write!(f, "database error: {}", said.english()),
            Self::Invalid { message } => f.write_str(message),
        }
    }
}

impl std::error::Error for AppError {}

pub type AppResult<T> = Result<T, AppError>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_error_is_english_for_the_log_and_a_key_for_the_window() {
        let e = AppError::refused("error.file.open")
            .with("path", "a.md")
            .with_words("why", "error.why.gone");
        assert_eq!(e.message(), "Could not open \"a.md\": it is gone");
        let sent = serde_json::to_value(&e).unwrap();
        assert_eq!(sent["type"], "Refused");
        assert_eq!(sent["said"]["key"], "error.file.open");
        assert_eq!(sent["said"]["values"]["path"], "a.md");
        assert_eq!(sent["said"]["words"]["why"]["key"], "error.why.gone");
    }

    #[test]
    fn a_column_keeps_it_and_older_sentences_stay() {
        let e = AppError::refused("error.name.empty");
        assert_eq!(AppError::from_column(e.to_column()), e);
        let old = AppError::from_column("network error: timed out".into());
        assert_eq!(old.message(), "network error: timed out");
    }
}
