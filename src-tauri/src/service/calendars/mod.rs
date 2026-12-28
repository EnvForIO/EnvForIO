//! External calendars, read-only: ICS subscriptions (Outlook / Office 365,
//! course and seminar feeds, refreshed on start and every hour) and imported
//! .ics files. This keeps the list. Downloading is in `fetch`, files in
//! `files`, the stored dates in `store`, tasks made from events in
//! `to_tasks`; parsing is `domain::ics`.

pub mod fetch;
pub mod files;
pub mod store;
pub mod to_tasks;

use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::ics::feed_url;
use crate::entity::calendar::Calendar;
use crate::errors::{AppError, AppResult};
use crate::service::validate::clean_name;

/// Occurrences are kept from this far back...
pub const KEEP_BACK_MS: i64 = 92 * 86_400_000;
/// ...to this far ahead.
pub const KEEP_AHEAD_MS: i64 = 366 * 86_400_000;

const COLUMNS: &str = "c.id, c.name, c.url, c.color, c.is_visible, c.fetched_at, c.error, \
     (SELECT count(*) FROM calendar_events e WHERE e.calendar_id = c.id), c.file_name, c.is_busy";

fn from_row(r: &rusqlite::Row) -> rusqlite::Result<Calendar> {
    let file_name: Option<String> = r.get(8)?;
    Ok(Calendar {
        id: r.get(0)?,
        name: r.get(1)?,
        url: match file_name {
            Some(_) => String::new(), // not a link, see 0031
            None => r.get(2)?,
        },
        file_name,
        color: r.get(3)?,
        is_visible: r.get(4)?,
        fetched_at: r.get(5)?,
        error: r.get(6)?,
        event_count: r.get(7)?,
        is_busy: r.get(9)?,
    })
}

fn check_color(color: &str) -> AppResult<()> {
    let ok = color.len() == 7
        && color.starts_with('#')
        && color[1..].chars().all(|c| c.is_ascii_hexdigit());
    if ok {
        Ok(())
    } else {
        Err(AppError::invalid(format!("not a color: {color}")))
    }
}

