//! Undo against the real schema.

use rusqlite::params;
use rusqlite::types::Value;

use super::*;
use crate::db::open_in_memory;
use crate::domain::paper_ref::PaperMeta;
use crate::entity::paper::PaperRelation;
use crate::entity::task::Task;
use crate::service::tasks::many::{self, TaskChange};
use crate::service::tasks::mutation::{self as tasks, add_subtask, create, delete, set_done};
use crate::service::tasks::partial::complete_partially;
use crate::service::tasks::query::{self, TaskView};
use crate::service::{ideas, papers, projects};

fn undo(stack: &mut UndoStack, conn: &mut Connection) -> String {
    let undone = stack.undo(conn).unwrap().unwrap();
    [
        undone.what,
        undone.note.map_or(String::new(), |note| note.english()),
    ]
    .join(" ")
    .trim()
    .into()
}

/// Why the next undo fails.
fn refusal(stack: &mut UndoStack, conn: &mut Connection) -> String {
    stack.undo(conn).unwrap_err().to_string()
}

fn count(conn: &Connection, what: &str) -> i64 {
    let sql = format!("SELECT count(*) FROM {what}");
    conn.query_row(&sql, [], |r| r.get(0)).unwrap()
}

fn add(conn: &mut Connection, stack: &mut UndoStack, title: &str) -> Task {
    let add = |db: &mut Connection| create(db, title, TaskView::Tasks, "2026-11-20");
    stack.change(conn, "Add task", &[], add).unwrap()
}

fn rename(conn: &mut Connection, stack: &mut UndoStack, id: i64, title: &str) {
    let edit = |db: &mut Connection| {
        let sql = "UPDATE tasks SET title = ?2, updated_at = 'now' WHERE id = ?1";
        Ok(db.execute(sql, params![id, title])?)
    };
    stack.change(conn, "Edit task", &[id], edit).unwrap();
}

/// Deletes a row the way the commands do.
fn remove(conn: &mut Connection, stack: &mut UndoStack, table: &str, id: i64) -> i64 {
    let delete = |db: &Connection| match table {
        "tasks" => delete(db, id),
        "ideas" => ideas::mutation::delete(db, id),
        "papers" => papers::mutation::delete(db, id),
        "idea_steps" => ideas::parts::delete_step(db, id),
        "idea_links" => ideas::parts::delete_link(db, id),
        "idea_problems" => ideas::notes::delete_problem(db, id),
        "idea_logs" => ideas::notes::delete_log(db, id),
        _ => projects::mutation::delete_module(db, id),
    };
    stack.remove(conn, table, table, id, delete).unwrap()
}

/// Every row of the tables an idea, a paper or a module touches.
fn everything(conn: &Connection) -> String {
    [
        "ideas",
        "idea_tags",
        "idea_steps",
        "idea_links",
        "idea_problems",
        "idea_logs",
        "idea_papers",
        "papers",
        "modules",
        "tasks",
        "time_entries",
        "jobs",
    ]
    .iter()
    .map(|table| {
        let sql = format!("SELECT * FROM {table} ORDER BY rowid");
        let mut stmt = conn.prepare(&sql).unwrap();
        let n = stmt.column_count();
        let rows: Vec<Vec<Value>> = stmt
            .query_map([], |r| (0..n).map(|i| r.get(i)).collect())
            .unwrap()
            .map(Result::unwrap)
            .collect();
        format!("{table} {rows:?}\n")
    })
    .collect()
}

fn paper() -> PaperMeta {
    PaperMeta {
        title: "Paper".into(),
        doi: Some("10.1/x".into()),
        ..PaperMeta::default()
    }
}

