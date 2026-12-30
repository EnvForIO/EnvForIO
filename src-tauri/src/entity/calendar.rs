//! External calendars (read-only: ICS subscriptions and imported files),
//! their events, and what an ICS file holds before it is imported, as the UI
//! receives them. Event times are Unix ms.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::errors::AppError;

use crate::domain::ics::IcsProblem;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Calendar {
    pub id: i64,
    pub name: String,
    pub url: String, // the subscription link; private, stays on this machine; "" for a file
    pub file_name: Option<String>, // of the file it was imported from
    pub color: String,
    pub is_visible: bool,
    pub is_busy: bool,              // its events take time off the day
    pub fetched_at: Option<String>, // last successful download or import, RFC 3339
    pub error: Option<AppError>,    // why the last download failed
    pub event_count: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CalendarEvent {
    pub id: i64,
    pub calendar_id: i64,
    pub color: String, // the calendar's
    pub title: String,
    pub location: String,
    pub start_ms: i64,
    pub end_ms: i64,
    pub all_day: bool,
    pub task_id: Option<i64>, // the task made from it
}

/// What an event's card shows besides the event.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EventDetails {
    pub calendar: String,
    pub description: String,
    pub organizer: String,
    pub meeting: Option<String>, // the link to join online
    pub page: Option<String>,
    pub zone: Option<String>, // it was written in: 'Europe/London' or '+08:00'
    pub key: String,          // for the task made from it; "" until the next download
}

/// Where a calendar file comes from.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum IcsSource {
    Path {
        path: String,
    },
    /// A dropped file: the page gets its bytes, not its path.
    Bytes {
        name: String,
        bytes: Vec<u8>,
    },
    Text {
        text: String,
    },
}

/// A date or a to-do of a file, before it is imported.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IcsItem {
    pub key: String, // finds it again in a newer file
    pub title: String,
    pub location: String,
    pub description: String, // of a to-do
    pub meeting: Option<String>,
    pub start_ms: Option<i64>, // None: a to-do without a start
    pub end_ms: Option<i64>,
    pub due_ms: Option<i64>, // of a to-do
    pub all_day: bool,
    pub is_todo: bool,
    pub task_id: Option<i64>, // the task it is already
}

/// An event or a to-do as a task to be.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EventTask {
    pub key: String,
    pub title: String,
    pub note: String,
    pub date: Option<String>,  // the day to do it, 'YYYY-MM-DD'
    pub start: Option<String>, // 'HH:MM'
    pub end: Option<String>,   // 'HH:MM', on the same day
    pub minutes: Option<i64>,
    pub due: Option<String>, // 'YYYY-MM-DD'
}

/// What is in a file, before anything of it is kept.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IcsPreview {
    pub name: String,
    pub file_name: String,
    pub events: i64, // a repeating one counts once
    pub repeating: i64,
    pub first_ms: Option<i64>,
    pub last_ms: Option<i64>, // None: some repeat without an end
    pub items: Vec<IcsItem>,  // soonest first; from today on, or all when all is past
    pub left_out: i64,        // more items than one can pick from
    pub problems: Vec<IcsProblem>,
    /// Are these meetings and lessons rather than holidays or a programme?
    pub is_busy: bool,
    /// The calendar an earlier version of this file is in.
    pub replaces: Option<i64>,
    pub ics: String, // what is kept, to be given to `import_calendar`
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CalendarImport {
    pub name: String,
    pub file_name: String,
    pub color: String,
    pub is_busy: bool,
    pub ics: String,
    /// The calendar whose events these replace; None = a new one.
    pub replaces: Option<i64>,
}
