//! Reviews, points, their tasks, and where the words are kept.

use super::*;
use crate::db;
use crate::db::backup::{self, BackupKind};
use crate::service::submissions::texts::{beside, used};
use crate::service::tasks::mutation::{self as task, set_done};
use crate::service::tasks::query as task_query;

const SECRET: &str = "The confidential words of a reviewer";

/// AAMAS with a review, two points of it and the reply due at night.
fn in_reply() -> (App, i64, i64, i64) {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-05 04:00"))).unwrap();
    let review = app.review(id, "Reviewer 1", 4.0, SECRET);
    let first = app.point(id, Some(review), "More baselines", "confidential");
    let second = app.point(id, Some(review), "", "words of a reviewer");
    (app, id, first, second)
}

#[test]
fn a_changed_score_keeps_the_first() {
    let (mut app, id, ..) = in_reply();
    let review = app.reviews(id).reviews[0].id;
    let changed = app.change_review(id, review, ReviewChange::Score(Some(5.0)));
    assert_eq!(
        (changed.score, changed.score_before),
        (Some(5.0), Some(4.0))
    );
    assert_eq!(app.get(id).scores[0].before, Some(4.0));
    app.undo();
    assert_eq!(app.get(id).scores[0].before, None);
}

#[test]
fn an_edited_text_comes_back_with_undo() {
    let (mut app, id, ..) = in_reply();
    let review = app.reviews(id).reviews[0].id;
    let text = |app: &App| app.reviews(id).reviews[0].text.clone();
    app.change_review(id, review, ReviewChange::Text("Other".into()));
    assert_eq!(text(&app).as_deref(), Some("Other"));
    let undone = app.undo();
    assert_eq!(text(&app).as_deref(), Some(SECRET));
    app.redo(&undone);
    assert_eq!(text(&app).as_deref(), Some("Other"));
}

#[test]
fn a_point_gets_its_passage_back() {
    let (mut app, id, first, second) = in_reply();
    app.changing(id, |db, _| reviews::delete_texts(db, id))
        .unwrap();
    let quote = |text: &str| PointChange::Quote(text.into());
    let point = app.change_point(first, quote(" confidential ")).unwrap();
    assert_eq!(point.quote.as_deref(), Some("confidential"));
    app.change_point(first, quote("words")).unwrap();
    app.undo();
    let again = app.reviews(id).points[0].quote.clone();
    assert_eq!(again.as_deref(), Some("confidential"));
    assert_eq!(app.change_point(first, quote("")).unwrap().quote, None);
    assert!(app.change_point(second, quote(" ")).is_err()); // it has no title
}

#[test]
fn deleted_texts_are_away_and_come_back_with_undo() {
    let (mut app, id, first, _) = in_reply();
    app.changing(id, |db, _| reviews::delete_texts(db, id))
        .unwrap();
    app.texts.after_change(&used(&app.db).unwrap()).unwrap();
    let left = app.reviews(id);
    assert_eq!(
        (left.reviews[0].text.clone(), left.reviews[0].score),
        (None, Some(4.0))
    );
    assert!(left.points.iter().all(|p| p.quote.is_none()));
    assert_eq!(left.points[0].title, "More baselines");
    app.undo();
    assert_eq!(app.reviews(id).reviews[0].text.as_deref(), Some(SECRET));

    // A deleted review leaves its points; a deleted submission nothing.
    let review = left.reviews[0].id;
    app.undo
        .remove(&mut app.db, "Delete", "submission_reviews", review, |db| {
            reviews::delete(db, review)
        })
        .unwrap();
    assert_eq!(app.reviews(id).points[0].review_id, None);
    app.undo();
    assert_eq!(app.reviews(id).points[0].review_id, Some(review));

    let before = app.everything();
    app.delete(id);
    assert_eq!(app.everything(), "");
    app.undo();
    assert_eq!(app.everything(), before);
    assert_eq!(app.reviews(id).points[0].id, first);
    assert_eq!(app.reviews(id).reviews[0].text.as_deref(), Some(SECRET));
}