pub fn list(conn: &Connection) -> AppResult<Vec<Calendar>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM calendars c ORDER BY c.sort_order, c.id"
    ))?;
    let rows = stmt.query_map([], from_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Calendar> {
    conn.query_row(
        &format!("SELECT {COLUMNS} FROM calendars c WHERE c.id = ?1"),
        [id],
        from_row,
    )
    .optional()?
    .ok_or_else(|| AppError::not_found("calendar", id))
}

/// Subscribes to a feed. webcal:// links are kept as https://.
pub fn add(conn: &Connection, name: &str, url: &str, color: &str) -> AppResult<Calendar> {
    let name = clean_name(name)?;
    let url = feed_url(url).ok_or_else(|| {
        AppError::invalid("the link must start with https://, http:// or webcal://")
    })?;
    check_color(color)?;
    let taken: bool = conn.query_row(
        "SELECT count(*) > 0 FROM calendars WHERE url = ?1",
        [&url],
        |r| r.get(0),
    )?;
    if taken {
        return Err(AppError::invalid("this calendar is already here"));
    }
    conn.execute(
        "INSERT INTO calendars (name, url, color, sort_order)
         VALUES (?1, ?2, ?3, (SELECT coalesce(max(sort_order), 0) + 1 FROM calendars))",
        params![name, url, color],
    )?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(
    conn: &Connection,
    id: i64,
    name: &str,
    color: &str,
    visible: bool,
    busy: bool,
) -> AppResult<Calendar> {
    let name = clean_name(name)?;
    check_color(color)?;
    let changed = conn.execute(
        "UPDATE calendars SET name = ?2, color = ?3, is_visible = ?4, is_busy = ?5
         WHERE id = ?1",
        params![id, name, color, visible, busy],
    )?;
    if changed == 0 {
        return Err(AppError::not_found("calendar", id));
    }
    get(conn, id)
}

pub fn remove(conn: &Connection, id: i64) -> AppResult<()> {
    if conn.execute("DELETE FROM calendars WHERE id = ?1", [id])? == 0 {
        return Err(AppError::not_found("calendar", id));
    }
    Ok(())
}

/// A failed download: the old events stay, with the reason beside them.
pub fn set_error(conn: &Connection, id: i64, error: &str) -> AppResult<()> {
    conn.execute(
        "UPDATE calendars SET error = ?2 WHERE id = ?1",
        params![id, error],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::store::{details, events, store};
    use super::*;
    use crate::db::open_in_memory;
    use crate::domain::ics::{read, read_bytes, Feed};
    use crate::service::undo::UndoStack;

    /// A feed with an event at each of these seconds past 1970.
    fn feed(dates: &[(&str, i64)]) -> Feed {
        let events = dates.iter().map(|(title, at)| {
            format!(
                "BEGIN:VEVENT\nUID:{title}\nSUMMARY:{title}\nDESCRIPTION:About {title}\n\
                 DTSTART:19700101T0000{at:02}Z\nEND:VEVENT\n"
            )
        });
        let text = events.collect::<String>();
        read(&read_bytes(text.as_bytes()), 0, 86_400_000)
    }

    #[test]
    fn a_subscription_keeps_its_latest_download() {
        let mut conn = open_in_memory();
        let cal = add(&conn, "Lab", "webcal://example.org/lab.ics", "#0071e3").unwrap();
        assert_eq!(cal.url, "https://example.org/lab.ics");
        assert!(!cal.is_busy);
        assert!(add(&conn, "Again", "https://example.org/lab.ics", "#0071e3").is_err());
        assert!(add(&conn, "Bad", "ftp://x", "#0071e3").is_err());
        assert!(add(&conn, "Bad", "https://y", "blue").is_err());

        store(&mut conn, cal.id, &feed(&[("a", 1), ("b", 50)]), "t1").unwrap();
        store(&mut conn, cal.id, &feed(&[("c", 2)]), "t2").unwrap();
        set_error(&conn, cal.id, "timed out").unwrap();
        let now = get(&conn, cal.id).unwrap();
        assert_eq!(
            (
                now.event_count,
                now.fetched_at.as_deref(),
                now.error.as_deref()
            ),
            (1, Some("t2"), Some("timed out"))
        );
        let shown = events(&conn, 0, 10_000).unwrap();
        assert_eq!(shown[0].title, "c");
        let about = details(&conn, shown[0].id).unwrap();
        assert_eq!(
            (about.description.as_str(), about.key.as_str()),
            ("About c", "c")
        );

        // Hidden calendars show nothing; removing one removes its events.
        update(&conn, cal.id, "Lab", "#ff3b30", false, true).unwrap();
        assert!(events(&conn, 0, 10_000).unwrap().is_empty());
        remove(&conn, cal.id).unwrap();
        assert!(list(&conn).unwrap().is_empty());
    }

    #[test]
    fn a_removed_calendar_comes_back_with_its_events() {
        let mut conn = open_in_memory();
        let cal = add(&conn, "Lab", "https://example.org/lab.ics", "#0071e3").unwrap();
        store(&mut conn, cal.id, &feed(&[("a", 1), ("b", 50)]), "t1").unwrap();
        let before = events(&conn, 0, 100_000).unwrap();
        let mut undo = UndoStack::default();
        undo.remove(&mut conn, "Remove calendar", "calendars", cal.id, |db| {
            remove(db, cal.id)
        })
        .unwrap();
        assert!(events(&conn, 0, 100_000).unwrap().is_empty());
        undo.undo(&mut conn).unwrap();
        assert_eq!(events(&conn, 0, 100_000).unwrap(), before);
        assert!(details(&conn, before[0].id).is_ok());
    }
}
