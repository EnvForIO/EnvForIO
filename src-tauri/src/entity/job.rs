//! A GPU job of the user's: what ran, what it was to test, what it showed.

use rusqlite::types::{FromSql, FromSqlError, FromSqlResult, ToSql, ToSqlOutput, ValueRef};
use serde::{Deserialize, Serialize};
use specta::Type;

use super::monitor::{MonitorTarget, RunCode};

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
    /// The idea of the script's last run, while this one has none and the
    /// user has not said so. Only ever offered.
    pub suggested_idea: Option<JobIdea>,
    pub short: Option<ShortRun>, // only when it was unusually short
    /// None: its folder has no Git, or was not read.
    pub code: Option<RunCode>,
    /// The commit of the script's run before, from the same folder, when it
    /// was another one.
    pub commit_before: Option<String>,
}

/// How long the last runs of the same script took, beside one that was much
/// shorter. The rule is in `domain::usual_run`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ShortRun {
    pub runs: u32, // how many there are to compare with
    pub usual_ms: i64,
}

/// Which past runs to list. Empty: all of them.
#[derive(Debug, Clone, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RunFilter {
    pub search: String,
    pub idea: Option<i64>,
    pub outcome: Option<Outcome>,
    pub unanswered: bool, // no result and no outcome
    /// The run open for editing: in the list whatever is picked, or it would
    /// go away from under the hands with the first word of its answer. The
    /// list goes at least as far as this one.
    pub keep: Option<i64>,
}

/// A running job as the Monitor page shows it, to write on it also where
/// nothing follows it (alerts off).
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SeenJob {
    pub target: MonitorTarget,
    pub pids: Vec<u32>, // the program its workers share, then theirs
    pub name: String,   // the script, never its arguments
    pub gpus: Vec<u32>,
    pub started_at: Option<i64>, // None: the machine does not tell
    pub seen_at: i64,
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