/// An idea with one of everything, in a project, with a paper on it.
fn full_idea(conn: &mut Connection) -> (i64, i64, i64) {
    conn.execute_batch(
        "INSERT INTO projects (id, name, created_at, updated_at) VALUES (1, 'P', '', '');
         INSERT INTO modules (id, project_id, name) VALUES (1, 1, 'Phase 1');",
    )
    .unwrap();
    let idea = ideas::mutation::create(conn, "Idea").unwrap().id;
    ideas::parts::add_usual_steps(conn, idea, &ideas::parts::USUAL_STEPS).unwrap();
    ideas::mutation::set_project(conn, idea, Some(1)).unwrap();
    let tag = ideas::mutation::create_tag(conn, "hot", "#ff0000")
        .unwrap()
        .id;
    conn.execute("INSERT INTO idea_tags VALUES (?1, ?2)", params![idea, tag])
        .unwrap();
    ideas::parts::add_link(conn, idea, "Code", "https://example.org").unwrap();
    ideas::notes::add_problem(conn, idea, "It diverges").unwrap();
    ideas::notes::add_log(conn, idea, "Started", "2026-12-01").unwrap();
    ideas::notes::add_todo(conn, idea, "Run it", None).unwrap();
    let todo = ideas::notes::todos(conn, idea).unwrap()[0].id;
    let sub = add_subtask(conn, todo, "Seed 1", &None).unwrap();
    timer::start(conn, sub.id).unwrap();
    timer::stop(conn).unwrap();
    conn.execute("UPDATE tasks SET module_id = 1", []).unwrap();
    let paper = papers::mutation::insert(conn, &paper()).unwrap().id;
    papers::mutation::link(conn, idea, paper, PaperRelation::Inspiration, "why").unwrap();
    (idea, paper, tag)
}

// ---------------------------------------------------------------------------
// Edited and added tasks

#[test]
fn undo_goes_back_step_by_step() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let t = add(&mut conn, &mut stack, "draft");
    let sub = stack
        .change(&mut conn, "Add subtask", &[], |db| {
            add_subtask(db, t.id, "outline", &None)
        })
        .unwrap();
    stack
        .change(&mut conn, "Complete task", &[t.id], |db| {
            set_done(db, t.id, true) // finishes the subtask too
        })
        .unwrap();
    remove(&mut conn, &mut stack, "tasks", t.id);
    assert_eq!(count(&conn, "tasks"), 0);

    assert_eq!(undo(&mut stack, &mut conn), "tasks");
    let back = query::get(&conn, t.id).unwrap();
    assert_eq!(
        (back.title.as_str(), back.subtask_count, back.subtasks_done),
        ("draft", 1, 1)
    );
    assert_eq!(undo(&mut stack, &mut conn), "Complete task");
    assert!(query::get(&conn, t.id).unwrap().done_at.is_none());
    assert!(query::get(&conn, sub.id).unwrap().done_at.is_none());
    undo(&mut stack, &mut conn);
    undo(&mut stack, &mut conn);
    assert_eq!(count(&conn, "tasks"), 0);
    assert_eq!(stack.undo(&mut conn).unwrap(), None);
}

#[test]
fn an_edit_undone_keeps_what_came_after_it() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let t = add(&mut conn, &mut stack, "draft");
    rename(&mut conn, &mut stack, t.id, "final");
    add_subtask(&conn, t.id, "outline", &None).unwrap();
    timer::start(&conn, t.id).unwrap();
    conn.execute(
        "UPDATE time_entries SET started_at = '2026-11-20T10:00:00Z'",
        [],
    )
    .unwrap();
    timer::stop(&conn).unwrap();
    let minutes = query::get(&conn, t.id).unwrap().actual_minutes;

    undo(&mut stack, &mut conn);
    let now = query::get(&conn, t.id).unwrap();
    assert_eq!((now.title.as_str(), now.subtask_count), ("draft", 1));
    assert_eq!((now.actual_minutes, minutes.is_some()), (minutes, true));
    assert_eq!(count(&conn, "time_entries"), 1);
    // Undoing the creation would take all that along.
    assert!(refusal(&mut stack, &mut conn).contains("used since"));
    assert_eq!(count(&conn, "tasks"), 2);
}

#[test]
fn a_change_made_since_is_not_overwritten() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let t = add(&mut conn, &mut stack, "draft");
    rename(&mut conn, &mut stack, t.id, "final");
    conn.execute("UPDATE tasks SET title = 'newer'", [])
        .unwrap();
    assert!(refusal(&mut stack, &mut conn).contains("Edit task (it has been changed"));
    assert_eq!(query::get(&conn, t.id).unwrap().title, "newer");
}