#[test]
fn points_become_subtasks_of_one_task() {
    let (mut app, id, first, second) = in_reply();
    assert_eq!(app.get(id).task_id, None); // a reply alone makes none
    app.change_point(first, PointChange::AsTask(true)).unwrap();
    app.change_point(second, PointChange::AsTask(true)).unwrap();
    let parent = app.get(id).task_id.unwrap();
    let task = task_query::get(&app.db, parent).unwrap();
    assert_eq!(task.title, "Reply to reviews, AAMAS 2027");
    assert_eq!(task.due_date.as_deref(), Some("2027-01-04")); // it ends at 04:00
    let titles: Vec<String> = task_query::subtasks(&app.db, parent)
        .unwrap()
        .into_iter()
        .map(|t| t.title)
        .collect();
    assert_eq!(titles, ["More baselines", "Reviewer 1, point 2"]); // no passage

    // Ticked here, there, and all at once.
    let state = |app: &App, id| points::get(&app.db, &app.texts, id).unwrap().state;
    let done = app
        .change_point(first, PointChange::State(PointState::Done))
        .unwrap();
    let subtask = done.task_id.unwrap();
    assert!(task_query::get(&app.db, subtask).unwrap().done_at.is_some());
    set_done(&app.db, subtask, false).unwrap();
    assert_eq!(state(&app, first), PointState::ToDo);
    app.change_point(second, PointChange::State(PointState::WontDo))
        .unwrap();
    assert_eq!(app.get(id).points_done, 1);
    set_done(&app.db, parent, true).unwrap();
    assert_eq!(state(&app, first), PointState::Done);
    assert_eq!(state(&app, second), PointState::WontDo);

    // Deleting the task keeps what was done.
    task::delete(&app.db, parent).unwrap();
    assert_eq!(state(&app, first), PointState::Done);
    assert_eq!((app.get(id).task_id, app.get(id).points_done), (None, 2));
}

#[test]
fn a_task_follows_the_deadline_and_ends_with_the_reply() {
    let (mut app, id, first, second) = in_reply();
    app.change_point(first, PointChange::AsTask(true)).unwrap();
    let parent = app.get(id).task_id.unwrap();
    let due = |app: &App| task_query::get(&app.db, parent).unwrap().due_date;
    let to = |time| SubmissionChange::DueAt(Some(ms(time)));
    app.change(id, to("2027-01-08 20:00")).unwrap();
    assert_eq!(due(&app).as_deref(), Some("2027-01-08"));
    app.undo();
    assert_eq!(due(&app).as_deref(), Some("2027-01-04"));
    // The user planned it otherwise.
    app.db
        .execute("UPDATE tasks SET due_date = '2027-01-02'", [])
        .unwrap();
    app.change(id, to("2027-01-08 20:00")).unwrap();
    assert_eq!(due(&app).as_deref(), Some("2027-01-02"));

    let is_done = |app: &App| task_query::get(&app.db, parent).unwrap().done_at.is_some();
    app.note(id, Step::ReplySent).unwrap();
    assert!(!is_done(&app)); // something in it is open
    app.undo();
    app.change_point(first, PointChange::State(PointState::Done))
        .unwrap();
    app.note(id, Step::ReplySent).unwrap();
    assert!(is_done(&app));
    app.undo();
    assert!(!is_done(&app));
    let _ = second;
}

#[test]
fn a_task_of_a_point_can_be_made_and_taken_and_undone() {
    let (mut app, id, first, second) = in_reply();
    let mut states = vec![app.everything()];
    app.change_point(first, PointChange::AsTask(true)).unwrap();
    states.push(app.everything());
    app.change_point(second, PointChange::AsTask(true)).unwrap();
    states.push(app.everything());
    app.change_point(second, PointChange::AsTask(false))
        .unwrap();
    assert!(app.get(id).task_id.is_some());
    states.push(app.everything());
    app.change_point(first, PointChange::AsTask(false)).unwrap(); // the last: all of it
    assert_eq!(app.get(id).task_id, None);
    states.push(app.everything());
    for i in (1..states.len()).rev() {
        let undone = app.undo();
        assert_eq!(app.everything(), states[i - 1], "undo {i}");
        let back = app.redo(&undone);
        assert_eq!(app.everything(), states[i], "redo {i}");
        app.redo(&back);
    }

    // A point goes with its task, and a submission with the reply's.
    app.change_point(first, PointChange::AsTask(true)).unwrap();
    let before = app.everything();
    let task = tasks::to_take(&app.db, first).unwrap();
    let parts: [(&str, &[i64]); 2] = [("review_points", &[first]), ("tasks", task.as_slice())];
    app.undo
        .remove_parts(&mut app.db, "Delete", &parts, |db| {
            points::delete(db, first, task)
        })
        .unwrap();
    assert_eq!((app.get(id).points, app.get(id).task_id), (1, None));
    app.undo();
    assert_eq!(app.everything(), before);
    app.delete(id);
    assert_eq!(app.everything(), "");
    let undone = app.undo();
    assert_eq!(app.everything(), before);
    app.redo(&undone);
    assert_eq!(app.everything(), "");
}

