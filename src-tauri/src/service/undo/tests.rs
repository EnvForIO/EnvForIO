//! Undo against the real schema.

use super::*;
use crate::db::open_in_memory;
use crate::domain::paper_ref::PaperMeta;
use crate::entity::paper::PaperRelation;
use crate::service::tasks::mutation::{add_subtask, create, delete, set_done};
use crate::service::tasks::query::{self, TaskView};
use crate::service::{ideas, papers, projects};

#[test]
fn undo_restores_deleted_tasks_with_subtasks_and_removes_created_ones() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let t = create(&conn, "draft", TaskView::Tasks, "2026-11-20").unwrap();
    stack.record_created("add", t.id);
    let sub = add_subtask(&conn, t.id, "outline", &None).unwrap();
    crate::service::timer::start(&conn, sub.id).unwrap();

    stack.record(&conn, "done", &[t.id]).unwrap();
    set_done(&conn, t.id, true).unwrap(); // finishes the subtask, stops its timer
    stack.record(&conn, "delete", &[t.id]).unwrap();
    delete(&conn, t.id).unwrap();
    assert!(query::get(&conn, sub.id).is_err());

    assert_eq!(stack.undo(&mut conn).unwrap().as_deref(), Some("delete"));
    let back = query::get(&conn, t.id).unwrap();
    assert_eq!(
        (back.title.as_str(), back.subtask_count, back.subtasks_done),
        ("draft", 1, 1)
    );
    assert!(back.done_at.is_some());
    let sessions: i64 = conn
        .query_row(
            "SELECT count(*) FROM time_entries WHERE task_id = ?1",
            params![sub.id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(sessions, 1);

    stack.undo(&mut conn).unwrap(); // un-done: the subtask is open again
    assert!(query::get(&conn, t.id).unwrap().done_at.is_none());
    assert!(query::get(&conn, sub.id).unwrap().done_at.is_none());
    stack.undo(&mut conn).unwrap(); // un-created
    assert!(query::get(&conn, t.id).is_err());
    assert_eq!(stack.undo(&mut conn).unwrap(), None);
}

/// Deletes a row the way the commands do.
fn remove(conn: &Connection, stack: &mut UndoStack, table: &str, id: i64) {
    let removed = removed::collect(conn, table, id).unwrap();
    match table {
        "ideas" => ideas::mutation::delete(conn, id),
        "papers" => papers::mutation::delete(conn, id),
        _ => projects::mutation::delete_module(conn, id),
    }
    .unwrap();
    stack.record_removed(table, removed);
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

/// An idea with one of everything, in a project, with a paper on it.
fn full_idea(conn: &mut Connection) -> (i64, i64, i64) {
    conn.execute_batch(
        "INSERT INTO projects (id, name, created_at, updated_at) VALUES (1, 'P', '', '');
         INSERT INTO modules (id, project_id, name) VALUES (1, 1, 'Phase 1');",
    )
    .unwrap();
    let idea = ideas::mutation::create(conn, "Idea").unwrap().id;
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
    let todo: i64 = conn
        .query_row(
            "SELECT id FROM tasks WHERE idea_id = ?1",
            params![idea],
            |r| r.get(0),
        )
        .unwrap();
    let sub = add_subtask(conn, todo, "Seed 1", &None).unwrap();
    crate::service::timer::start(conn, sub.id).unwrap();
    conn.execute("UPDATE tasks SET module_id = 1", []).unwrap();
    let meta = PaperMeta {
        title: "Paper".into(),
        doi: Some("10.1/x".into()),
        ..PaperMeta::default()
    };
    let paper = papers::mutation::insert(conn, &meta).unwrap().id;
    papers::mutation::link(conn, idea, paper, PaperRelation::Inspiration, "why").unwrap();
    (idea, paper, tag)
}

#[test]
fn a_deleted_idea_paper_or_module_comes_back_whole() {
    let mut conn = open_in_memory();
    let (idea, paper, _) = full_idea(&mut conn);
    let before = everything(&conn);
    for (table, id) in [("ideas", idea), ("papers", paper), ("modules", 1)] {
        let mut stack = UndoStack::default();
        remove(&conn, &mut stack, table, id);
        assert_ne!(everything(&conn), before, "{table}");
        assert_eq!(stack.undo(&mut conn).unwrap().as_deref(), Some(table));
        assert_eq!(everything(&conn), before, "{table}");
    }
}

#[test]
fn an_id_used_again_is_left_alone() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let (idea, paper, _) = full_idea(&mut conn);
    stack.record_created("older", 99);
    remove(&conn, &mut stack, "ideas", idea);
    let newer = ideas::mutation::create(&mut conn, "Newer").unwrap().id;
    assert_eq!(newer, idea);

    stack.undo(&mut conn).unwrap();
    let title = |id: i64| ideas::query::get(&conn, id).unwrap().title;
    assert_eq!(
        (title(newer), title(newer + 1)),
        ("Newer".into(), "Idea".into())
    );
    for id in [newer, newer + 1] {
        assert_eq!(ideas::query::steps(&conn, id).unwrap().len(), 8);
    }
    assert_eq!(ideas::notes::logs(&conn, newer + 1).unwrap().len(), 1);
    assert_eq!(papers::query::paper_ideas(&conn, paper).unwrap().len(), 1);
    assert_eq!(stack.peek(), None); // "older" may mean another row by now
}

#[test]
fn what_is_gone_in_the_meantime_is_not_missed() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let (idea, paper, tag) = full_idea(&mut conn);
    remove(&conn, &mut stack, "modules", 1);
    remove(&conn, &mut stack, "ideas", idea);
    ideas::mutation::delete_tag(&conn, tag).unwrap();
    papers::mutation::delete(&conn, paper).unwrap();
    projects::mutation::delete(&mut conn, 1).unwrap();

    stack.undo(&mut conn).unwrap();
    let back = ideas::query::get(&conn, idea).unwrap();
    assert!(back.tags.is_empty() && back.project_id.is_none());
    let lost: i64 = conn
        .query_row(
            "SELECT count(*) FROM tasks WHERE project_id IS NOT NULL",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(lost, 0);
    // The module's project is gone: say so instead of doing nothing.
    assert!(stack.undo(&mut conn).is_err());
}

#[test]
fn a_paper_added_again_is_not_doubled() {
    let mut conn = open_in_memory();
    let mut stack = UndoStack::default();
    let (_, paper, _) = full_idea(&mut conn);
    remove(&conn, &mut stack, "papers", paper);
    let again = PaperMeta {
        title: "Paper".into(),
        doi: Some("10.1/x".into()),
        ..PaperMeta::default()
    };
    papers::mutation::insert(&conn, &again).unwrap();
    let before = everything(&conn);
    assert!(stack.undo(&mut conn).is_err());
    assert_eq!(everything(&conn), before);
}
