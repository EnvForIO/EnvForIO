//! The meetings that take time off a day: events of the shown calendars that
//! "count as busy time". Not all-day ones, those marked free, or those that
//! are a planned task by now, as that task has its own time.

use std::collections::HashMap;

use chrono::NaiveDate;
use rusqlite::Connection;

use crate::domain::busy::minutes_per_day;
use crate::errors::AppResult;

pub fn minutes(conn: &Connection) -> AppResult<HashMap<NaiveDate, i64>> {
    let mut stmt = conn.prepare(
        "SELECT e.start_ms, e.end_ms
         FROM calendar_events e JOIN calendars c ON c.id = e.calendar_id
         WHERE c.is_busy = 1 AND c.is_visible = 1 AND e.all_day = 0 AND e.is_free = 0
           AND NOT EXISTS (SELECT 1 FROM tasks t
                           WHERE t.event_key = e.key AND t.scheduled_date IS NOT NULL)",
    )?;
    let meetings = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(minutes_per_day(meetings.collect::<Result<_, _>>()?))
}