#[test]
fn a_task_that_got_the_id_of_another_is_left_alone() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let idea = ideas::mutation::create(&mut conn, "Idea").unwrap().id;
    let t = add(&mut conn, &mut stack, "draft");
    rename(&mut conn, &mut stack, t.id, "final");
    remove(&mut conn, &mut stack, "tasks", t.id);
    ideas::notes::add_todo(&conn, idea, "Run it", None).unwrap(); // not recorded
    let todo = ideas::notes::todos(&conn, idea).unwrap()[0].id;
    assert_eq!(todo, t.id);

    undo(&mut stack, &mut conn);
    let title = |conn: &Connection, id| query::get(conn, id).unwrap().title;
    assert_eq!(title(&conn, todo), "Run it");
    assert_eq!(title(&conn, t.id + 1), "final");
    undo(&mut stack, &mut conn); // the older changes follow it to its new id
    assert_eq!(title(&conn, t.id + 1), "draft");
    undo(&mut stack, &mut conn);
    assert_eq!(count(&conn, "tasks"), 1);
    assert_eq!(title(&conn, todo), "Run it");
}

#[test]
fn undoing_a_creation_leaves_a_task_that_got_its_id() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let t = add(&mut conn, &mut stack, "draft");
    delete(&conn, t.id).unwrap(); // as deleting its project does
    create(&conn, "other", TaskView::Tasks, "2026-11-20").unwrap();
    assert!(refusal(&mut stack, &mut conn)
        .contains("\"draft\" was deleted since, so there is nothing left to undo"));
    assert_eq!(count(&conn, "tasks"), 1);
}

#[test]
fn a_split_and_a_new_order_are_one_step_each() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let t = add(&mut conn, &mut stack, "draft");
    let u = add(&mut conn, &mut stack, "other");
    conn.execute("UPDATE tasks SET estimate_minutes = 120", [])
        .unwrap();
    let before = everything(&conn);
    stack
        .change(&mut conn, "Split task", &[t.id], |db| {
            complete_partially(db, t.id, "45m", "2026-11-20")
        })
        .unwrap();
    assert_eq!(count(&conn, "tasks"), 3);
    undo(&mut stack, &mut conn);
    assert_eq!(everything(&conn), before);

    let ids = [t.id, u.id];
    stack
        .change(&mut conn, "Reorder tasks", &ids, |db| {
            tasks::reorder(db, &ids)
        })
        .unwrap();
    assert_ne!(everything(&conn), before);
    undo(&mut stack, &mut conn);
    assert_eq!(everything(&conn), before);
}

#[test]
fn undoing_complete_keeps_the_time_worked() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let t = add(&mut conn, &mut stack, "draft");
    timer::start(&conn, t.id).unwrap();
    let done = |db: &mut Connection| set_done(db, t.id, true);
    stack
        .change(&mut conn, "Complete task", &[t.id], done)
        .unwrap();
    undo(&mut stack, &mut conn);
    let now = query::get(&conn, t.id).unwrap();
    assert!(now.done_at.is_none() && now.actual_minutes.is_some());
    assert!(timer::running(&conn).unwrap().is_none());
    assert_eq!(count(&conn, "time_entries"), 1);
}

// ---------------------------------------------------------------------------
// Deleted rows

#[test]
fn what_was_deleted_comes_back_whole() {
    let mut conn = open_in_memory();
    let (idea, paper, _) = full_idea(&mut conn);
    let first = |conn: &Connection, table: &str| -> i64 {
        let sql = format!("SELECT min(id) FROM {table}");
        conn.query_row(&sql, [], |r| r.get(0)).unwrap()
    };
    let before = everything(&conn);
    for (table, id) in [
        ("ideas", idea),
        ("papers", paper),
        ("modules", 1),
        ("tasks", first(&conn, "tasks")),
        ("idea_steps", first(&conn, "idea_steps")),
        ("idea_links", first(&conn, "idea_links")),
        ("idea_problems", first(&conn, "idea_problems")),
        ("idea_logs", first(&conn, "idea_logs")),
    ] {
        let mut stack = UndoStack::default();
        remove(&mut conn, &mut stack, table, id);
        assert_ne!(everything(&conn), before, "{table}");
        assert_eq!(undo(&mut stack, &mut conn), table);
        assert_eq!(everything(&conn), before, "{table}");
    }
}

