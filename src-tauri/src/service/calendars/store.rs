//! The stored dates of the calendars' events: written whole after each
//! download or import, and read for the calendar.

use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::ics::Feed;
use crate::entity::calendar::{CalendarEvent, EventDetails};
use crate::errors::{AppError, AppResult};

/// The dates of `feed` replace those of the calendar.
pub fn store(conn: &mut Connection, id: i64, feed: &Feed, now: &str) -> AppResult<()> {
    let tx = conn.transaction()?;
    replace(&tx, id, feed)?;
    tx.execute(
        "UPDATE calendars SET fetched_at = ?2, error = NULL WHERE id = ?1",
        params![id, now],
    )?;
    tx.commit()?;
    Ok(())
}

/// Inside a transaction of the caller's.
pub fn replace(tx: &Connection, id: i64, feed: &Feed) -> AppResult<()> {
    tx.execute("DELETE FROM calendar_events WHERE calendar_id = ?1", [id])?;
    tx.execute("DELETE FROM calendar_details WHERE calendar_id = ?1", [id])?;
    let mut details = tx.prepare(
        "INSERT INTO calendar_details (calendar_id, description, organizer, meeting, page, zone)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )?;
    let mut date = tx.prepare(
        "INSERT INTO calendar_events (calendar_id, title, location, start_ms, end_ms, all_day,
                                      details_id, key, is_free)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
    )?;
    let mut rows = vec![None; feed.events.len()]; // of the events that have a date
    for o in &feed.dates {
        let e = &feed.events[o.event];
        let row = match rows[o.event] {
            Some(row) => row,
            None => {
                details.execute(params![
                    id,
                    e.description,
                    e.organizer,
                    e.meeting,
                    e.page,
                    e.zone
                ])?;
                *rows[o.event].insert(tx.last_insert_rowid())
            }
        };
        date.execute(params![
            id, e.title, e.location, o.start_ms, o.end_ms, e.all_day, row, o.key, e.is_free
        ])?;
    }
    Ok(())
}

/// Events of visible calendars overlapping `from_ms`..`to_ms`, soonest first.
pub fn events(conn: &Connection, from_ms: i64, to_ms: i64) -> AppResult<Vec<CalendarEvent>> {
    let mut stmt = conn.prepare(
        "SELECT e.id, e.calendar_id, c.color, e.title, e.location, e.start_ms, e.end_ms, e.all_day,
                (SELECT max(t.id) FROM tasks t WHERE t.event_key = e.key AND e.key <> '')
         FROM calendar_events e JOIN calendars c ON c.id = e.calendar_id
         WHERE c.is_visible = 1 AND e.start_ms < ?2 AND max(e.end_ms, e.start_ms + 1) > ?1
         ORDER BY e.all_day DESC, e.start_ms, e.end_ms",
    )?;
    let rows = stmt.query_map(params![from_ms, to_ms], |r| {
        Ok(CalendarEvent {
            id: r.get(0)?,
            calendar_id: r.get(1)?,
            color: r.get(2)?,
            title: r.get(3)?,
            location: r.get(4)?,
            start_ms: r.get(5)?,
            end_ms: r.get(6)?,
            all_day: r.get(7)?,
            task_id: r.get(8)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn details(conn: &Connection, event: i64) -> AppResult<EventDetails> {
    // LEFT JOIN: events of before 0031 have none until the next download.
    conn.query_row(
        "SELECT c.name, coalesce(d.description, ''), coalesce(d.organizer, ''),
                d.meeting, d.page, d.zone, e.key
         FROM calendar_events e JOIN calendars c ON c.id = e.calendar_id
         LEFT JOIN calendar_details d ON d.id = e.details_id
         WHERE e.id = ?1",
        [event],
        |r| {
            Ok(EventDetails {
                calendar: r.get(0)?,
                description: r.get(1)?,
                organizer: r.get(2)?,
                meeting: r.get(3)?,
                page: r.get(4)?,
                zone: r.get(5)?,
                key: r.get(6)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| AppError::not_found("event", event))
}