#[test]
fn rows_come_back_right_when_their_ids_are_taken() {
    let (mut app, id, first, _) = in_reply();
    app.change_point(first, PointChange::AsTask(true)).unwrap();
    let change = app.delete(id);
    let other = app.add("Another", "ICRA 2027", "2026-10-09");
    assert_eq!(other, id); // SQLite hands it out again
    let review = app.review(other, "Reviewer 1", 1.0, "Other words");
    let point = app.point(other, Some(review), "Other", "");
    app.change_point(point, PointChange::AsTask(true)).unwrap();
    app.undo.undo_one(&mut app.db, change).unwrap();
    let all = query::list(&app.db).unwrap();
    let back = all.iter().find(|s| s.title == "Small things").unwrap();
    let there = app.reviews(back.id);
    assert_eq!(there.reviews[0].text.as_deref(), Some(SECRET));
    assert_eq!(there.points[0].review_id, Some(there.reviews[0].id));
    let title = |task: Option<i64>| task_query::get(&app.db, task.unwrap()).unwrap().title;
    assert_eq!(title(there.points[0].task_id), "More baselines");
    assert_eq!(title(back.task_id), "Reply to reviews, AAMAS 2027");
    assert_eq!(title(app.get(other).task_id), "Reply to reviews, ICRA 2027");
}

#[test]
fn unfinished_points_go_along_to_the_next_venue() {
    let (mut app, id, first, second) = in_reply();
    let third = app.point(id, None, "Done one", "");
    app.change_point(third, PointChange::State(PointState::Done))
        .unwrap();
    app.change_point(first, PointChange::Reply("We add two.".into()))
        .unwrap();
    app.change_point(second, PointChange::SameAs(Some(first)))
        .unwrap();
    app.note(
        id,
        Step::Rejected {
            decision: String::new(),
        },
    )
    .unwrap();
    let before = app.everything();
    let again = NewSubmission {
        previous_id: Some(id),
        ..sent("Small things", "IJCAI 2027", "2026-12-20")
    };
    let next = app.send(&again).unwrap();
    let copies = app.reviews(next.id).points;
    assert_eq!((copies.len(), next.points_done), (2, 0));
    assert_eq!(copies[0].reply, "We add two.");
    assert_eq!(copies[1].quote.as_deref(), Some("words of a reviewer"));
    assert_eq!(copies[1].same_as, Some(copies[0].id));
    assert_eq!(copies[0].review_id, None);
    assert_eq!(app.reviews(id).points.len(), 3); // the old ones stay
    app.undo();
    assert_eq!(app.everything(), before);
}

#[test]
fn points_that_have_one_answer() {
    let (mut app, id, a, b) = in_reply();
    let c = app.point(id, None, "c", "");
    let same = |app: &App| -> Vec<Option<i64>> {
        app.reviews(id).points.iter().map(|p| p.same_as).collect()
    };
    app.change_point(b, PointChange::SameAs(Some(a))).unwrap();
    app.change_point(c, PointChange::SameAs(Some(b))).unwrap(); // which is a's
    assert_eq!(same(&app), [None, Some(a), Some(a)]);
    assert!(app.change_point(a, PointChange::SameAs(Some(b))).is_err());
    assert!(app.change_point(a, PointChange::SameAs(Some(a))).is_err());
    app.change_point(c, PointChange::SameAs(None)).unwrap();
    app.change_point(a, PointChange::SameAs(Some(c))).unwrap();
    assert_eq!(same(&app), [Some(c), Some(c), None]);

    let order = |app: &App| -> Vec<i64> { app.reviews(id).points.iter().map(|p| p.id).collect() };
    app.changing(id, |db, _| points::reorder(db, id, &[c, a]))
        .unwrap();
    assert_eq!(order(&app), [c, a, b]);
    app.undo();
    assert_eq!(order(&app), [a, b, c]);
    assert!(points::reorder(&app.db, id, &[99]).is_err());
}

#[test]
fn the_words_are_nowhere_but_in_their_file() {
    let folder = tempfile::tempdir().unwrap();
    let path = folder.path().join("envio.db");
    let mut app = App {
        db: db::open(&path).unwrap(),
        texts: Texts::open(&beside(&path)),
        ..App::at("2026-12-28 10:00")
    };
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    let review = app.review(id, "Reviewer 1", 4.0, SECRET);
    let backups = backup::folder(&path);
    backup::save(&app.db, &backups, BackupKind::Daily, Local::now()).unwrap();
    // After the backup: another text, and a point made a task.
    app.change_review(id, review, ReviewChange::Text(format!("{SECRET}, later")));
    let point = app.point(id, Some(review), "", SECRET);
    app.change_point(point, PointChange::AsTask(true)).unwrap();
    let name = backup::list(&backups)[0].name.clone();
    let holds = |path: &std::path::Path| {
        let wal = path.with_file_name("envio.db-wal");
        [path.to_path_buf(), wal]
            .iter()
            .filter_map(|p| std::fs::read(p).ok())
            .any(|bytes| bytes.windows(SECRET.len()).any(|w| w == SECRET.as_bytes()))
    };
    assert!(holds(&beside(&path)));
    assert!(!holds(&path) && !holds(&backups.join(&name)));
    let json = crate::service::research::archive::archive(&app.db, "now").unwrap();
    let json = crate::service::research::archive::to_json(&json).unwrap();
    assert!(json.contains("Small things") && !json.contains(SECRET));

    // The backup knows the first text by its own key.
    backup::restore(&mut app.db, &backups, &name, Local::now()).unwrap();
    app.texts
        .after_restore(&used(&app.db).unwrap(), app.now)
        .unwrap();
    assert_eq!(app.reviews(id).reviews[0].text.as_deref(), Some(SECRET));
    app.db
        .execute("UPDATE submission_reviews SET key = 'of another day'", [])
        .unwrap();
    assert_eq!(app.reviews(id).reviews[0].text, None);
}