#[test]
fn a_running_timer_comes_back_stopped() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let t = add(&mut conn, &mut stack, "draft");
    let other = add(&mut conn, &mut stack, "other");
    timer::start(&conn, t.id).unwrap();
    conn.execute(
        "UPDATE time_entries SET started_at = '2026-11-20T10:00:00Z'",
        [],
    )
    .unwrap();
    remove(&mut conn, &mut stack, "tasks", t.id);
    timer::start(&conn, other.id).unwrap(); // gets the same session id

    undo(&mut stack, &mut conn);
    assert_eq!(timer::running(&conn).unwrap().unwrap().task_id, other.id);
    assert_eq!(count(&conn, "time_entries"), 2);
    // The time until the deletion counts.
    assert!(query::get(&conn, t.id).unwrap().actual_minutes > Some(0));
}

#[test]
fn an_id_used_again_is_left_alone() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let (idea, paper, _) = full_idea(&mut conn);
    let step = ideas::query::steps(&conn, idea).unwrap()[0].id;
    remove(&mut conn, &mut stack, "idea_steps", step);
    remove(&mut conn, &mut stack, "ideas", idea);
    let newer = ideas::mutation::create(&mut conn, "Newer").unwrap().id;
    assert_eq!(newer, idea);
    ideas::parts::add_usual_steps(&mut conn, newer, &ideas::parts::USUAL_STEPS).unwrap(); // take the ids too

    undo(&mut stack, &mut conn);
    let title = |id: i64| ideas::query::get(&conn, id).unwrap().title;
    assert_eq!(
        (title(newer), title(newer + 1)),
        ("Newer".into(), "Idea".into())
    );
    assert_eq!(ideas::notes::logs(&conn, newer + 1).unwrap().len(), 1);
    assert_eq!(papers::query::paper_ideas(&conn, paper).unwrap().len(), 1);
    // The step deleted before goes to its own idea, not to the newer one.
    undo(&mut stack, &mut conn);
    for id in [newer, newer + 1] {
        assert_eq!(ideas::query::steps(&conn, id).unwrap().len(), 8);
    }
}

#[test]
fn what_is_gone_in_the_meantime_is_not_missed() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let (idea, paper, tag) = full_idea(&mut conn);
    remove(&mut conn, &mut stack, "modules", 1);
    remove(&mut conn, &mut stack, "ideas", idea);
    ideas::mutation::delete_tag(&conn, tag).unwrap();
    papers::mutation::delete(&conn, paper).unwrap();
    projects::mutation::delete(&conn, 1).unwrap();
    // Others get their ids: the idea must not end up with those.
    assert_eq!(
        ideas::mutation::create_tag(&conn, "cold", "#0000ff")
            .unwrap()
            .id,
        tag
    );
    conn.execute(
        "INSERT INTO projects (id, name, created_at, updated_at) VALUES (1, 'Q', 'later', '')",
        [],
    )
    .unwrap();

    undo(&mut stack, &mut conn);
    let back = ideas::query::get(&conn, idea).unwrap();
    assert!(back.tags.is_empty() && back.project_id.is_none());
    assert_eq!(count(&conn, "tasks WHERE project_id IS NOT NULL"), 0);
    // The module's project is gone: say so instead of doing nothing.
    assert!(refusal(&mut stack, &mut conn).contains(
        "\"Phase 1\" cannot come back without its project, which is deleted. \
         Add it to another project instead"
    ));
}

// ---------------------------------------------------------------------------
// Failing, and undoing out of order

#[test]
fn a_failed_undo_is_kept_and_does_not_block_older_ones() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let t = add(&mut conn, &mut stack, "draft");
    let u = add(&mut conn, &mut stack, "other");
    rename(&mut conn, &mut stack, t.id, "final");
    conn.execute("UPDATE tasks SET title = 'newer' WHERE id = ?1", [t.id])
        .unwrap();
    let before = everything(&conn);
    assert!(refusal(&mut stack, &mut conn).contains("changed or deleted since"));
    assert_eq!(everything(&conn), before);

    assert_eq!(undo(&mut stack, &mut conn), "Add task");
    assert!(query::get(&conn, u.id).is_err());
    assert!(refusal(&mut stack, &mut conn).contains("used since"));
    // Once nothing is in its way, it works after all.
    conn.execute("UPDATE tasks SET title = 'final'", [])
        .unwrap();
    assert_eq!(undo(&mut stack, &mut conn), "Edit task");
    assert_eq!(undo(&mut stack, &mut conn), "Add task");
    assert_eq!(stack.undo(&mut conn).unwrap(), None);
}

