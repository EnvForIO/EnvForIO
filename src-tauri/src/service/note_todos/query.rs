//! Which to-dos My Day shows.

use std::cmp::Reverse;

use chrono::NaiveDate;

use crate::domain::notes::todos::{title_of, Todo};
use crate::entity::note_todo::{NoteTodo, NoteTodos, TodoPlace};
use crate::service::notes::{Body, Listed, Notes};

/// More are counted, not shown: nobody reads on, and a folder can have
/// thousands from years before.
const MOST: usize = 200;

pub fn list(notes: &Notes, today: NaiveDate) -> NoteTodos {
    let is_now = |day: &crate::domain::notes::todos::Day| {
        day.date == today || (day.is_due && day.date < today)
    };
    let planned = notes.planned(|day| day.date <= today);
    let (mut now, mut earlier): (Vec<_>, Vec<_>) = planned
        .iter()
        .flat_map(|listed| listed.todos.iter().map(move |todo| (listed, todo)))
        .partition(|(_, todo)| todo.day.as_ref().is_some_and(is_now));
    // Stable: those of one day stay in the order of the notes.
    let date = |todo: &Todo| todo.day.map(|day| day.date);
    now.sort_by_key(|(_, todo)| date(todo));
    earlier.sort_by_key(|(_, todo)| Reverse(date(todo)));
    let count = |all: &[_]| u32::try_from(all.len()).unwrap_or(u32::MAX);
    let (now_count, earlier_count) = (count(&now), count(&earlier));
    now.truncate(MOST);
    earlier.truncate(MOST);

    let ticked = notes.ticked(today);
    let done: Vec<_> = ticked
        .iter()
        .flat_map(|listed| listed.todos.iter().map(move |todo| (listed, todo)))
        .collect();
    let shown = now.iter().chain(&earlier).chain(&done);
    notes.show_lines(shown.map(|(listed, _)| (listed.path.as_str(), &listed.body)));
    NoteTodos {
        now: all(&now),
        now_count,
        earlier: all(&earlier),
        earlier_count,
        done: all(&done),
    }
}

fn all(found: &[(&Listed, &Todo)]) -> Vec<NoteTodo> {
    let found = found.iter();
    found
        .map(|(listed, todo)| told(&listed.path, &listed.body, todo))
        .collect()
}

pub fn told(path: &str, body: &Body, todo: &Todo) -> NoteTodo {
    let words = &body.text[todo.words.clone()];
    NoteTodo {
        place: TodoPlace {
            path: path.to_string(),
            version: format!("{:016x}", body.version),
            line: u32::try_from(todo.line).unwrap_or(u32::MAX),
            words: words.to_string(),
            is_done: todo.is_done,
        },
        title: title_of(words),
        day: todo.day.map(|day| day.date.to_string()),
        is_due: todo.day.is_some_and(|day| day.is_due),
        section: todo.section.clone(),
    }
}