/// Ticks or opens a task as My Day does, with an Undo of its own.
fn tick(app: &mut App, id: i64, is_done: bool) {
    app.undo
        .change(&mut app.db, "Tick", &[id], |db| set_done(db, id, is_done))
        .unwrap();
}

#[test]
fn a_point_that_is_not_done_on_purpose_stays_so_through_undo() {
    let (mut app, id, first, second) = in_reply();
    app.change_point(first, PointChange::AsTask(true)).unwrap();
    app.change_point(second, PointChange::AsTask(true)).unwrap();
    app.change_point(first, PointChange::State(PointState::WontDo))
        .unwrap();
    let subtask = app.reviews(id).points[0].task_id.unwrap();
    let state = |app: &App| app.reviews(id).points[0].state;
    let given_up = app.everything();
    tick(&mut app, subtask, false);
    assert_eq!(state(&app), PointState::ToDo);
    let open = app.everything();
    app.change_point(first, PointChange::AsTask(false)).unwrap();
    let deleted = app.everything();

    let undone = app.undo();
    assert_eq!(app.everything(), open);
    let undone = app.redo(&undone);
    assert_eq!(app.everything(), deleted);
    app.redo(&undone);
    assert_eq!(app.everything(), open);
    app.undo.undo(&mut app.db).unwrap(); // the subtask is ticked again
    assert_eq!(state(&app), PointState::WontDo);
    assert_eq!(app.everything(), given_up);
}

#[test]
fn a_state_given_after_the_task_was_deleted_is_kept() {
    let (mut app, id, first, second) = in_reply();
    app.change_point(first, PointChange::AsTask(true)).unwrap();
    app.change_point(second, PointChange::AsTask(true)).unwrap();
    app.change_point(first, PointChange::State(PointState::WontDo))
        .unwrap();
    let subtask = app.reviews(id).points[0].task_id.unwrap();
    tick(&mut app, subtask, false);
    app.change_point(first, PointChange::AsTask(false)).unwrap();
    let deletion = app.undo.latest().unwrap();
    app.change_point(first, PointChange::State(PointState::Done))
        .unwrap();
    app.undo.undo_one(&mut app.db, deletion).unwrap();
    tick(&mut app, subtask, true);
    assert_eq!(app.reviews(id).points[0].state, PointState::Done);
}

#[test]
fn no_recorded_time_is_lost_with_a_points_task() {
    let (mut app, id, first, second) = in_reply();
    app.change_point(first, PointChange::AsTask(true)).unwrap();
    app.change_point(second, PointChange::AsTask(true)).unwrap();
    let subtask = app.reviews(id).points[0].task_id.unwrap();
    let parent = app.get(id).task_id.unwrap();
    for (task, end) in [(parent, Some("end")), (subtask, None)] {
        app.db
            .execute(
                "INSERT INTO time_entries (task_id, started_at, ended_at)
                     VALUES (?1, '2026-12-28T01:00:00Z', ?2)",
                rusqlite::params![task, end],
            )
            .unwrap();
    }
    let count = |app: &App| -> (i64, i64) {
        let sql = "SELECT count(*), count(ended_at) FROM time_entries";
        let get = |r: &rusqlite::Row| Ok((r.get(0)?, r.get(1)?));
        app.db.query_row(sql, [], get).unwrap()
    };
    app.change_point(first, PointChange::AsTask(false)).unwrap();
    assert_eq!(count(&app), (1, 1));
    let mut undone = app.undo();
    for _ in 0..2 {
        assert_eq!(count(&app), (2, 2)); // the running one was stopped
        undone = app.redo(&undone);
        undone = app.redo(&undone);
    }
    // A step that ends the task keeps what was timed, there and back.
    let decision = String::new();
    app.note(id, Step::Rejected { decision }).unwrap();
    assert_eq!(count(&app), (2, 2));
    app.undo();
    assert_eq!(count(&app), (2, 2));
}
