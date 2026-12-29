//! All of today in one number, and what could wait when that is too much.
//! What counts is in `domain::today_hours`; everything that says how long
//! today is reads it here.

use std::collections::HashSet;

use chrono::{Duration, NaiveDate};
use rusqlite::Connection;
use serde::Serialize;
use specta::Type;

use super::today::{lines, ProjectLine};
use super::work::Estimates;
use crate::domain::time_parse::minutes_between;
use crate::domain::today_hours::{beside_line, leave_out, Listed};
use crate::entity::task::Task;
use crate::errors::AppResult;
use crate::service::capacity::CapacityTable;
use crate::service::submissions::projects::sent;
use crate::service::tasks::query::{self, TaskView};

const WHOLE_DAY: i64 = 24 * 60; // minutes
const LOOK_AHEAD: i64 = 14; // days, for one to move work to

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HoursTask {
    pub id: i64,
    pub title: String,
    pub minutes: i64, // 0: nobody said how long it takes
    pub start_time: Option<String>,
    pub project_id: Option<i64>,
    pub done: bool,
}

/// The tasks to do another day so that the rest of today fits, or, when it
/// cannot, comes closer to it.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Leftover {
    pub ids: Vec<i64>,  // with subtasks planned for today
    pub tops: Vec<i64>, // without those, as in `titles`
    pub titles: Vec<String>,
    pub minutes: i64, // what they take
    pub still: i64,   // what stays too much without them
    pub date: String, // the next day with time, 'YYYY-MM-DD'
}

/// Why what is too much cannot go to another day.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum Stays {
    Needed,   // important, or due by the next day with time
    Timed,    // at a time of day
    Projects, // the safety line of the projects asks for it today
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TodayHours {
    /// The one number: the projects' shares and `tasks`.
    pub minutes: i64,
    pub done_minutes: i64,
    pub tasks: Vec<HoursTask>, // those beside the safety line
    pub unestimated: Vec<HoursTask>,
    /// What is over the daily time, or over 24 hours when none is set.
    pub too_much: i64,
    pub leftover: Option<Leftover>,
    pub stays: Stays,     // means something when it is too much
    pub next_day: String, // the next one with time, 'YYYY-MM-DD'
}

fn listed(conn: &Connection, tasks: &[Task]) -> AppResult<Vec<Listed>> {
    let mut stmt = conn.prepare("SELECT id FROM modules WHERE budget_minutes > 0")?;
    let budgeted: HashSet<i64> = stmt
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    let slot = |t: &Task| minutes_between(t.start_time.as_deref()?, t.end_time.as_deref()?);
    Ok(tasks
        .iter()
        .map(|t| Listed {
            id: t.id,
            parent: t.parent_id,
            project: t.project_id,
            estimate: t.estimate_minutes,
            slot: slot(t).unwrap_or(0),
            has_budget: t.module_id.is_some_and(|m| budgeted.contains(&m)),
            done: t.done_at.is_some(),
        })
        .collect())
}

fn total(shares: &[ProjectLine], listed: &[Listed]) -> i64 {
    let in_line = shares.iter().map(|p| p.project_id).collect();
    let beside: i64 = beside_line(listed, &in_line)
        .0
        .iter()
        .map(|t| t.minutes)
        .sum();
    shares.iter().map(|p| p.minutes).sum::<i64>() + beside
}

