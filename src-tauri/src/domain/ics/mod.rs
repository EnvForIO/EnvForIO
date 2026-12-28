//! ICS (iCalendar) files and feeds: what is in them, flattened into one item
//! per date between two moments. Written for what Outlook / Exchange, Google,
//! Apple, course timetables and conference sites write:
//!
//! - times in UTC ("…Z"), in a zone ("TZID=…", see `zone`), floating (local
//!   time) or whole days (VALUE=DATE);
//! - repeats (RRULE, RDATE), skipped dates (EXDATE), changed and cancelled
//!   dates (RECURRENCE-ID), cancelled events, to-dos (VTODO).
//!
//! Read leniently: a broken event is left out and named, never the file.
//! And bounded, as a file from outside can ask for anything: its size
//! (`text`), its events (`component`), the dates counted (`repeat`) and kept.

mod component;
mod dates;
mod keep;
mod links;
mod repeat;
#[cfg(test)]
mod tests;
mod text;
mod time;
mod zone;

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use specta::Type;

use component::{contents, Contents, MOST};
use dates::{latest, todo};
use repeat::Budget;
pub use text::{read_bytes, MAX_BYTES};

/// The most dates of one file that are kept.
const MOST_DATES: usize = 20_000;

/// What an event says of itself, the same on each of its dates.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Event {
    pub title: String,
    pub location: String,
    pub description: String,
    pub organizer: String,
    pub meeting: Option<String>, // where to join online
    pub page: Option<String>,    // the event's web page
    pub zone: Option<String>,    // the one it was written in, see `Time::zone_name`
    pub all_day: bool,
    pub is_free: bool, // does not take the time it is shown on
    pub is_repeating: bool,
}

/// One date of an event. Times are Unix ms; an all-day event runs from local
/// midnight of its first day to that of the day after its last.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Occurrence {
    pub event: usize, // its place in `Feed::events`
    /// Knows this date again in a newer file: the event's UID, and for one
    /// date of several its first planned start.
    pub key: String,
    pub start_ms: i64,
    pub end_ms: i64,
}

/// An open to-do of the file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Todo {
    pub key: String,
    pub title: String,
    pub description: String,
    pub start_ms: Option<i64>,
    pub due_ms: Option<i64>,
    pub has_time: bool, // of its start
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum IcsProblemKind {
    NoDate,
    BadDate,
    CutOff,
    BadRepeat,   // only its first date is there
    TooOften,    // as above: more than once an hour
    OutOfTime,   // as above: too many dates to count
    UnknownZone, // taken as local time
    TooManyEvents,
    TooManyDates,
}

/// Something that could not be read as it was meant.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct IcsProblem {
    pub kind: IcsProblemKind,
    pub title: String,  // the event's; "" when it is about the whole file
    pub detail: String, // the text that cannot be read, or how many
}

#[derive(Debug, Default)]
pub struct Feed {
    pub is_calendar: bool, // else it is some other file
    pub name: String,      // "" when it has none
    pub events: Vec<Event>,
    pub dates: Vec<Occurrence>, // soonest first
    pub todos: Vec<Todo>,
    pub problems: Vec<IcsProblem>,
    pub is_endless: bool, // an event repeats without an end
}

/// Reads a file's text (as `read_bytes` gives it); its dates are those that
/// overlap `from`..`to` (Unix ms).
pub fn read(text: &str, from: i64, to: i64) -> Feed {
    let lines: Vec<_> = text::lines(text).collect();
    let mut feed = Feed::default();
    for line in &lines {
        match (line.name.as_str(), line.value) {
            ("BEGIN", "VCALENDAR" | "VEVENT") => feed.is_calendar = true,
            ("X-WR-CALNAME" | "NAME", name) if feed.name.is_empty() => {
                feed.name = text::short_text(name);
            }
            _ => {}
        }
    }
    let is_cancelled = lines
        .iter()
        .any(|l| l.name == "METHOD" && l.value.eq_ignore_ascii_case("CANCEL"));
    let mut zones = zone::zones(&lines);
    let Contents { list, left_out } = contents(&lines, &mut zones);
    let list = latest(list);

    // Dates that were moved, changed or cancelled, by (uid, original start).
    let changed: HashSet<(&str, i64)> = list
        .iter()
        .filter_map(|e| Some((e.uid.as_str(), e.instead_of?.ms()?)))
        .collect();
    let mut budget = Budget::default();
    for written in &list {
        if written.is_todo {
            feed.todos.extend(todo(written));
        } else if !(written.is_cancelled || is_cancelled) {
            feed.add(written, &changed, (from, to), &mut budget);
        }
    }

    feed.dates.sort_by_key(|o| (o.start_ms, o.end_ms));
    let whole_file = |kind, detail: String| IcsProblem {
        kind,
        title: String::new(),
        detail,
    };
    let zones = zones.unknown.into_iter();
    feed.problems
        .extend(zones.map(|name| whole_file(IcsProblemKind::UnknownZone, name)));
    if left_out > 0 {
        let most = MOST.to_string();
        feed.problems
            .push(whole_file(IcsProblemKind::TooManyEvents, most));
    }
    if feed.dates.len() > MOST_DATES {
        feed.dates.truncate(MOST_DATES);
        let most = MOST_DATES.to_string();
        feed.problems
            .push(whole_file(IcsProblemKind::TooManyDates, most));
    }
    feed
}

/// The file with only the lines that are read, to be kept.
pub fn to_keep(text: &str) -> String {
    keep::only_what_is_read(&text::lines(text).collect::<Vec<_>>())
}

/// A feed link as something to download: webcal:// is https://.
pub fn feed_url(url: &str) -> Option<String> {
    let url = url.trim();
    let lower = url.to_ascii_lowercase();
    if let Some(rest) = lower.strip_prefix("webcal://") {
        return Some(format!("https://{}", &url[url.len() - rest.len()..]));
    }
    (lower.starts_with("https://") || lower.starts_with("http://")).then(|| url.to_string())
}