#[test]
fn a_deletion_that_cannot_be_undone_does_not_hold_back_what_it_held() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    full_idea(&mut conn);
    let t = create(&conn, "draft", TaskView::Tasks, "").unwrap().id;
    let place = "UPDATE tasks SET project_id = 1, module_id = 1 WHERE id = ?1";
    conn.execute(place, [t]).unwrap();
    remove(&mut conn, &mut stack, "tasks", t);
    remove(&mut conn, &mut stack, "modules", 1);
    projects::mutation::delete(&conn, 1).unwrap();

    assert!(refusal(&mut stack, &mut conn)
        .contains("cannot come back without its project, which is deleted"));
    assert_eq!(undo(&mut stack, &mut conn), "tasks");
    let back = query::get(&conn, t).unwrap();
    assert_eq!((back.project_id, back.module_id), (None, None));
}

#[test]
fn a_paper_added_again_does_not_keep_the_old_one_away() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let (idea, old, _) = full_idea(&mut conn);
    conn.execute("UPDATE papers SET notes = 'mine'", [])
        .unwrap();
    remove(&mut conn, &mut stack, "ideas", idea);
    remove(&mut conn, &mut stack, "papers", old);
    let again = papers::mutation::insert(&conn, &paper()).unwrap().id;

    let told = undo(&mut stack, &mut conn);
    assert_eq!(
        told,
        "papers Its DOI did not come back: another paper has it now."
    );
    let doi = |conn: &Connection, id| papers::query::get(conn, id).unwrap().doi;
    assert_eq!(doi(&conn, again).as_deref(), Some("10.1/x"));
    assert_eq!(doi(&conn, old + 1), None);
    assert_eq!(papers::query::get(&conn, old + 1).unwrap().notes, "mine");
    undo(&mut stack, &mut conn);
    assert_eq!(papers::query::paper_ideas(&conn, old + 1).unwrap().len(), 1);
}

#[test]
fn a_task_comes_back_to_where_its_idea_is_now() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let (idea, ..) = full_idea(&mut conn);
    let todo = ideas::notes::todos(&conn, idea).unwrap()[0].id;
    let sub = todo + 1;
    conn.execute(
        "INSERT INTO projects (id, name, created_at, updated_at) VALUES (2, 'B', 'b', '')",
        [],
    )
    .unwrap();
    for (row, project) in [(sub, 2), (todo, 1)] {
        remove(&mut conn, &mut stack, "tasks", row);
        ideas::mutation::set_project(&conn, idea, Some(project)).unwrap();
        undo(&mut stack, &mut conn);
        for id in [todo, sub] {
            let t = query::get(&conn, id).unwrap();
            assert_eq!((t.project_id, t.module_id), (Some(project), None));
        }
    }
}

#[test]
fn an_older_deletion_can_be_undone_by_itself() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let a = add(&mut conn, &mut stack, "a");
    let b = add(&mut conn, &mut stack, "b");
    let first = remove(&mut conn, &mut stack, "tasks", a.id);
    let second = remove(&mut conn, &mut stack, "tasks", b.id);
    assert_eq!(stack.latest(), Some(second));

    stack.undo_one(&mut conn, first).unwrap();
    assert_eq!(query::get(&conn, a.id).unwrap().title, "a");
    assert!(query::get(&conn, b.id).is_err());
    assert!(stack.undo_one(&mut conn, first).is_err()); // only once
    undo(&mut stack, &mut conn);
    assert_eq!(count(&conn, "tasks"), 2);
}

#[test]
fn deletions_that_belong_together_go_back_in_order() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let (idea, paper, _) = full_idea(&mut conn);
    let before = everything(&conn);
    let first = remove(&mut conn, &mut stack, "papers", paper);
    let second = remove(&mut conn, &mut stack, "ideas", idea);
    // Alone, the paper would come back without its place in the idea.
    let why = stack.undo_one(&mut conn, first).unwrap_err().to_string();
    assert!(why.contains("undo \"ideas\" first"), "{why}");
    stack.undo_one(&mut conn, second).unwrap();
    stack.undo_one(&mut conn, first).unwrap();
    assert_eq!(everything(&conn), before);
}