pub(super) fn today_hours(
    conn: &Connection,
    day: NaiveDate,
    shares: &[ProjectLine],
    capacity: &CapacityTable,
) -> AppResult<TodayHours> {
    let my_day = query::list(conn, TaskView::MyDay, &day.to_string())?;
    let listed = listed(conn, &my_day)?;
    let in_line = shares.iter().map(|p| p.project_id).collect();
    let (beside, unestimated) = beside_line(&listed, &in_line);
    let task = |id: i64, minutes: i64| {
        let found = my_day.iter().find(|t| t.id == id);
        found.map(|t| HoursTask {
            id,
            title: t.title.clone(),
            minutes,
            start_time: t.start_time.clone(),
            project_id: t.project_id,
            done: t.done_at.is_some(),
        })
    };
    let tasks: Vec<_> = beside
        .iter()
        .filter_map(|b| task(b.id, b.minutes))
        .collect();
    let done = tasks.iter().filter(|t| t.done).map(|t| t.minutes);
    let minutes = total(shares, &listed);
    let time = capacity.on(day).unwrap_or(WHOLE_DAY);
    let too_much = (minutes - time).max(0);
    let next = (1..=LOOK_AHEAD)
        .map(|days| day + Duration::days(days))
        .find(|day| capacity.on(*day) != Some(0))
        .unwrap_or(day + Duration::days(1));
    let (leftover, stays) = match too_much {
        0 => (None, Stays::Projects),
        _ => leftover(conn, day, next, time, &my_day, &listed, capacity)?,
    };
    Ok(TodayHours {
        minutes,
        done_minutes: shares.iter().map(|p| p.done_minutes).sum::<i64>() + done.sum::<i64>(),
        unestimated: unestimated.iter().filter_map(|id| task(*id, 0)).collect(),
        tasks,
        too_much,
        leftover,
        stays,
        next_day: next.to_string(),
    })
}

/// The open tasks that something they belong to needs by `date`: the parent task's
/// due date, the end of their phase or the project's deadline (see `work` for
/// a project whose paper is sent).
fn bound_by(conn: &Connection, date: &str) -> AppResult<HashSet<i64>> {
    let sent: Vec<String> = sent(conn)?.iter().map(i64::to_string).collect();
    let sent = sent.join(", ");
    let mut stmt = conn.prepare(&format!(
        "SELECT t.id FROM tasks t
         LEFT JOIN tasks parent ON parent.id = t.parent_id
         LEFT JOIN modules m ON m.id = t.module_id
         LEFT JOIN projects p ON p.id = t.project_id
         WHERE t.done_at IS NULL
           AND (parent.due_date <= ?1
                OR (m.end_date <= ?1
                    AND NOT (m.end_date <= p.deadline AND p.id IN ({sent})) IS TRUE)
                OR (p.deadline <= ?1 AND p.id NOT IN ({sent})))"
    ))?;
    let ids = stmt.query_map([date], |r| r.get(0))?;
    Ok(ids.collect::<Result<_, _>>()?)
}

/// Only tasks the user planned for today by hand can wait: not one that is
/// important, needed by `to`, has a time of day, or is done.
fn leftover(
    conn: &Connection,
    day: NaiveDate,
    to: NaiveDate,
    time: i64,
    my_day: &[Task],
    listed: &[Listed],
    capacity: &CapacityTable,
) -> AppResult<(Option<Leftover>, Stays)> {
    let (today, date) = (day.to_string(), to.to_string());
    let is_planned = |t: &Task| t.scheduled_date.as_deref() == Some(&today) && t.done_at.is_none();
    let bound = bound_by(conn, &date)?;
    let is_needed = |t: &Task| {
        t.is_important
            || bound.contains(&t.id)
            || t.due_date
                .as_deref()
                .is_some_and(|due| due <= date.as_str())
    };
    let can_wait = |t: &Task| t.start_time.is_none() && !is_needed(t);
    let under = |id: i64| my_day.iter().filter(move |s| s.parent_id == Some(id));
    let is_listed = |id: i64| my_day.iter().any(|t| t.id == id);
    // A task goes with its subtasks.
    let with_subtasks = |out: &[i64]| -> Vec<i64> {
        out.iter()
            .flat_map(|id| {
                let planned = under(*id).filter(|s| is_planned(s)).map(|s| s.id);
                std::iter::once(*id).chain(planned)
            })
            .collect()
    };
    let takes_time = |t: &Task| {
        t.estimate_minutes.is_some() || under(t.id).any(|s| s.estimate_minutes.is_some())
    };
    let movable: Vec<i64> = my_day
        .iter()
        .filter(|t| t.parent_id.is_none_or(|parent| !is_listed(parent)))
        .filter(|t| is_planned(t) && can_wait(t) && takes_time(t))
        .filter(|t| under(t.id).all(|s| s.done_at.is_some() || can_wait(s)))
        .map(|t| t.id)
        .collect();

    let minutes_without = |out: &[i64]| -> AppResult<i64> {
        let gone = with_subtasks(out);
        let shares = lines(conn, day, &Estimates::load_if(conn, &gone, to)?, capacity)?;
        let is_gone = |t: &Listed| {
            out.contains(&t.id) || t.parent.is_some_and(|parent| out.contains(&parent))
        };
        let rest: Vec<Listed> = listed.iter().filter(|t| !is_gone(t)).cloned().collect();
        Ok(total(&shares, &rest))
    };
    let out = leave_out(&movable, time, minutes_without)?;
    let open = |t: &&Task| t.done_at.is_none();
    let stays = if my_day
        .iter()
        .filter(open)
        .any(|t| takes_time(t) && is_needed(t))
    {
        Stays::Needed
    } else if my_day.iter().filter(open).any(|t| t.start_time.is_some()) {
        Stays::Timed
    } else {
        Stays::Projects
    };
    if out.is_empty() {
        return Ok((None, stays));
    }
    let still = (minutes_without(&out)? - time).max(0);
    let title = |id: &i64| my_day.iter().find(|t| t.id == *id).map(|t| t.title.clone());
    let minutes = |id: &i64| {
        let own = my_day.iter().find(|t| t.id == *id);
        let of_subtasks: i64 = under(*id).filter_map(|s| s.estimate_minutes).sum();
        own.and_then(|t| t.estimate_minutes)
            .unwrap_or(0)
            .max(of_subtasks)
    };
    let leftover = Leftover {
        titles: out.iter().filter_map(title).collect(),
        ids: with_subtasks(&out),
        tops: out.clone(),
        minutes: out.iter().map(minutes).sum(),
        still,
        date,
    };
    Ok((Some(leftover), stays))
}

