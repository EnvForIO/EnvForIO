//! Changing a to-do from My Day. Each is one change to undo.

use chrono::NaiveDate;

use super::query::told;
use crate::config::AppState;
use crate::domain::notes::todos::{self, title_of, with_day, Said};
use crate::entity::note_todo::{TodoChange, TodoOutcome, TodoPlace};
use crate::errors::{AppError, AppResult};
use crate::service::notes::{At, LineChange, LineEdit, Notes};
use crate::service::tasks::add::{self, NewTask};
use crate::service::tasks::query::TaskView;

pub fn place(place: &TodoPlace) -> At {
    At {
        path: place.path.clone(),
        version: u64::from_str_radix(&place.version, 16).unwrap_or(0),
        line: place.line as usize,
        said: Said {
            is_done: place.is_done,
            words: place.words.clone(),
        },
    }
}

pub fn change(
    state: &AppState,
    notes: &Notes,
    asked: &TodoPlace,
    change: &TodoChange,
    today: NaiveDate,
) -> AppResult<TodoOutcome> {
    let at = place(asked);
    let ticked = |is_done: bool| {
        move |said: &Said| Said {
            is_done,
            ..said.clone()
        }
    };
    let on = |day: Option<NaiveDate>| {
        move |said: &Said| Said {
            words: with_day(&said.words, day),
            ..said.clone()
        }
    };
    let changed = match change {
        TodoChange::Tick => notes.change_todo(&at, today, ticked(true)),
        TodoChange::Untick => notes.change_todo(&at, today, ticked(false)),
        TodoChange::Move { day } => {
            let day = day.parse();
            let day = day.map_err(|e| AppError::fault(format!("no day to move to: {e}")))?;
            notes.change_todo(&at, today, on(Some(day)))
        }
        TodoChange::MakeTask => notes.change_todo(&at, today, on(None)),
    }?;
    let edit = match changed {
        LineChange::Done(edit) => edit,
        LineChange::Reworded(path, body, todo) => {
            return Ok(match todo.is_done && !at.said.is_done {
                true => TodoOutcome::Already,
                false => TodoOutcome::Reworded {
                    now: told(&path, &body, &todo),
                },
            })
        }
        LineChange::Already => return Ok(TodoOutcome::Already),
        LineChange::Gone => return Ok(TodoOutcome::Gone),
    };
    let label = match change {
        TodoChange::Tick => "Tick to-do",
        TodoChange::Untick => "Untick to-do",
        TodoChange::Move { .. } => "Move to-do",
        TodoChange::MakeTask => return make_task(state, notes, edit, today),
    };
    let undo = state.undo_stack().line_changed(label, edit);
    Ok(TodoOutcome::Changed { undo })
}

/// The line has lost its day already. When there can be no task, it gets it
/// back.
fn make_task(
    state: &AppState,
    notes: &Notes,
    edit: LineEdit,
    today: NaiveDate,
) -> AppResult<TodoOutcome> {
    let words = &edit.was.words;
    let day = todos::day_of(words);
    let task = NewTask {
        title: title_of(words),
        view: TaskView::MyDay, // where it was
        project_id: None,
        module_id: None,
        idea_id: None,
        scheduled_date: None,
        due_date: day.filter(|day| day.is_due).map(|day| day.date.to_string()),
        estimate: None,
    };
    let note = notes.wiki_to(&edit.path).map(|link| format!("[[{link}]]"));
    let made = {
        let mut db = state.db();
        let mut stack = state.undo_stack();
        let made = stack.change(&mut db, "Make it a task", &[], |db| {
            let tx = db.transaction()?;
            let task = add::add(&tx, &task, &today.to_string())?;
            tx.execute(
                "UPDATE tasks SET note = ?2 WHERE id = ?1",
                (task.id, note.unwrap_or_default()),
            )?;
            Ok(tx.commit()?)
        });
        made.map(|()| stack.with_line(edit.clone()))
    };
    match made {
        Ok(undo) => Ok(TodoOutcome::Changed { undo }),
        Err(e) => {
            if let Err(why) = notes.put_back(&edit, today) {
                log::error!("a line stays without its day: {why}");
            }
            Err(e)
        }
    }
}
