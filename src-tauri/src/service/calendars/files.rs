//! Calendars from .ics files: what is in a file before it is imported, and
//! keeping its events. The file's own text is kept too (`calendars.source`,
//! without what is never read): the file may be gone, and its repeating
//! events must be worked out anew as time goes on.

use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::Path;

use chrono::{Duration, NaiveDate};
use rusqlite::{params, Connection};

use super::store::replace;
use super::{check_color, get};
use crate::domain::day::{day_of_ms, now_timestamp};
use crate::domain::ics::{self, Feed, MAX_BYTES};
use crate::entity::calendar::{Calendar, CalendarImport, IcsItem, IcsPreview, IcsSource};
use crate::errors::{AppError, AppResult};
use crate::service::validate::clean_name;

/// Files keep more of the past than subscriptions: a timetable of last year
/// is imported to be looked at.
const BACK_MS: i64 = 5 * 366 * 86_400_000;
const AHEAD_MS: i64 = 2 * 366 * 86_400_000;
/// How old the dates of repeating events may get before they are worked out anew.
const FRESH_DAYS: i64 = 7;

/// More than anyone picks from by hand.
const MOST_ITEMS: usize = 300;

fn read(text: &str, now_ms: i64) -> Feed {
    ics::read(text, now_ms - BACK_MS, now_ms + AHEAD_MS)
}

// ---------------------------------------------------------------------------
// Before it is imported

/// The file's bytes and its name without ".ics".
fn load(source: IcsSource) -> AppResult<(Vec<u8>, String, String)> {
    let (bytes, file_name) = match source {
        IcsSource::Text { text } => (text.into_bytes(), String::new()),
        IcsSource::Bytes { name, bytes } => (bytes, name),
        IcsSource::Path { path } => {
            let path = Path::new(path.trim().trim_matches('"')); // as "Copy as path" gives it
            let name = path.file_name().unwrap_or_default().to_string_lossy();
            (read_file(path)?, name.into_owned())
        }
    };
    if bytes.len() > MAX_BYTES {
        return Err(too_large());
    }
    let stem = Path::new(&file_name)
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    Ok((bytes, file_name, stem))
}

fn too_large() -> AppError {
    let most = MAX_BYTES / 1024 / 1024;
    AppError::invalid(format!(
        "The file is larger than {most} MB. Export a shorter time and try again."
    ))
}

