//! Events and to-dos as tasks. A task remembers the event it was made from
//! (`tasks.event_key`), so making it again moves it to the event's new time
//! instead of adding a second one. Its words stay the user's.

use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::day::now_timestamp;
use crate::entity::calendar::EventTask;
use crate::errors::{AppError, AppResult};
use crate::service::validate::{check_date, check_time, clean_name};

/// The tasks these events are already.
pub fn known(conn: &Connection, tasks: &[EventTask]) -> AppResult<Vec<i64>> {
    let mut ids = Vec::new();
    for task in tasks {
        ids.extend(task_of(conn, &task.key)?);
    }
    Ok(ids)
}

fn task_of(conn: &Connection, key: &str) -> AppResult<Option<i64>> {
    Ok(conn
        .query_row(
            "SELECT id FROM tasks WHERE event_key = ?1 ORDER BY id DESC LIMIT 1",
            [key],
            |r| r.get(0),
        )
        .optional()?)
}

/// Adds the tasks, or updates those that are there: all, or none when one fails.
pub fn put(conn: &mut Connection, tasks: &[EventTask]) -> AppResult<()> {
    let tx = conn.transaction()?;
    for task in tasks {
        let title = clean_name(&task.title)?;
        check_date(&task.date)?;
        check_date(&task.due)?;
        check_time(task.start.as_deref())?;
        check_time(task.end.as_deref())?;
        if task.key.is_empty() {
            return Err(AppError::invalid(
                "The event is gone. Open the calendar again.",
            ));
        }
        let now = now_timestamp();
        let id = match task_of(&tx, &task.key)? {
            Some(id) => id,
            None => {
                tx.execute(
                    "INSERT INTO tasks (title, note, event_key, sort_order, created_at, updated_at)
                     VALUES (?1, ?2, ?3, (SELECT coalesce(max(sort_order), 0) + 1 FROM tasks),
                             ?4, ?4)",
                    params![title, task.note, task.key, now],
                )?;
                tx.last_insert_rowid()
            }
        };
        tx.execute(
            "UPDATE tasks SET scheduled_date = ?2, start_time = ?3, end_time = ?4,
                    estimate_minutes = ?5, due_date = ?6, updated_at = ?7
             WHERE id = ?1",
            params![
                id,
                task.date,
                task.start,
                task.end,
                task.minutes,
                task.due,
                now
            ],
        )?;
    }
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::service::tasks::query;
    use crate::service::undo::UndoStack;

    fn talk(date: &str, start: &str) -> EventTask {
        EventTask {
            key: "talk@example.org".into(),
            title: "Talk".into(),
            note: String::new(),
            date: Some(date.into()),
            start: Some(start.into()),
            end: None,
            minutes: Some(60),
            due: None,
        }
    }

    #[test]
    fn the_same_event_is_one_task() {
        let mut conn = open_in_memory();
        let mut undo = UndoStack::default();
        let first = [talk("2027-01-05", "10:00")];
        undo.change(&mut conn, "Import", &[], |db| put(db, &first))
            .unwrap();
        let ids = known(&conn, &first).unwrap();
        conn.execute("UPDATE tasks SET title = 'My talk'", [])
            .unwrap();

        let moved = [talk("2027-01-06", "00:00")];
        undo.change(&mut conn, "Import", &ids, |db| put(db, &moved))
            .unwrap();
        assert_eq!(known(&conn, &moved).unwrap(), ids);
        let task = query::get(&conn, ids[0]).unwrap();
        assert_eq!(task.title, "My talk"); // the user's words
        assert_eq!(task.scheduled_date.as_deref(), Some("2027-01-06"));

        undo.undo(&mut conn).unwrap();
        let task = query::get(&conn, ids[0]).unwrap();
        assert_eq!(task.start_time.as_deref(), Some("10:00"));

        assert!(put(&mut conn, &[talk("2027-01-05", "9:00")]).is_err());
        assert!(put(&mut conn, &[talk("Tuesday", "09:00")]).is_err());
    }
}
