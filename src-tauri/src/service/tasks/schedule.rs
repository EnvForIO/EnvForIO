//! Putting tasks on the calendar.
//!
//! Which day a task is on is `query::IN_DAYS`. "To plan" is every open task
//! that is not on today and has no day to come: never planned, or planned for
//! a day that has passed.

use std::collections::HashSet;

use rusqlite::{params, Connection};

use super::query::{self, TaskView, IN_DAYS};
use crate::domain::day::now_timestamp;
use crate::domain::time_parse::minutes_between;
use crate::entity::task::{Task, TASK_COLUMNS};
use crate::errors::{AppError, AppResult};
use crate::service::validate::{check_date, check_time};

const ORDER: &str = "ORDER BY (t.done_at IS NOT NULL), t.is_pinned DESC, t.sort_order, t.id";

/// The tasks on the days `from..=to`. One planned in the range and due in
/// it comes back once; the calendar draws it on both days.
pub fn in_range(conn: &Connection, from: &str, to: &str) -> AppResult<Vec<Task>> {
    let sql = format!("SELECT {TASK_COLUMNS} FROM tasks t WHERE {IN_DAYS} {ORDER}");
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![from, to], Task::from_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Open tasks to plan, the soonest due first, then those of projects (they
/// feed the safety line). A task planned for a past day and not finished
/// comes back here rather than moving to today by itself. One that is due
/// today or overdue is on today already, see `query::list`. A subtask with no
/// dates of its own is planned with its parent, so only the parent is here.
pub fn unscheduled(conn: &Connection, today: &str) -> AppResult<Vec<Task>> {
    let sql = format!(
        "SELECT {TASK_COLUMNS} FROM tasks t
         WHERE (t.scheduled_date IS NULL OR t.scheduled_date < ?1) AND t.done_at IS NULL
           AND NOT (t.parent_id IS NOT NULL AND t.scheduled_date IS NULL AND t.due_date IS NULL)
         ORDER BY t.due_date IS NULL, t.due_date, (t.project_id IS NULL), t.sort_order, t.id"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![today], Task::from_row)?;
    let mut tasks: Vec<Task> = rows.collect::<Result<_, _>>()?;
    let on_today: HashSet<i64> = query::list(conn, TaskView::MyDay, today)?
        .iter()
        .map(|t| t.id)
        .collect();
    tasks.retain(|t| !on_today.contains(&t.id));
    Ok(tasks)
}

/// Schedule a task on a day, or take it off the calendar with None.
pub fn schedule(conn: &Connection, id: i64, date: Option<String>) -> AppResult<Task> {
    check_date(&date)?;
    let changed = conn.execute(
        "UPDATE tasks SET scheduled_date = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, date, now_timestamp()],
    )?;
    if changed == 0 {
        return Err(AppError::not_found("task", id));
    }
    query::get(conn, id)
}

/// Puts a task at `start` ('HH:MM') of a day; it keeps its length. None takes
/// its time away.
pub fn place(conn: &Connection, id: i64, date: &str, start: Option<&str>) -> AppResult<Task> {
    check_time(start)?;
    let task = schedule(conn, id, Some(date.to_string()))?;
    let length = task
        .start_time
        .as_deref()
        .zip(task.end_time.as_deref())
        .and_then(|(from, to)| minutes_between(from, to));
    // A slot that would go past midnight ends there.
    let end = match (start, length) {
        (Some(start), Some(length)) => {
            let from = minutes_between("00:00", start).unwrap_or(0);
            let to = (from + length).min(24 * 60 - 1);
            Some(format!("{:02}:{:02}", to / 60, to % 60))
        }
        _ => None,
    };
    // Without a time, what was its slot is still how long it takes.
    conn.execute(
        "UPDATE tasks SET start_time = ?2, end_time = ?3,
                estimate_minutes = coalesce(estimate_minutes, ?4)
         WHERE id = ?1",
        params![id, start, end, length.filter(|_| start.is_none())],
    )?;
    query::get(conn, id)
}

/// Schedule several tasks on one day: all of them, or none when one fails.
pub fn schedule_all(conn: &mut Connection, ids: &[i64], date: &str) -> AppResult<()> {
    let tx = conn.transaction()?;
    for id in ids {
        schedule(&tx, *id, Some(date.to_string()))?;
    }
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::service::tasks::mutation::{create, create_due, create_on_day, set_done};

    const TODAY: &str = "2026-11-20";

    #[test]
    fn scheduling_moves_tasks_between_the_pool_and_days() {
        let conn = open_in_memory();
        let a = create(&conn, "read paper", TaskView::Tasks, TODAY).unwrap();
        let b = create_on_day(&conn, "lab meeting", "2026-11-21").unwrap();
        let due = create_due(&conn, "submit", "2026-11-25").unwrap();

        let pool = |today: &str| -> Vec<i64> {
            unscheduled(&conn, today)
                .unwrap()
                .into_iter()
                .map(|t| t.id)
                .collect()
        };
        // Dated first. "lab meeting" is planned for tomorrow, so it is not here.
        assert_eq!(pool(TODAY), [due.id, a.id]);
        // Once its day has passed unfinished, a planned task is back in the pool.
        assert_eq!(pool("2026-11-22"), [due.id, b.id, a.id]);
        assert_eq!(b.scheduled_date.as_deref(), Some("2026-11-21"));

        schedule(&conn, a.id, Some("2026-11-20".into())).unwrap();
        let week: Vec<_> = in_range(&conn, "2026-11-16", "2026-11-22")
            .unwrap()
            .into_iter()
            .map(|t| t.title)
            .collect();
        assert_eq!(week.len(), 2);
        assert!(in_range(&conn, "2026-11-23", "2026-11-29")
            .unwrap()
            .iter()
            .any(|t| t.id == due.id));

        set_done(&conn, due.id, true).unwrap();
        assert!(pool(TODAY).is_empty());
        schedule(&conn, a.id, None).unwrap();
        assert_eq!(pool(TODAY), [a.id]);
        assert!(schedule(&conn, a.id, Some("soon".into())).is_err());

        // A subtask without dates goes with its parent; one planned for a
        // day that passed needs planning on its own.
        let sub = crate::service::tasks::mutation::add_subtask(&conn, a.id, "part", &None).unwrap();
        assert_eq!(pool(TODAY), [a.id]);
        schedule(&conn, sub.id, Some("2026-11-19".into())).unwrap();
        assert_eq!(pool(TODAY), [a.id, sub.id]);
    }

    #[test]
    fn several_tasks_move_to_a_day_together_or_not_at_all() {
        let mut conn = open_in_memory();
        let a = create_on_day(&conn, "a", "2026-11-18").unwrap().id;
        let b = create_on_day(&conn, "b", "2026-11-19").unwrap().id;
        assert!(schedule_all(&mut conn, &[a, 999], TODAY).is_err());
        assert_eq!(unscheduled(&conn, TODAY).unwrap().len(), 2);
        schedule_all(&mut conn, &[a, b], TODAY).unwrap();
        assert!(unscheduled(&conn, TODAY).unwrap().is_empty());
    }

    #[test]
    fn a_task_put_at_another_time_keeps_its_length() {
        let conn = open_in_memory();
        let id = create_on_day(&conn, "14:00-15:30 seminar", TODAY)
            .unwrap()
            .id;
        let slot = |t: Task| (t.start_time, t.end_time);
        let time = |t: &str| Some(t.to_string());
        let task = place(&conn, id, "2026-11-21", Some("09:15")).unwrap();
        assert_eq!(task.scheduled_date.as_deref(), Some("2026-11-21"));
        assert_eq!(slot(task), (time("09:15"), time("10:45")));
        let late = place(&conn, id, TODAY, Some("23:00")).unwrap();
        assert_eq!(slot(late), (time("23:00"), time("23:59")));

        place(&conn, id, TODAY, Some("10:00")).unwrap();
        let untimed = place(&conn, id, TODAY, None).unwrap();
        assert_eq!(untimed.estimate_minutes, Some(59));
        assert_eq!(slot(untimed), (None, None));
        assert!(place(&conn, id, TODAY, Some("9:00")).is_err());
    }
}
