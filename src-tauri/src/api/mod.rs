//! Commands the frontend can call, one file per resource.
//! They only receive requests and return results; the work happens in `service`.
//!
//! The template's own commands (preferences, quick pane, recovery, notifications)
//! still live in `commands/` until they are moved here.

pub mod backups;
pub mod calendar;
pub mod calendars;
pub mod card_request;
pub mod citations;
pub mod conferences;
pub mod day_start;
pub mod export;
pub mod feedback;
pub mod feeds;
pub mod find;
pub mod ideas;
pub mod jobs;
pub mod library_map;
pub mod monitor;
pub mod note_export;
pub mod note_history;
pub mod note_links;
pub mod note_tags;
pub mod note_templates;
pub mod note_todos;
pub mod notes;
pub mod papers;
pub mod plans;
pub mod projects;
pub mod research;
pub mod stats;
pub mod style;
pub mod submissions;
pub mod tasks;
pub mod timer;
pub mod week_note;
pub mod windows;
pub mod zotero;
