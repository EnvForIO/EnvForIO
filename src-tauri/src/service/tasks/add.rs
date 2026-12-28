//! Adding a task from an add field: into a list or a project, with the day
//! and the estimate the field read off the end of the title ("send draft due
//! fri", see `src/pages/tasks/read-title.ts`). One call, so one undo.

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use specta::Type;

use super::mutation::create;
use super::query::{self, TaskView};
use crate::entity::task::Task;
use crate::errors::AppResult;
use crate::service::validate::{check_date, estimate_minutes};
use crate::service::{ideas, projects};

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewTask {
    pub title: String,
    pub view: TaskView, // the list it is added in; not used with a project
    pub project_id: Option<i64>,
    pub module_id: Option<i64>,
    #[serde(default)]
    pub idea_id: Option<i64>, // a todo of this idea; it goes to the idea's project
    pub scheduled_date: Option<String>, // None = what the list gives it
    pub due_date: Option<String>,
    pub estimate: Option<String>, // typed, e.g. "1h30m"
}

pub fn add(conn: &Connection, new: &NewTask, today: &str) -> AppResult<Task> {
    // All checked before anything is written.
    check_date(&new.scheduled_date)?;
    check_date(&new.due_date)?;
    let minutes = estimate_minutes(&new.estimate)?;
    let project_id = match new.idea_id {
        Some(idea) => ideas::query::get(conn, idea)?.project_id,
        None => new.project_id,
    };
    let task = match project_id {
        Some(project) => {
            projects::mutation::add_task(conn, project, new.module_id, &new.title, &new.estimate)?
        }
        None => create(conn, &new.title, new.view, today)?,
    };
    conn.execute(
        "UPDATE tasks SET scheduled_date = coalesce(?2, scheduled_date), due_date = ?3,
             estimate_minutes = ?4, idea_id = ?5 WHERE id = ?1",
        params![
            task.id,
            new.scheduled_date,
            new.due_date,
            minutes,
            new.idea_id
        ],
    )?;
    query::get(conn, task.id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    const TODAY: &str = "2026-11-20";

    fn new(title: &str) -> NewTask {
        NewTask {
            title: title.into(),
            view: TaskView::MyDay,
            project_id: None,
            module_id: None,
            idea_id: None,
            scheduled_date: None,
            due_date: None,
            estimate: None,
        }
    }

    #[test]
    fn a_day_from_the_title_goes_over_the_lists_own() {
        let conn = open_in_memory();
        let due = NewTask {
            due_date: Some("2026-11-27".into()),
            estimate: Some("2h".into()),
            ..new("14:00 send draft")
        };
        let t = add(&conn, &due, TODAY).unwrap();
        assert_eq!(t.title, "send draft");
        assert_eq!(t.start_time.as_deref(), Some("14:00"));
        // Added in My Day, so it is for today as well.
        assert_eq!(t.scheduled_date.as_deref(), Some(TODAY));
        assert_eq!(t.due_date.as_deref(), Some("2026-11-27"));
        assert_eq!(t.estimate_minutes, Some(120));

        let later = NewTask {
            scheduled_date: Some("2026-11-21".into()),
            ..new("call Ann")
        };
        let t = add(&conn, &later, TODAY).unwrap();
        assert_eq!(t.scheduled_date.as_deref(), Some("2026-11-21"));
    }

    #[test]
    fn a_todo_of_an_idea_knows_it() {
        let mut conn = open_in_memory();
        let idea = ideas::mutation::create(&mut conn, "idea").unwrap().id;
        let todo = NewTask {
            idea_id: Some(idea),
            view: TaskView::Tasks,
            estimate: Some("2h".into()),
            ..new("plot")
        };
        add(&conn, &todo, TODAY).unwrap();
        let todos = ideas::notes::todos(&conn, idea).unwrap();
        assert_eq!(todos[0].estimate_minutes, Some(120));
        assert_eq!(todos[0].scheduled_date, None);
        let nowhere = NewTask {
            idea_id: Some(99),
            ..new("x")
        };
        assert!(add(&conn, &nowhere, TODAY).is_err());
    }

    #[test]
    fn a_wrong_estimate_adds_nothing() {
        let conn = open_in_memory();
        let bad = NewTask {
            estimate: Some("soon".into()),
            ..new("x")
        };
        assert!(add(&conn, &bad, TODAY).is_err());
        assert!(query::list(&conn, TaskView::Tasks, TODAY)
            .unwrap()
            .is_empty());
    }
}
