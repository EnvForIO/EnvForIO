//! A GPU job of the user's: what ran, what it was to test, what it showed.

use rusqlite::types::{FromSql, FromSqlError, FromSqlResult, ToSql, ToSqlOutput, ValueRef};
use serde::{Deserialize, Serialize};
use specta::Type;

use super::monitor::MonitorTarget;

/// How the user judges a run. EnvForIO cannot tell a success from a crash.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum Outcome {
    Worked,
    Failed,
    Unclear,
}

impl Outcome {
    const ALL: [Outcome; 3] = [Self::Worked, Self::Failed, Self::Unclear];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Worked => "Worked",
            Self::Failed => "Failed",
            Self::Unclear => "Unclear",
        }
    }
}

impl ToSql for Outcome {
    fn to_sql(&self) -> rusqlite::Result<ToSqlOutput<'_>> {
        Ok(ToSqlOutput::from(self.as_str()))
    }
}

impl FromSql for Outcome {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        let text = value.as_str()?;
        Self::ALL
            .into_iter()
            .find(|o| o.as_str() == text)
            .ok_or_else(|| FromSqlError::Other(format!("unknown outcome {text}").into()))
    }
}

/// An idea as a job refers to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct JobIdea {
    pub id: i64,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct JobRecord {
    pub id: i64,
    pub target: MonitorTarget,
    pub pid: u32, // the program its workers share
    pub name: String,
    pub gpus: Vec<u32>,
    pub started_at: i64, // Unix milliseconds, as the others
    /// It ended after this and before `ended_at`: far apart when nothing
    /// could read the machine in between (EnvForIO closed, no network).
    pub last_seen_at: i64,
    pub ended_at: Option<i64>, // None: still running, or not followed to its end
    pub date: String,          // the day it ended on or was last seen, 'YYYY-MM-DD'
    pub aim: String,           // what the user meant to test
    pub result: String,        // what it showed
    pub outcome: Option<Outcome>,
    pub link: String,
    pub idea: Option<JobIdea>,
}

/// One edit of a job's record. One field at a time, so that a text saved
/// late cannot undo a choice made meanwhile.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum JobChange {
    Aim(String),
    Result(String),
    Link(String),
    Outcome(Option<Outcome>),
    Idea(Option<i64>),
}