#[cfg(test)]
mod tests {
    use super::super::today::today_line;
    use super::*;
    use crate::db::open_in_memory;
    use crate::service::capacity::set_override;
    use crate::service::projects::mutation::{self as projects, ProjectInput};
    use crate::service::tasks::mutation::create_on_day;
    use crate::service::tasks::schedule::{schedule, schedule_all};
    use rusqlite::params;

    const TODAY: &str = "2026-12-28"; // a Monday
    const TOMORROW: &str = "2026-12-29";

    fn planned(conn: &Connection, title: &str, minutes: i64) -> i64 {
        let id = create_on_day(conn, title, TODAY).unwrap().id;
        conn.execute(
            "UPDATE tasks SET estimate_minutes = ?2, sort_order = ?1 WHERE id = ?1",
            params![id, minutes],
        )
        .unwrap();
        id
    }

    fn project(conn: &mut Connection, deadline: &str) -> i64 {
        let input = ProjectInput {
            name: "paper".into(),
            color: "#3b82f6".into(),
            start_date: None,
            deadline: Some(deadline.into()),
            buffer_days: 0,
            is_archived: false,
        };
        projects::create(conn, &input, "blank", None).unwrap().id
    }

    #[test]
    fn one_number_for_projects_and_other_tasks() {
        let mut conn = open_in_memory();
        let p = project(&mut conn, TOMORROW);
        // 4h over two days: 2h today.
        projects::add_task(&conn, p, None, "draft", &Some("4h".into())).unwrap();
        planned(&conn, "reply", 30);
        let line = today_line(&conn, TODAY).unwrap();
        assert_eq!((line.minutes, line.hours.minutes), (120, 150));
        // Without a daily time nothing is too much.
        assert_eq!((line.hours.too_much, line.hours.leftover), (0, None));
    }

