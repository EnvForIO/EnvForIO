//! The `ideas`, `tags`, `idea_steps` and `idea_links` tables as Rust types.

use rusqlite::types::{FromSql, FromSqlError, FromSqlResult, ToSql, ToSqlOutput, ValueRef};
use rusqlite::Row;
use serde::{Deserialize, Serialize};
use specta::Type;

/// Where an idea is, from first spark to submission.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
pub enum IdeaStatus {
    Spark,
    Researching,
    InProgress,
    Writing,
    Submitted,
    Done,
    OnHold,
    Dropped,
}

impl IdeaStatus {
    pub const ALL: [IdeaStatus; 8] = [
        Self::Spark,
        Self::Researching,
        Self::InProgress,
        Self::Writing,
        Self::Submitted,
        Self::Done,
        Self::OnHold,
        Self::Dropped,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Spark => "Spark",
            Self::Researching => "Researching",
            Self::InProgress => "InProgress",
            Self::Writing => "Writing",
            Self::Submitted => "Submitted",
            Self::Done => "Done",
            Self::OnHold => "OnHold",
            Self::Dropped => "Dropped",
        }
    }
}

impl ToSql for IdeaStatus {
    fn to_sql(&self) -> rusqlite::Result<ToSqlOutput<'_>> {
        Ok(ToSqlOutput::from(self.as_str()))
    }
}

impl FromSql for IdeaStatus {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        let text = value.as_str()?;
        Self::ALL
            .into_iter()
            .find(|s| s.as_str() == text)
            .ok_or_else(|| FromSqlError::Other(format!("unknown idea status {text}").into()))
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: i64,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Idea {
    pub id: i64,
    pub title: String,
    pub description: String,
    pub status: IdeaStatus,
    pub priority: i64, // 0 none, 1 low, 2 medium, 3 high
    pub is_pinned: bool,
    pub venue: String,
    pub deadline: Option<String>,
    pub step_count: i64,
    pub steps_done: i64,
    /// The first open step after the last ticked one, so steps that were
    /// passed over do not hold it back. None before any is ticked: then
    /// nobody has said where the idea is.
    pub current_step: Option<String>,
    pub step_at: Option<i64>, // its place in the checklist, from 1
    pub open_todos: i64,
    pub open_problems: i64,
    pub tags: Vec<Tag>,
    pub created_at: String,
    /// The project this idea is worked on in; its todos are that project's tasks.
    pub project_id: Option<i64>,
    /// When its own text, a todo, a question or an entry last changed. Its
    /// runs are apart, below.
    pub touched_at: String,
    pub is_running: bool,         // a run connected to it is still going
    pub last_run_at: Option<i64>, // when one last ended, Unix milliseconds
}

/// Columns in the order `Idea::from_row` reads them; tags and steps are filled
/// in afterwards.
pub const IDEA_COLUMNS: &str = "i.id, i.title, i.description, i.status, i.priority, i.is_pinned, \
     i.venue, i.deadline, \
     (SELECT count(*) FROM tasks d WHERE d.idea_id = i.id AND d.done_at IS NULL), \
     (SELECT count(*) FROM idea_problems p WHERE p.idea_id = i.id AND p.is_solved = 0), \
     i.created_at, i.project_id, \
     max(i.updated_at, \
         coalesce((SELECT max(d.updated_at) FROM tasks d WHERE d.idea_id = i.id), ''), \
         coalesce((SELECT max(p.created_at) FROM idea_problems p WHERE p.idea_id = i.id), ''), \
         coalesce((SELECT max(l.created_at) FROM idea_logs l WHERE l.idea_id = i.id), '')), \
     EXISTS (SELECT 1 FROM jobs j \
               WHERE j.idea_id = i.id AND j.ended_at IS NULL AND j.followed = 1), \
     (SELECT max(j.ended_at) FROM jobs j WHERE j.idea_id = i.id)";

impl Idea {
    pub fn from_row(row: &Row) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get(0)?,
            title: row.get(1)?,
            description: row.get(2)?,
            status: row.get(3)?,
            priority: row.get(4)?,
            is_pinned: row.get(5)?,
            venue: row.get(6)?,
            deadline: row.get(7)?,
            step_count: 0,
            steps_done: 0,
            current_step: None,
            step_at: None,
            open_todos: row.get(8)?,
            open_problems: row.get(9)?,
            tags: Vec::new(),
            created_at: row.get(10)?,
            project_id: row.get(11)?,
            touched_at: row.get(12)?,
            is_running: row.get(13)?,
            last_run_at: row.get(14)?,
        })
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IdeaStep {
    pub id: i64,
    pub idea_id: i64,
    pub title: String,
    pub done_on: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IdeaLink {
    pub id: i64,
    pub idea_id: i64,
    pub label: String,
    pub url: String,
}
