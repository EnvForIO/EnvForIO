//! The to-dos of a real folder, with the app's database beside it.

use std::fs;

use chrono::NaiveDate;
use tempfile::TempDir;

use super::mutation::change;
use super::query::list;
use super::undo::undo;
use crate::config::AppState;
use crate::entity::note_todo::{NoteTodo, TodoChange, TodoOutcome};
use crate::entity::task::Task;
use crate::service::notes::Notes;
use crate::service::tasks::query::{self, TaskView};

const LIST: &str = "\
# Checklist

- [ ] no day
- [ ] order the pump 2026-12-30

## The form
- [ ] send **the form** due 2026-12-28
- [ ] ask Ann 2026-12-29
- [ ] ask Bo 2026-12-31
- [x] done 2026-12-30
";

struct Bench {
    folder: TempDir,
    _data: TempDir,
    state: AppState,
    notes: Notes,
}

fn today() -> NaiveDate {
    "2026-12-30".parse().unwrap()
}

impl Bench {
    fn new() -> Self {
        let (folder, data) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        for (path, text) in [
            ("Checklist.md", LIST),
            ("Templates/Paper.md", "- [ ] read it 2026-12-30\n"),
        ] {
            let full = folder.path().join(path);
            fs::create_dir_all(full.parent().unwrap()).unwrap();
            fs::write(full, text).unwrap();
        }
        let notes = Notes::new(data.path().into(), |_| Ok(()), |_| {});
        let state = AppState::open_at(data.path().join("envio.db"));
        let bench = Self {
            state: state.unwrap_or_else(|_| panic!("no database")),
            folder,
            _data: data,
            notes,
        };
        let root = bench.folder.path().to_string_lossy().into_owned();
        bench.notes.use_folder(&root).unwrap();
        bench.notes.work(true); // reads the texts
        bench
    }

    fn read(&self) -> String {
        fs::read_to_string(self.folder.path().join("Checklist.md")).unwrap()
    }

    fn todo(&self, title: &str) -> NoteTodo {
        let all = list(&self.notes, today());
        let mut all = all.now.into_iter().chain(all.earlier).chain(all.done);
        all.find(|todo| todo.title == title).unwrap()
    }

    fn change(&self, title: &str, to: TodoChange) -> i64 {
        let place = self.todo(title).place;
        match change(&self.state, &self.notes, &place, &to, today()).unwrap() {
            TodoOutcome::Changed { undo } => undo,
            other => panic!("{other:?}"),
        }
    }

    fn undo(&self, id: Option<i64>) -> crate::service::undo::Undone {
        undo(&self.state, Some(&self.notes), id, today())
            .unwrap()
            .unwrap()
    }

    fn tasks(&self) -> Vec<Task> {
        query::list(&self.state.db(), TaskView::MyDay, "2026-12-30").unwrap()
    }
}

fn titles(todos: &[NoteTodo]) -> Vec<&str> {
    todos.iter().map(|todo| todo.title.as_str()).collect()
}

#[test]
fn those_whose_day_has_come() {
    let bench = Bench::new();
    let all = list(&bench.notes, today());
    assert_eq!(titles(&all.now), ["send the form", "order the pump"]);
    assert_eq!(titles(&all.earlier), ["ask Ann"]);
    assert_eq!((all.now_count, all.earlier_count), (2, 1));
    assert!(all.now[0].is_due && !all.now[1].is_due);
    assert_eq!(all.now[0].section, "The form");
    assert_eq!(all.now[1].section, "");
    let tomorrow = list(&bench.notes, "2026-12-31".parse().unwrap());
    assert_eq!(titles(&tomorrow.now), ["send the form", "ask Bo"]);
    assert_eq!(titles(&tomorrow.earlier), ["order the pump", "ask Ann"]);
}

#[test]
fn ctrl_z_goes_through_tasks_and_todos() {
    let bench = Bench::new();
    let ticked = LIST.replace("[ ] order", "[x] order");
    bench.change("order the pump", TodoChange::Tick);
    assert_eq!(bench.read(), ticked);
    assert_eq!(
        titles(&list(&bench.notes, today()).done),
        ["order the pump"]
    );
    let day = "2026-12-31".to_string();
    bench.change("send the form", TodoChange::Move { day });
    let moved = ticked.replace("due 2026-12-28", "due 2026-12-31");
    assert_eq!(bench.read(), moved);

    let undone = bench.undo(None);
    assert_eq!(undone.what, "Move to-do");
    assert_eq!(undone.titles, ["send the form"]);
    assert_eq!(bench.read(), ticked);
    let first = bench.undo(None);
    assert_eq!((first.what.as_str(), first.is_redo), ("Tick to-do", false));
    assert_eq!(bench.read(), LIST);
    assert!(list(&bench.notes, today()).done.is_empty());
    // Redo, and undo that.
    let redone = bench.undo(Some(first.back));
    assert!(redone.is_redo);
    assert_eq!(bench.read(), ticked);
    bench.undo(None);
    assert_eq!(bench.read(), LIST);
    assert!(undo(&bench.state, Some(&bench.notes), None, today())
        .unwrap()
        .is_none());
}

#[test]
fn a_task_is_made_of_one_and_back() {
    let bench = Bench::new();
    let without = LIST.replace(" due 2026-12-28", "");
    let made = bench.change("send the form", TodoChange::MakeTask);
    assert_eq!(bench.read(), without);
    let task = bench.tasks().remove(0);
    assert_eq!(task.title, "send the form");
    assert_eq!(task.note, "[[Checklist]]");
    assert_eq!(task.due_date.as_deref(), Some("2026-12-28"));
    assert_eq!(task.scheduled_date.as_deref(), Some("2026-12-30"));

    let undone = bench.undo(Some(made));
    assert_eq!(undone.titles, ["send the form"]);
    assert!(undone.note.unwrap().english().contains("Checklist"));
    assert!(bench.tasks().is_empty());
    assert_eq!(bench.read(), LIST);
    bench.undo(Some(undone.back));
    assert_eq!(bench.tasks().len(), 1);
    assert_eq!(bench.read(), without);

    // The line says something else since: then the task stays, too.
    let other = without.replace("the form**", "the forms**");
    fs::write(bench.folder.path().join("Checklist.md"), &other).unwrap();
    assert!(undo(&bench.state, Some(&bench.notes), None, today()).is_err());
    assert_eq!(bench.tasks().len(), 1);
    assert_eq!(bench.read(), other);
}

#[test]
fn a_change_that_cannot_be_undone_lets_the_one_before_through() {
    let bench = Bench::new();
    bench.change("ask Ann", TodoChange::Tick);
    bench.change("order the pump", TodoChange::Tick);
    let now = bench.read().replace("order the pump", "order two pumps");
    fs::write(bench.folder.path().join("Checklist.md"), now).unwrap();
    assert!(undo(&bench.state, Some(&bench.notes), None, today()).is_err());
    assert_eq!(bench.undo(None).titles, ["ask Ann"]);
    let left = bench.read();
    assert!(left.contains("[ ] ask Ann") && left.contains("[x] order two pumps"));
}