/// A run of three hours with a result; returns its id.
fn add_run(conn: &Connection, started_at: i64) -> i64 {
    conn.execute(
        "INSERT INTO jobs (machine_kind, machine_name, pid, name, gpus, started_at,
                           last_seen_at, ended_at, result)
         VALUES ('ssh', 'lab', 7, 'train.py', '0', ?1, ?1 + 10800000, ?1 + 10800000, 'it helps')",
        params![started_at],
    )
    .unwrap();
    conn.last_insert_rowid()
}

#[test]
fn a_result_outlives_its_idea_and_goes_back_to_it() {
    let (mut conn, mut stack) = (open_in_memory(), UndoStack::default());
    let (idea, _, _) = full_idea(&mut conn);
    let (kept, moved, gone) = (add_run(&conn, 1), add_run(&conn, 2), add_run(&conn, 3));
    conn.execute("UPDATE jobs SET idea_id = ?1", params![idea])
        .unwrap();
    let before = everything(&conn);

    remove(&mut conn, &mut stack, "ideas", idea);
    assert_eq!(
        count(&conn, "jobs WHERE result = 'it helps' AND idea_id IS NULL"),
        3
    );
    undo(&mut stack, &mut conn);
    assert_eq!(everything(&conn), before);

    // Meanwhile one goes to another idea, and one makes way for a new run
    // that gets its id.
    remove(&mut conn, &mut stack, "ideas", idea);
    let other = ideas::mutation::create(&mut conn, "Other").unwrap().id;
    conn.execute(
        "UPDATE jobs SET idea_id = ?1 WHERE id = ?2",
        params![other, moved],
    )
    .unwrap();
    conn.execute("DELETE FROM jobs WHERE id = ?1", params![gone])
        .unwrap();
    assert_eq!(add_run(&conn, 4), gone);
    undo(&mut stack, &mut conn);
    let title = |job: i64| -> Option<String> {
        conn.query_row(
            "SELECT i.title FROM jobs j LEFT JOIN ideas i ON i.id = j.idea_id WHERE j.id = ?1",
            params![job],
            |r| r.get(0),
        )
        .unwrap()
    };
    assert_eq!(title(kept).as_deref(), Some("Idea"));
    assert_eq!(title(moved).as_deref(), Some("Other"));
    assert_eq!(title(gone), None);
}

// ---------------------------------------------------------------------------
// Several tasks at once

/// Tasks a, b (with a subtask) and c, and what one change to all did.
fn three(conn: &mut Connection, stack: &mut UndoStack) -> [i64; 4] {
    let [a, b, c] = ["a", "b", "c"].map(|title| add(conn, stack, title).id);
    let sub = add_subtask(conn, b, "of b", &None).unwrap().id;
    [a, b, sub, c]
}

#[test]
fn several_tasks_change_and_come_back_in_one_step() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let ids = three(&mut conn, &mut stack);
    let before = everything(&conn);
    let changes = [
        TaskChange::Plan {
            date: Some("2026-11-21".into()),
        },
        TaskChange::Done { done: true },
        TaskChange::Important { important: true },
    ];
    for change in changes {
        let run = |db: &mut Connection| many::change(db, &ids, &change);
        stack
            .change(&mut conn, &change.label(ids.len()), &ids, run)
            .unwrap();
        assert_ne!(everything(&conn), before);
        assert!(undo(&mut stack, &mut conn).ends_with("4 tasks"));
        assert_eq!(everything(&conn), before);
    }
}

#[test]
fn a_change_that_fails_on_the_third_task_changes_none() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let [a, b, _, _] = three(&mut conn, &mut stack);
    let (before, latest) = (everything(&conn), stack.latest());
    let ids = [a, b, 999];
    let done = TaskChange::Done { done: true };
    let run = |db: &mut Connection| many::change(db, &ids, &done);
    assert!(stack.change(&mut conn, "Complete", &ids, run).is_err());
    let delete = |db: &Connection| many::delete(db, &ids);
    assert!(stack
        .remove_all(&mut conn, "Delete", "tasks", &ids, delete)
        .is_err());
    assert_eq!(everything(&conn), before);
    assert_eq!(stack.latest(), latest);
}