fn read_file(path: &Path) -> AppResult<Vec<u8>> {
    // The reason without the path: errors can end up in the log.
    let failed = |e: std::io::Error| AppError::invalid(format!("The file cannot be read: {e}"));
    if !std::fs::metadata(path).map_err(failed)?.is_file() {
        return Err(AppError::invalid(
            "This is not a file. Paste the whole path of an .ics file.",
        ));
    }
    let mut bytes = Vec::new();
    let file = std::fs::File::open(path).map_err(failed)?;
    file.take(MAX_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(failed)?;
    Ok(bytes)
}

/// What is in a file. Reads no database, so nothing waits for a large one.
pub fn preview(source: IcsSource, now_ms: i64, today_ms: i64) -> AppResult<IcsPreview> {
    let (bytes, file_name, stem) = load(source)?;
    let text = ics::read_bytes(&bytes);
    let feed = read(&text, now_ms);
    if !feed.is_calendar {
        return Err(AppError::invalid(
            "This file holds no calendar events. Export it again and try the new one.",
        ));
    }
    let items = items(&feed, today_ms);
    let left_out = items.len().saturating_sub(MOST_ITEMS) as i64;
    Ok(IcsPreview {
        name: if feed.name.is_empty() {
            stem
        } else {
            feed.name.clone()
        },
        file_name,
        events: feed.events.len() as i64,
        repeating: feed.events.iter().filter(|e| e.is_repeating).count() as i64,
        first_ms: feed.dates.first().map(|o| o.start_ms),
        last_ms: match feed.is_endless {
            true => None,
            false => feed.dates.iter().map(|o| o.end_ms).max(),
        },
        items: items.into_iter().take(MOST_ITEMS).collect(),
        left_out,
        is_busy: looks_busy(&feed),
        replaces: None,
        ics: ics::to_keep(&text),
        problems: feed.problems,
    })
}

/// The to-dos, then the dates from today on (all of them when all is past).
fn items(feed: &Feed, today_ms: i64) -> Vec<IcsItem> {
    let todos = feed.todos.iter().map(|todo| IcsItem {
        key: todo.key.clone(),
        title: todo.title.clone(),
        location: String::new(),
        description: todo.description.clone(),
        meeting: None,
        start_ms: todo.start_ms,
        end_ms: None,
        due_ms: todo.due_ms,
        all_day: !todo.has_time,
        is_todo: true,
        task_id: None,
    });
    let is_over = feed.dates.iter().all(|o| o.end_ms <= today_ms);
    let dates = feed.dates.iter().filter(|o| is_over || o.end_ms > today_ms);
    let dates = dates.map(|o| {
        let event = &feed.events[o.event];
        IcsItem {
            key: o.key.clone(),
            title: event.title.clone(),
            location: event.location.clone(),
            description: String::new(),
            meeting: event.meeting.clone(),
            start_ms: Some(o.start_ms),
            end_ms: Some(o.end_ms),
            due_ms: None,
            all_day: event.all_day,
            is_todo: false,
            task_id: None,
        }
    });
    todos.chain(dates).collect()
}

/// Meetings and lessons come one after the other; a conference programme has
/// many at once, and holidays last whole days.
fn looks_busy(feed: &Feed) -> bool {
    let mut end = i64::MIN;
    let (mut timed, mut at_once) = (0, 0);
    for o in &feed.dates {
        let event = &feed.events[o.event];
        if event.all_day || event.is_free || o.end_ms <= o.start_ms {
            continue;
        }
        timed += 1;
        at_once += i32::from(o.start_ms < end);
        end = end.max(o.end_ms);
    }
    timed > 0 && at_once * 5 <= timed
}

/// Fills in what the database knows: the calendar an earlier version of the
/// file is in, and the tasks made from its events.
pub fn compare(conn: &Connection, preview: &mut IcsPreview) -> AppResult<()> {
    let mut stmt = conn.prepare("SELECT max(id) FROM tasks WHERE event_key = ?1")?;
    for item in &mut preview.items {
        item.task_id = stmt.query_row([&item.key], |r| r.get(0))?;
    }
    // Most of its dates are in that calendar already.
    let keys: HashSet<&str> = preview
        .items
        .iter()
        .filter(|item| !item.is_todo)
        .map(|item| item.key.as_str())
        .collect();
    let mut stmt = conn.prepare(
        "SELECT e.calendar_id FROM calendar_events e JOIN calendars c ON c.id = e.calendar_id
         WHERE c.file_name IS NOT NULL AND e.key = ?1 GROUP BY e.calendar_id",
    )?;
    let mut shared: HashMap<i64, usize> = HashMap::new();
    for key in &keys {
        for id in stmt.query_map([key], |r| r.get(0))? {
            *shared.entry(id?).or_default() += 1;
        }
    }
    preview.replaces = shared
        .into_iter()
        .filter(|(_, count)| count * 2 >= keys.len())
        .max_by_key(|(id, count)| (*count, *id))
        .map(|(id, _)| id);
    Ok(())
}

// ---------------------------------------------------------------------------
// Keeping it

/// Keeps a file's events as a new calendar, or in the place of those of the
/// calendar they were in.
pub fn import(conn: &mut Connection, new: &CalendarImport, now_ms: i64) -> AppResult<Calendar> {
    let name = clean_name(&new.name)?;
    check_color(&new.color)?;
    let feed = read(&new.ics, now_ms);
    if !feed.is_calendar {
        return Err(AppError::invalid(
            "This file holds no calendar events. Export it again and try the new one.",
        ));
    }
    let tx = conn.transaction()?;
    let id = match new.replaces {
        Some(id) => id,
        None => {
            tx.execute(
                "INSERT INTO calendars (name, url, color, file_name, sort_order)
                 VALUES (?1, 'file:' || hex(randomblob(16)), ?2, ?3,
                         (SELECT coalesce(max(sort_order), 0) + 1 FROM calendars))",
                params![name, new.color, new.file_name],
            )?;
            tx.last_insert_rowid()
        }
    };
    let changed = tx.execute(
        "UPDATE calendars SET name = ?2, color = ?3, file_name = ?4, is_busy = ?5, source = ?6,
                fetched_at = ?7, read_on = ?8
         WHERE id = ?1 AND file_name IS NOT NULL",
        params![
            id,
            name,
            new.color,
            new.file_name,
            new.is_busy,
            new.ics,
            now_timestamp(),
            day_of_ms(now_ms).to_string()
        ],
    )?;
    if changed == 0 {
        return Err(AppError::not_found("calendar", id));
    }
    replace(&tx, id, &feed)?;
    tx.commit()?;
    get(conn, id)
}

/// Works out the dates of kept files anew where that was a week ago, so
/// repeating events go on. True when there were any.
pub fn go_on(conn: &mut Connection, today: NaiveDate, now_ms: i64) -> AppResult<bool> {
    let old = (today - Duration::days(FRESH_DAYS)).to_string();
    let files: Vec<(i64, String)> = conn
        .prepare("SELECT id, source FROM calendars WHERE source IS NOT NULL AND read_on < ?1")?
        .query_map([old], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    for (id, source) in &files {
        let feed = read(source, now_ms);
        let tx = conn.transaction()?;
        replace(&tx, *id, &feed)?;
        tx.execute(
            "UPDATE calendars SET read_on = ?2 WHERE id = ?1",
            params![id, today.to_string()],
        )?;
        tx.commit()?;
    }
    Ok(!files.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::service::calendars::store::events;

    const DAY: i64 = 86_400_000;
    const NOW: i64 = 1_798_000_000_000; // 2026-12-23

    fn text(events: &str) -> IcsSource {
        let text = format!("BEGIN:VCALENDAR\nX-WR-CALNAME:Courses\n{events}END:VCALENDAR");
        IcsSource::Text { text }
    }

    fn lesson(uid: &str, day: &str) -> String {
        format!("BEGIN:VEVENT\nUID:{uid}\nSUMMARY:{uid}\nDTSTART:{day}T080000Z\nDTEND:{day}T090000Z\nEND:VEVENT\n")
    }

    fn new(preview: IcsPreview) -> CalendarImport {
        CalendarImport {
            name: preview.name,
            file_name: "courses.ics".into(),
            color: "#346db2".into(),
            is_busy: preview.is_busy,
            ics: preview.ics,
            replaces: preview.replaces,
        }
    }

    #[test]
    fn a_newer_file_replaces_the_events_of_the_last() {
        let mut conn = open_in_memory();
        let read = |conn: &Connection, events: String| {
            let mut preview = preview(text(&events), NOW, NOW - DAY).unwrap();
            compare(conn, &mut preview).unwrap();
            preview
        };
        let first = read(
            &conn,
            lesson("Optics", "20270105") + &lesson("Lab", "20270106"),
        );
        assert_eq!((first.events, first.is_busy), (2, true));
        assert_eq!(first.replaces, None);
        let calendar = import(&mut conn, &new(first), NOW).unwrap();
        assert_eq!(calendar.url, "");

        // Optics has moved, Lab is gone, Statistics is new.
        let second = read(
            &conn,
            lesson("Optics", "20270107") + &lesson("Statistics", "20270108"),
        );
        assert_eq!(second.replaces, Some(calendar.id));
        let again = import(&mut conn, &new(second), NOW).unwrap();
        assert_eq!((again.id, again.event_count), (calendar.id, 2));
        let titles: Vec<_> = events(&conn, NOW, NOW + 60 * DAY).unwrap();
        let titles: Vec<_> = titles.iter().map(|e| e.title.as_str()).collect();
        assert_eq!(titles, ["Optics", "Statistics"]);

        let other = read(&conn, lesson("Talk", "20270105"));
        assert_eq!(other.replaces, None);
    }

    #[test]
    fn a_programme_does_not_look_busy() {
        let at_once = lesson("A", "20270105") + &lesson("B", "20270105") + &lesson("C", "20270105");
        assert!(!preview(text(&at_once), NOW, NOW).unwrap().is_busy);
    }

    #[test]
    fn repeating_events_of_a_file_go_on() {
        let mut conn = open_in_memory();
        let weekly = "BEGIN:VEVENT\nUID:w\nSUMMARY:Weekly\nDTSTART:20261201T080000Z\n\
                      RRULE:FREQ=WEEKLY\nEND:VEVENT\n";
        let found = preview(text(weekly), NOW, NOW).unwrap();
        assert_eq!((found.repeating, found.last_ms), (1, None));
        import(&mut conn, &new(found), NOW).unwrap();
        let later = NOW + 3 * 366 * DAY;
        let count = |conn: &Connection| events(conn, later, later + 28 * DAY).unwrap().len();
        assert_eq!(count(&conn), 0);
        let then = NaiveDate::from_ymd_opt(2199, 1, 1).unwrap();
        assert!(go_on(&mut conn, then, later).unwrap());
        assert_eq!(count(&conn), 4);
        assert!(!go_on(&mut conn, then, later).unwrap());
    }

    #[test]
    fn files_that_are_none() {
        let page = b"<html>".to_vec();
        let page = IcsSource::Bytes {
            name: "a.ics".into(),
            bytes: page,
        };
        assert!(preview(page, NOW, NOW).is_err());
        let folder = std::env::temp_dir().to_string_lossy().into_owned();
        assert!(preview(IcsSource::Path { path: folder }, NOW, NOW).is_err());
        let huge = IcsSource::Text {
            text: "x".repeat(MAX_BYTES + 1),
        };
        assert!(preview(huge, NOW, NOW).is_err());
    }
}