    #[test]
    fn what_can_wait_makes_the_day_fit_once_it_is_moved() {
        let mut conn = open_in_memory();
        set_override(&conn, TODAY, Some(120)).unwrap();
        set_override(&conn, TOMORROW, Some(0)).unwrap(); // a rest day
        let p = project(&mut conn, "2027-02-01");
        planned(&conn, "first", 60);
        let of_project = projects::add_task(&conn, p, None, "figure", &Some("2h".into())).unwrap();
        schedule(&conn, of_project.id, Some(TODAY.into())).unwrap();
        let due = planned(&conn, "due today", 45);
        conn.execute(
            "UPDATE tasks SET due_date = ?2 WHERE id = ?1",
            params![due, TODAY],
        )
        .unwrap();
        let last = planned(&conn, "last", 30);

        let hours = today_line(&conn, TODAY).unwrap().hours;
        assert_eq!((hours.minutes, hours.too_much), (255, 135));
        let left = hours.leftover.unwrap();
        assert_eq!(left.date, "2026-12-30"); // not the rest day
        assert!(left.titles.contains(&"figure".to_string()));
        assert!(left.minutes >= 120, "{left:?}");
        assert!(!left.ids.contains(&due) && left.ids.len() <= 2, "{left:?}");

        schedule_all(&mut conn, &left.ids, &left.date).unwrap();
        let after = today_line(&conn, TODAY).unwrap().hours;
        assert_eq!((after.too_much, after.leftover), (0, None));
        assert!(after.minutes <= 120 && last > 0);
    }

    #[test]
    fn no_offer_when_all_of_it_must_be_today() {
        let conn = open_in_memory();
        set_override(&conn, TODAY, Some(60)).unwrap();
        let id = planned(&conn, "group meeting", 90);
        conn.execute("UPDATE tasks SET start_time = '16:00' WHERE id = ?1", [id])
            .unwrap();
        let hours = today_line(&conn, TODAY).unwrap().hours;
        assert_eq!((hours.too_much, hours.leftover), (30, None));
        assert_eq!(hours.stays, Stays::Timed);
    }

    #[test]
    fn important_and_soon_due_tasks_stay_and_the_rest_still_helps() {
        let conn = open_in_memory();
        set_override(&conn, TODAY, Some(60)).unwrap();
        let star = planned(&conn, "star", 90);
        let soon = planned(&conn, "due tomorrow", 90);
        let free = planned(&conn, "free", 30);
        conn.execute("UPDATE tasks SET is_important = 1 WHERE id = ?1", [star])
            .unwrap();
        conn.execute(
            "UPDATE tasks SET due_date = ?2 WHERE id = ?1",
            params![soon, TOMORROW],
        )
        .unwrap();
        let hours = today_line(&conn, TODAY).unwrap().hours;
        let left = hours.leftover.unwrap();
        assert_eq!((left.ids, left.minutes), (vec![free], 30));
        assert_eq!((hours.stays, left.still), (Stays::Needed, 120));
        assert_eq!(hours.next_day, TOMORROW);
    }

    #[test]
    fn work_does_not_wait_past_what_it_is_for() {
        let mut conn = open_in_memory();
        set_override(&conn, TODAY, Some(60)).unwrap();
        for day in [TOMORROW, "2026-12-30"] {
            set_override(&conn, day, Some(0)).unwrap(); // rest days
        }
        let offer = |conn: &Connection| today_line(conn, TODAY).unwrap().hours.leftover;
        // Its project is due before there is time again.
        let p = project(&mut conn, "2026-12-30");
        let write = projects::add_task(&conn, p, None, "write", &Some("3h".into())).unwrap();
        schedule(&conn, write.id, Some(TODAY.into())).unwrap();
        assert_eq!(offer(&conn), None);
        conn.execute("UPDATE projects SET deadline = '2027-02-01'", [])
            .unwrap();
        assert!(offer(&conn).is_some_and(|left| left.ids == [write.id]));
        // Nor past the end of its phase, or the due date of its parent.
        conn.execute(
            "INSERT INTO modules (id, project_id, name, end_date) VALUES (99, ?1, 'writing', '2026-12-30')",
            [p],
        )
        .unwrap();
        conn.execute("UPDATE tasks SET module_id = 99 WHERE id = ?1", [write.id])
            .unwrap();
        assert_eq!(offer(&conn), None);
        conn.execute("UPDATE modules SET end_date = NULL", [])
            .unwrap();
        let parent = create_on_day(&conn, "paper", TOMORROW).unwrap().id;
        conn.execute(
            "UPDATE tasks SET due_date = '2026-12-30', scheduled_date = NULL WHERE id = ?1",
            [parent],
        )
        .unwrap();
        conn.execute(
            "UPDATE tasks SET parent_id = ?2 WHERE id = ?1",
            params![write.id, parent],
        )
        .unwrap();
        assert_eq!(offer(&conn), None);
    }
}