#[test]
fn one_undo_brings_back_all_that_were_deleted() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let [a, b, sub, c] = three(&mut conn, &mut stack);
    let before = everything(&conn);
    // The subtask is picked along with its task.
    let ids = [c, sub, b];
    let delete = |db: &Connection| many::delete(db, &ids);
    let change = stack
        .remove_all(&mut conn, "Delete 3 tasks", "tasks", &ids, delete)
        .unwrap();
    assert_eq!(count(&conn, "tasks"), 1);
    // Something else came in between.
    rename(&mut conn, &mut stack, a, "a2");
    assert_eq!(
        stack.undo_one(&mut conn, change).unwrap().what,
        "Delete 3 tasks"
    );
    undo(&mut stack, &mut conn);
    assert_eq!(everything(&conn), before);
}

/// Undoes the last change, does it again, and undoes that: the first and the
/// last message.
fn there_and_back(conn: &mut Connection, stack: &mut UndoStack) -> [Undone; 2] {
    let after = everything(conn);
    let undone = stack.undo(conn).unwrap().unwrap();
    let before = everything(conn);
    let redone = stack.undo_one(conn, undone.back).unwrap();
    assert!(redone.is_redo && !undone.is_redo);
    assert_eq!(everything(conn), after);
    assert_eq!(stack.latest(), Some(redone.back));
    stack.undo(conn).unwrap();
    assert_eq!(everything(conn), before);
    [undone, redone]
}

#[test]
fn an_undo_names_what_it_did_and_can_be_done_again() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    add(&mut conn, &mut stack, "send draft");
    let [undone, redone] = there_and_back(&mut conn, &mut stack);
    assert_eq!(undone.titles, ["send draft"]);
    assert_eq!(
        (undone.outcome, redone.outcome),
        (UndoOutcome::Gone, UndoOutcome::Back)
    );

    let t = add(&mut conn, &mut stack, "figures");
    add_subtask(&conn, t.id, "plot", &None).unwrap();
    stack
        .change(&mut conn, "Finish task", &[t.id], |db| {
            set_done(db, t.id, true)
        })
        .unwrap();
    let [undone, redone] = there_and_back(&mut conn, &mut stack);
    assert_eq!(undone.titles, ["figures"]); // not its subtask
    assert_eq!(
        (undone.outcome, redone.outcome),
        (UndoOutcome::Changed, UndoOutcome::Changed)
    );

    for table in ["ideas", "papers", "tasks"] {
        let (mut conn, mut stack) = (open_in_memory(), UndoStack::default());
        let (idea, paper, task) = full_idea(&mut conn);
        let id = match table {
            "ideas" => idea,
            "papers" => paper,
            _ => task,
        };
        remove(&mut conn, &mut stack, table, id);
        let [undone, redone] = there_and_back(&mut conn, &mut stack);
        assert_eq!(
            (undone.outcome, redone.outcome),
            (UndoOutcome::Back, UndoOutcome::Gone)
        );
        assert_eq!((undone.titles.len(), undone.titles), (1, redone.titles));
    }
}

#[test]
fn a_moved_deadline_and_its_phases_are_one_undo() {
    use crate::service::projects::mutation::{self, PhaseEnd, ProjectInput};
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let mut input = ProjectInput {
        name: "ICML".into(),
        color: "#3b82f6".into(),
        start_date: None,
        deadline: Some("2027-01-28".into()),
        buffer_days: 0,
        is_archived: false,
    };
    let id = mutation::create(&conn, &input, "conference", None)
        .unwrap()
        .id;
    let modules = projects::query::modules(&conn, id).unwrap();
    input.deadline = Some("2027-01-21".into());
    let phases = [PhaseEnd {
        id: modules[0].id,
        end_date: "2026-12-31".into(),
    }];
    let rows = [("projects", id), ("modules", modules[0].id)];
    stack
        .change_rows(&mut conn, "Edit project", &[], &rows, |db| {
            mutation::update(db, id, &input, &phases)
        })
        .unwrap();
    let [undone, _] = there_and_back(&mut conn, &mut stack);
    assert_eq!(undone.titles, ["ICML"]);
    let deadline = projects::query::get(&conn, id).unwrap().deadline;
    assert_eq!(deadline.as_deref(), Some("2027-01-28"));
    assert_eq!(projects::query::modules(&conn, id).unwrap(), modules);
}
