//! What an independent review and the acceptance found, and random steps undone one by one.
use super::*;
use crate::service::research::overview::deadlines;
use crate::service::submissions::reminders::take;
use crate::service::submissions::texts::used;
use crate::service::tasks::mutation::set_done;
use crate::service::tasks::query as task_query;

fn say(app: &mut App, time: &str) -> String {
    app.now = ms(time);
    let r = take(&app.db, app.today(), app.now, "en").unwrap();
    r.map_or(String::new(), |r| r.title)
}

fn edit(app: &mut App, id: i64, time: &str, change: SubmissionChange) {
    app.now = ms(time);
    app.change(id, change).unwrap();
}

#[test]
fn an_edit_of_the_note_does_not_swallow_a_reminder_that_came_due() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-05 20:00"))).unwrap();
    // Closed overnight; started 09:00:00, first look for reminders 09:01.
    edit(
        &mut app,
        id,
        "2027-01-05 09:00",
        SubmissionChange::Note("x".into()),
    );
    assert_ne!(say(&mut app, "2027-01-05 09:01"), "");
}

#[test]
fn no_change_on_the_only_decision_day_is_asked_again() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.change(
        id,
        SubmissionChange::DecisionOn(Some("2027-01-22".into()), None),
    )
    .unwrap();
    assert_ne!(say(&mut app, "2027-01-22 09:00"), "");
    // The dialog's default on that day is `lookOn: null` (see the vitest).
    app.now = ms("2027-01-22 09:30");
    app.note(id, Step::NoChange).unwrap();
    let mut later = Vec::new();
    for day in ["2027-01-23", "2027-01-29", "2027-02-22", "2027-06-01"] {
        later.push(say(&mut app, &format!("{day} 10:00")));
    }
    assert!(
        later.iter().any(|t| !t.is_empty()),
        "never again: {later:?}"
    );
}

#[test]
fn a_desk_reject_does_not_hide_the_next_deadline() {
    let mut app = App::at("2026-12-28 10:00");
    app.db.execute_batch(
        "INSERT INTO ideas (id, title, sort_order, created_at, updated_at) VALUES (1, 'The idea', 0, '', '');").unwrap();
    let new = NewSubmission {
        idea_id: Some(1),
        ..sent("Small things", "IEEE RA-L", "2026-12-20")
    };
    let id = app.send(&new).unwrap().id;
    app.note(
        id,
        Step::Rejected {
            decision: String::new(),
        },
    )
    .unwrap();
    // "Plan for a conference": a project with the idea in it.
    app.db.execute_batch(
        "INSERT INTO projects (id, name, deadline, created_at, updated_at) VALUES (1, 'IJCAI', '2027-01-15', 'c', '');
         UPDATE ideas SET project_id = 1 WHERE id = 1;").unwrap();
    let all = deadlines(&app.db, "2026-12-28", 14).unwrap();
    assert!(all.iter().any(|d| d.date == "2027-01-15"));
}

#[test]
fn a_text_that_was_deleted_and_undone_survives_a_restore() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.review(id, "Reviewer 1", 5.0, "the words");
    let review = app.reviews(id).reviews[0].id;
    app.undo
        .remove(
            &mut app.db,
            "Delete review",
            "submission_reviews",
            review,
            |db| reviews::delete(db, review),
        )
        .unwrap();
    app.texts.after_change(&used(&app.db).unwrap()).unwrap();
    app.undo();
    app.texts.after_change(&used(&app.db).unwrap()).unwrap(); // `undo` command
    let now = used(&app.db).unwrap();
    // An older backup is restored, the app restarts, the restore is taken back.
    let none = std::collections::HashSet::new();
    app.texts.after_restore(&none, app.now).unwrap();
    app.texts.tidy(&none, app.now + 1).unwrap();
    app.texts.after_restore(&now, app.now + 2).unwrap();
    assert_eq!(
        app.reviews(id).reviews[0].text.as_deref(),
        Some("the words")
    );
}

/// Random steps; after each undo everything is as before the step.
#[test]
fn undo_all_the_way_back() {
    let mut bad = std::collections::BTreeMap::new();
    for seed in 1..100u64 {
        // 400 pass too; they take half a minute.
        let mut x = seed.wrapping_mul(0x9E3779B97F4A7C15);
        let mut rnd = move |n: u64| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            x % n
        };
        let mut app = App::at("2026-12-28 10:00");
        let first = app.add("One", "AAMAS 2027", "2026-10-09");
        app.undo.clear();
        let mut log: Vec<(String, String, Option<i64>)> = Vec::new();
        for _ in 0..18 {
            app.now += 1000;
            let before = shot(&app);
            let last = app.undo.latest();
            let all = query::list(&app.db).unwrap();
            let Some(s) = all.get(rnd(all.len().max(1) as u64) as usize).cloned() else {
                break;
            };
            let of = s.id;
            let pts = app.reviews(of).points;
            let p = pts.get(rnd(pts.len().max(1) as u64) as usize).map(|p| p.id);
            let revs = app.reviews(of).reviews;
            let r = revs
                .get(rnd(revs.len().max(1) as u64) as usize)
                .map(|r| r.id);
            let op = rnd(30);
            match op {
                0 => {
                    let _ = app.note(of, out(Some("2027-01-05 04:00")));
                }
                1 => {
                    let _ = app.note(of, Step::ReplySent);
                }
                2 => {
                    let _ = app.note(
                        of,
                        Step::Rejected {
                            decision: String::new(),
                        },
                    );
                }
                3 => {
                    let _ = app.note(
                        of,
                        Step::RevisionAsked {
                            due_at: Some(ms("2027-02-05 12:00")),
                            decision: String::new(),
                        },
                    );
                }
                4 => {
                    let _ = app.note(of, Step::RevisionSent);
                }
                5 => {
                    let _ = app.change(
                        of,
                        SubmissionChange::DueAt(Some(
                            ms("2027-01-15 12:00") + 60_000 * rnd(9000) as i64,
                        )),
                    );
                }
                6 | 7 => {
                    app.review(of, "R", 5.0, "text");
                }
                8 | 9 => {
                    app.point(of, r, "", "quote");
                }
                10 | 11 => {
                    if let Some(p) = p {
                        app.change_point(p, PointChange::AsTask(true)).unwrap();
                    }
                }
                12 => {
                    if let Some(p) = p {
                        app.change_point(p, PointChange::State(PointState::Done))
                            .unwrap();
                    }
                }
                13 => {
                    if let Some(p) = p {
                        app.change_point(p, PointChange::AsTask(false)).unwrap();
                    }
                }
                14 => {
                    if let Some(p) = p {
                        let o = pts[rnd(pts.len() as u64) as usize].id;
                        let _ = app.change_point(p, PointChange::SameAs(Some(o)));
                    }
                }
                15 => {
                    let new = NewSubmission {
                        previous_id: Some(of),
                        ..sent("Next", "ICML 2027", "2026-12-20")
                    };
                    let _ = app.send(&new);
                }
                16 => {
                    app.delete(of);
                }
                17 => {
                    if let Some(p) = p {
                        let task = tasks::to_take(&app.db, p).unwrap();
                        let parts: [(&str, &[i64]); 2] =
                            [("review_points", &[p]), ("tasks", task.as_slice())];
                        app.undo
                            .remove_parts(&mut app.db, "Delete point", &parts, |db| {
                                points::delete(db, p, task)
                            })
                            .unwrap();
                    }
                }
                23 | 24 => {
                    let kind = [SubmissionDateKind::Reply, SubmissionDateKind::Revise];
                    let kind = kind[rnd(2) as usize];
                    let _ = app.date(
                        of,
                        SubmissionDateInput {
                            kind,
                            ..own("d", "2027-01-30")
                        },
                    );
                }
                26 | 27 => {
                    if let Some(p) = p {
                        app.change_point(p, PointChange::State(PointState::WontDo))
                            .unwrap();
                    }
                }
                28 | 29 => {
                    // As on My Day.
                    let task = pts.iter().find(|one| Some(one.id) == p);
                    if let Some(task) = task.and_then(|p| p.task_id) {
                        let done = |db: &mut Connection| {
                            let is_open = task_query::get(db, task)?.done_at.is_none();
                            set_done(db, task, is_open)
                        };
                        app.undo.change(&mut app.db, "Tick", &[task], done).unwrap();
                    }
                }
                18 => {
                    let _ = app.note(
                        of,
                        Step::Accepted {
                            due_at: None,
                            decision: String::new(),
                        },
                    );
                }
                19 => {
                    let _ = app.note(of, Step::FinalSent);
                }
                20 => {
                    let _ = app.note(of, Step::InReview);
                }
                21 => {
                    let _ = app.note(of, Step::LetRest);
                }
                _ => {
                    if let Some(r) = r {
                        app.undo
                            .remove(
                                &mut app.db,
                                "Delete review",
                                "submission_reviews",
                                r,
                                |db| reviews::delete(db, r),
                            )
                            .unwrap();
                    }
                }
            }
            if app.undo.latest() != last {
                log.push((format!("{op}"), before, app.undo.latest()));
            }
        }
        let _ = first;
        let ops: Vec<String> = log.iter().map(|l| l.0.clone()).collect();
        while let Some((op, before, id)) = log.pop() {
            let now = shot(&app);
            let done = match app.undo.undo_one(&mut app.db, id.unwrap()) {
                Ok(done) => done,
                Err(e) => {
                    *bad.entry(format!("undo of {op} fails: {}", e.message()))
                        .or_insert(0) += 1;
                    break;
                }
            };
            let after = shot(&app);
            if after != before {
                let d: Vec<_> = before
                    .lines()
                    .filter(|l| !after.contains(l))
                    .chain(after.lines().filter(|l| !before.contains(l)))
                    .collect();
                let n = bad.entry(format!("undo of {op} differs")).or_insert(0);
                *n += 1;
                if *n < 3 {
                    println!("seed {seed} op {op} of {ops:?}\n{}", d.join("\n"));
                }
                break;
            }
            // And redo, then undo again.
            match app.undo.undo_one(&mut app.db, done.back) {
                Ok(again) => {
                    let redone = shot(&app);
                    if redone != now {
                        let n = bad.entry(format!("redo of {op} differs")).or_insert(0);
                        *n += 1;
                        if *n < 3 {
                            let d: Vec<_> = now
                                .lines()
                                .filter(|l| !redone.contains(l))
                                .chain(redone.lines().filter(|l| !now.contains(l)))
                                .collect();
                            println!("REDO seed {seed} op {op} of {ops:?}\n{}", d.join("\n"));
                        }
                    }
                    if let Err(e) = app.undo.undo_one(&mut app.db, again.back) {
                        *bad.entry(format!("second undo of {op}: {}", e.message()))
                            .or_insert(0) += 1;
                        break;
                    }
                    if shot(&app) != before {
                        *bad.entry(format!("undo, redo, undo of {op} loses something"))
                            .or_insert(0) += 1;
                        break;
                    }
                }
                Err(e) => {
                    *bad.entry(format!("redo of {op}: {}", e.message()))
                        .or_insert(0) += 1;
                    break;
                }
            }
        }
    }
    assert!(bad.is_empty(), "{bad:#?}");
}

/// Rows as the user sees them: a point's state may come from its task.
fn shot(app: &App) -> String {
    let mut all = String::new();
    for s in query::list(&app.db).unwrap() {
        all.push_str(&format!("{s:?}\n"));
        for p in app.reviews(s.id).points {
            all.push_str(&format!("{p:?}\n"));
        }
        for r in app.reviews(s.id).reviews {
            all.push_str(&format!("{r:?}\n"));
        }
        for e in query::events(&app.db, s.id).unwrap() {
            all.push_str(&format!("{} {e:?}\n", s.id));
        }
    }
    let mut stmt = app.db.prepare("SELECT id, title, parent_id, due_date, done_at IS NULL, project_id FROM tasks ORDER BY id").unwrap();
    let mut rows = stmt.query([]).unwrap();
    while let Some(r) = rows.next().unwrap() {
        let v: Vec<rusqlite::types::Value> = (0..6).map(|i| r.get(i).unwrap()).collect();
        all.push_str(&format!("task {v:?}\n"));
    }
    all
}

#[test]
fn a_reply_sent_leaves_no_overdue_task() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-05 20:00"))).unwrap();
    let p = app.point(id, None, "t", "");
    app.change_point(p, PointChange::AsTask(true)).unwrap();
    app.now = ms("2027-01-05 10:00");
    let due = |app: &App| -> Option<String> {
        let sql = "SELECT due_date FROM tasks WHERE parent_id IS NULL AND done_at IS NULL";
        app.db.query_row(sql, [], |r| r.get(0)).unwrap()
    };
    app.note(id, Step::ReplySent).unwrap();
    assert_eq!(due(&app), None); // what is open in it stays
    app.undo();
    assert_eq!(due(&app).as_deref(), Some("2027-01-05"));
    app.change(id, SubmissionChange::DueAt(None)).unwrap();
    assert_eq!(due(&app), None);
    app.undo();
    // A revision asked for afterwards has its own date.
    app.note(id, Step::ReplySent).unwrap();
    let due_at = Some(ms("2027-02-05 12:00"));
    app.note(
        id,
        Step::RevisionAsked {
            due_at,
            decision: String::new(),
        },
    )
    .unwrap();
    assert_eq!(due(&app).as_deref(), Some("2027-02-05"));
}

#[test]
fn undo_redo_undo_of_a_deleted_submission_keeps_its_task() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    let p = app.point(id, None, "t", "");
    app.change_point(p, PointChange::AsTask(true)).unwrap();
    app.delete(id);
    let one = app.undo();
    let two = app.redo(&one);
    app.redo(&two);
    assert!(
        app.get(id).task_id.is_some(),
        "the task is there, but no longer the submission's"
    );
}

#[test]
fn undo_redo_undo_of_a_deleted_point_keeps_its_task() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    let p = app.point(id, None, "t", "");
    app.change_point(p, PointChange::AsTask(true)).unwrap();
    let before = app.everything();
    let task = tasks::to_take(&app.db, p).unwrap();
    let parts: [(&str, &[i64]); 2] = [("review_points", &[p]), ("tasks", task.as_slice())];
    app.undo
        .remove_parts(&mut app.db, "Delete", &parts, |db| {
            points::delete(db, p, task)
        })
        .unwrap();
    let mut undone = app.undo();
    for _ in 0..3 {
        assert_eq!(app.everything(), before);
        undone = app.redo(&undone);
        undone = app.redo(&undone);
    }
}

/// A date written by the user takes the place of the look a month ahead.
#[test]
fn a_venues_day_leads_until_it_is_taken_away() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    let day = |day: &str| SubmissionChange::DecisionOn(Some(day.into()), None);
    app.change(id, day("2026-12-28")).unwrap(); // today, and nothing is out
    assert_eq!(app.get(id).look_on, None);
    assert_eq!(say(&mut app, "2026-12-28 12:00"), "");
    assert_ne!(say(&mut app, "2026-12-29 09:00"), "");
    app.now = ms("2026-12-28 13:00");
    app.change(id, SubmissionChange::DecisionOn(None, None))
        .unwrap();
    assert_eq!(app.get(id).look_on.as_deref(), Some("2027-01-28"));
    app.change(id, day("2027-03-01")).unwrap(); // the look comes before it
    assert_eq!(app.get(id).look_on.as_deref(), Some("2027-01-28"));
}

#[test]
fn a_decision_day_is_asked_for_while_a_reply_is_open() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.change(
        id,
        SubmissionChange::DecisionOn(Some("2027-01-22".into()), None),
    )
    .unwrap();
    app.note(id, out(None)).unwrap(); // no date is known
    let due_at = Some(ms("2027-01-22 21:00"));
    app.note(
        id,
        Step::ReviewsOut {
            reply: true,
            due_at,
        },
    )
    .unwrap();
    app.now = ms("2027-01-22 09:00");
    let both = take(&app.db, app.today(), app.now, "en").unwrap().unwrap();
    assert_eq!(
        (both.title.as_str(), both.id),
        ("A submission needs you", Some(id))
    );
    assert_eq!(both.body.lines().count(), 2);
    app.undo();
    app.db.execute("DELETE FROM settings", []).unwrap();
    assert_eq!(
        say(&mut app, "2027-01-22 09:00"),
        "AAMAS 2027: decisions are due today"
    );
}

#[test]
fn a_deadline_moved_for_the_next_venue_counts() {
    let mut app = App::at("2026-12-28 10:00");
    let project = "INSERT INTO projects (id, name, deadline, created_at, updated_at)
                        VALUES (1, 'Our paper', '2026-12-20', 'c', '')";
    app.db.execute(project, []).unwrap();
    let new = NewSubmission {
        project_id: Some(1),
        ..sent("Small things", "AAMAS 2027", "2026-12-20")
    };
    let id = app.send(&new).unwrap().id;
    let is_listed = |app: &App| !deadlines(&app.db, "2026-12-28", 14).unwrap().is_empty();
    app.note(
        id,
        Step::Rejected {
            decision: String::new(),
        },
    )
    .unwrap();
    assert!(!is_listed(&app));
    app.db
        .execute("UPDATE projects SET deadline = '2027-01-15'", [])
        .unwrap();
    assert!(is_listed(&app));
}

fn draft(who: &str, is_meta: bool, score: Option<f64>, score_max: Option<f64>) -> ReviewDraft {
    ReviewDraft {
        reviewer: who.into(),
        is_meta,
        recommendation: String::new(),
        score,
        score_max,
        confidence: None,
        confidence_max: None,
        text: "words".into(),
    }
}

fn paste(app: &mut App, id: i64, drafts: &[ReviewDraft]) -> AppResult<()> {
    let now = app.now;
    app.changing(id, |db, texts| reviews::add(db, texts, id, drafts, now))
}

#[test]
fn a_meta_review_is_the_overall_score_and_no_reviewer() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "ACL ARR", "2026-10-09");
    let drafts = [
        draft("", true, Some(3.5), Some(5.0)),
        draft("", false, Some(2.5), Some(5.0)),
        draft("", false, Some(3.0), None),
    ];
    paste(&mut app, id, &drafts).unwrap();
    let s = app.get(id);
    assert_eq!(
        (s.overall, s.overall_max, s.average),
        (Some(3.5), Some(5.0), Some(2.75))
    );
    let names: Vec<&str> = s.scores.iter().map(|s| s.reviewer.as_str()).collect();
    assert_eq!(names, ["Reviewer 1", "Reviewer 2"]);
    let meta = app.reviews(id).reviews.remove(0);
    assert_eq!(
        (meta.reviewer.as_str(), meta.is_meta),
        ("Meta review", true)
    );
    app.change_review(id, meta.id, ReviewChange::Score(Some(4.0)));
    assert_eq!(
        (app.get(id).overall, app.get(id).average),
        (Some(4.0), Some(2.75))
    );
    app.undo();
    app.undo();
    assert_eq!((app.get(id).overall, app.get(id).average), (None, None));
}

#[test]
fn no_score_is_above_the_highest() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "ACL ARR", "2026-10-09");
    use SubmissionChange as C;
    assert!(paste(&mut app, id, &[draft("A", false, Some(7.0), Some(5.0))]).is_err());
    paste(&mut app, id, &[draft("A", false, Some(7.0), None)]).unwrap();
    assert_eq!(app.get(id).score_max, None); // nobody said
    assert!(app.change(id, C::ScoreMax(Some(5.0))).is_err());
    app.change(id, C::ScoreMax(Some(10.0))).unwrap();
    assert!(paste(&mut app, id, &[draft("B", false, Some(11.0), None)]).is_err());
    assert!(paste(&mut app, id, &[draft("B", false, Some(2.0), Some(5.0))]).is_err());
    assert_eq!(app.reviews(id).reviews.len(), 1);
    paste(&mut app, id, &[draft("AC", true, Some(4.0), Some(5.0))]).unwrap();
    assert!(paste(&mut app, id, &[draft("AC", true, Some(6.0), None)]).is_err());
}

#[test]
fn a_changed_score_is_in_the_history() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    let a = app.review(id, "Reviewer 2", 4.0, "x");
    let mut to = |score, day: &str| {
        app.now = ms(day);
        app.change_review(id, a, ReviewChange::Score(Some(score)));
        let events = query::events(&app.db, id).unwrap();
        let changed = events.into_iter().filter(|e| e.what == "ScoreChanged");
        changed.map(|e| e.detail).collect::<Vec<_>>()
    };
    let today = "2026-12-28 11:00";
    assert_eq!(to(5.0, today), ["Reviewer 2: 4 to 5"]);
    assert_eq!(to(6.5, today), ["Reviewer 2: 4 to 6.5"]);
    assert_eq!(
        to(7.0, "2026-12-29 11:00"),
        ["Reviewer 2: 6.5 to 7", "Reviewer 2: 4 to 6.5"]
    );
    let before = app.everything();
    app.undo();
    app.undo();
    assert_ne!(app.everything(), before);
    assert_eq!(app.get(id).average, Some(5.0));
}

#[test]
fn points_taken_along_say_where_from_and_bring_their_answer() {
    let mut app = App::at("2026-12-28 10:00");
    let first = app.add("Small things", "NeurIPS 2026", "2026-05-10");
    let answered = app.point(first, None, "a", "");
    let same = app.point(first, None, "b", "");
    app.change_point(answered, PointChange::Reply("We added it.".into()))
        .unwrap();
    app.change_point(answered, PointChange::State(PointState::Done))
        .unwrap();
    app.change_point(same, PointChange::SameAs(Some(answered)))
        .unwrap();
    app.point(first, None, "c", "");
    let on = |app: &mut App, previous, venue: &str| {
        let new = NewSubmission {
            previous_id: Some(previous),
            ..sent("Small things", venue, "2026-12-20")
        };
        app.send(&new).unwrap().id
    };
    let second = on(&mut app, first, "AAMAS 2027");
    let there = app.reviews(second).points;
    assert_eq!(there.len(), 2);
    assert_eq!(
        (there[0].reply.as_str(), there[0].state),
        ("We added it.", PointState::Done)
    );
    assert_eq!((there[0].same_as, there[1].state), (None, PointState::ToDo));
    assert_eq!(there[1].from.as_deref(), Some("NeurIPS 2026"));
    let third = on(&mut app, second, "ICRA 2027");
    let there = app.reviews(third).points;
    assert_eq!(there.len(), 1);
    assert_eq!(there[0].from.as_deref(), Some("NeurIPS 2026")); // the first
}

#[test]
fn the_replys_task_follows_date_venue_and_coauthor() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2026", "2026-10-09");
    app.note(id, out(Some("2027-01-08 20:00"))).unwrap();
    let p = app.point(id, None, "t", "");
    app.change_point(p, PointChange::AsTask(true)).unwrap();
    let task = app.get(id).task_id.unwrap();
    let get = |app: &App| crate::service::tasks::query::get(&app.db, task).unwrap();
    let due = |app: &App| get(app).due_date;
    app.change(id, SubmissionChange::DueAt(None)).unwrap();
    assert_eq!(due(&app), None);
    let to = |time| SubmissionChange::DueAt(Some(ms(time)));
    app.change(id, to("2027-01-05 20:00")).unwrap();
    assert_eq!(due(&app).as_deref(), Some("2027-01-05"));
    app.change(id, SubmissionChange::Venue("AAMAS 2027".into()))
        .unwrap();
    assert_eq!(get(&app).title, "Reply to reviews, AAMAS 2027");

    app.db
        .execute("UPDATE tasks SET scheduled_date = '2026-12-28'", [])
        .unwrap();
    let mine = app.everything();
    app.note(id, Step::Coauthor { has_it: true }).unwrap();
    let theirs = app.everything();
    assert_eq!((due(&app), get(&app).scheduled_date), (None, None));
    let undone = app.undo();
    assert_eq!(app.everything(), mine);
    app.redo(&undone);
    assert_eq!(app.everything(), theirs);
    app.change(id, to("2027-01-06 20:00")).unwrap(); // while they have it
    assert_eq!(due(&app), None);
    app.note(id, Step::Coauthor { has_it: false }).unwrap();
    assert_eq!(due(&app).as_deref(), Some("2027-01-06"));
}

/// AAMAS with a reply asked for and two points that are tasks.
fn two_tasks() -> (App, i64, i64, i64) {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-05 20:00"))).unwrap();
    let a = app.point(id, None, "a", "");
    let b = app.point(id, None, "b", "");
    app.change_point(a, PointChange::AsTask(true)).unwrap();
    app.change_point(b, PointChange::AsTask(true)).unwrap();
    (app, id, a, b)
}

fn tasks_left(app: &App) -> Vec<String> {
    let sql = "SELECT title || iif(done_at IS NULL, '', ' done') FROM tasks ORDER BY id";
    let mut stmt = app.db.prepare(sql).unwrap();
    let rows = stmt.query_map([], |r| r.get(0)).unwrap();
    rows.collect::<Result<_, _>>().unwrap()
}

#[test]
fn nothing_left_to_send_ends_the_replys_task() {
    let states = |app: &App, id| -> Vec<PointState> {
        app.reviews(id).points.iter().map(|p| p.state).collect()
    };
    let ends: [&[Step]; 6] = [
        &[Step::Rejected {
            decision: String::new(),
        }],
        &[Step::Withdrawn],
        &[Step::Accepted {
            due_at: None,
            decision: String::new(),
        }],
        &[
            Step::ReplySent,
            Step::Accepted {
                due_at: None,
                decision: String::new(),
            },
            Step::FinalSent,
        ],
        &[Step::ReplySent, Step::InReview],
        &[
            Step::Rejected {
                decision: String::new(),
            },
            Step::LetRest,
        ],
    ];
    for steps in ends {
        for ticked in [false, true] {
            let (mut app, id, a, _) = two_tasks();
            if ticked {
                app.change_point(a, PointChange::State(PointState::Done))
                    .unwrap();
            }
            let before = app.everything();
            for step in steps {
                app.note(id, step.clone()).unwrap();
            }
            let after = app.everything();
            if ticked {
                assert_eq!(
                    tasks_left(&app),
                    ["Reply to reviews, AAMAS 2027 done", "a done"]
                );
                assert_eq!(states(&app, id), [PointState::Done, PointState::ToDo]);
            } else {
                assert!(tasks_left(&app).is_empty(), "{steps:?}");
                assert_eq!(states(&app, id), [PointState::ToDo; 2]);
                assert_eq!(app.get(id).task_id, None);
            }
            // One step of the user's is one step of undo, there and back.
            for _ in 0..2 {
                let undone: Vec<_> = steps.iter().map(|_| app.undo()).collect();
                assert_eq!(app.everything(), before, "{steps:?}");
                for undone in undone.iter().rev() {
                    app.redo(undone);
                }
                assert_eq!(app.everything(), after, "{steps:?}");
            }
        }
    }
}

#[test]
fn a_paper_sent_on_ends_it_too_and_time_spent_is_kept() {
    let (mut app, id, _, b) = two_tasks();
    let subtask = points::get(&app.db, &app.texts, b)
        .unwrap()
        .task_id
        .unwrap();
    let time = "INSERT INTO time_entries (task_id, started_at, ended_at)
                     VALUES (?1, '2026-12-28T01:00:00Z', '2026-12-28T02:00:00Z')";
    app.db.execute(time, [subtask]).unwrap();
    let before = app.everything();
    let next = NewSubmission {
        previous_id: Some(id),
        ..sent("Small things", "ICRA 2027", "2026-12-20")
    };
    app.send(&next).unwrap();
    assert_eq!(
        tasks_left(&app),
        ["Reply to reviews, AAMAS 2027 done", "b done"]
    );
    assert_eq!(app.reviews(id).points[1].state, PointState::ToDo);
    app.undo();
    assert_eq!(app.everything(), before);
}

#[test]
fn what_the_user_wrote_in_the_replys_task_is_never_deleted() {
    let own = |app: &App, id| {
        let parent = app.get(id).task_id.unwrap();
        crate::service::tasks::mutation::add_subtask(&app.db, parent, "Ask Wang", &None).unwrap();
    };
    let write = |app: &App, title: &str| {
        let sql = "UPDATE tasks SET note = 'plots' WHERE title = ?1";
        assert_eq!(app.db.execute(sql, [title]).unwrap(), 1);
    };
    let reply = "Reply to reviews, AAMAS 2027";
    for step in [
        Step::Rejected {
            decision: String::new(),
        },
        Step::Withdrawn,
        Step::Accepted {
            due_at: None,
            decision: String::new(),
        },
    ] {
        for case in ["own", "own, one ticked", "note", "note of a point"] {
            let (mut app, id, a, b) = two_tasks();
            let left = match case {
                "own" => {
                    own(&app, id);
                    vec![reply.to_string(), "Ask Wang".into()]
                }
                "own, one ticked" => {
                    own(&app, id);
                    app.change_point(a, PointChange::State(PointState::Done))
                        .unwrap();
                    vec![reply.to_string(), "a done".into(), "Ask Wang".into()]
                }
                "note" => {
                    write(&app, reply);
                    vec![format!("{reply} done")]
                }
                _ => {
                    write(&app, "b");
                    vec![format!("{reply} done"), "b done".into()]
                }
            };
            let before = app.everything();
            app.note(id, step.clone()).unwrap();
            assert_eq!(tasks_left(&app), left, "{step:?}, {case}");
            let point = app.reviews(id).points.into_iter().find(|p| p.id == b);
            assert_eq!(point.unwrap().state, PointState::ToDo);
            let after = app.everything();
            let undone = app.undo();
            assert_eq!(app.everything(), before, "{step:?}, {case}");
            app.redo(&undone);
            assert_eq!(app.everything(), after, "{step:?}, {case}");
        }
    }
    let (app, id, _, _) = two_tasks();
    assert!(tasks::of_deleted(&app.db, id).unwrap().is_some());
    own(&app, id);
    assert_eq!(tasks::of_deleted(&app.db, id).unwrap(), None);
    for which in ["parent_id IS NULL", "parent_id IS NOT NULL"] {
        let (app, id, _, _) = two_tasks();
        let time = format!(
            "INSERT INTO time_entries (task_id, started_at, ended_at)
             SELECT min(id), '2026-12-28T01:00:00Z', '2026-12-28T02:00:00Z'
               FROM tasks WHERE {which}"
        );
        app.db.execute(&time, []).unwrap();
        assert_eq!(tasks::of_deleted(&app.db, id).unwrap(), None, "{which}");
    }
}

#[test]
fn tasks_made_before_the_state_is_noted_stay() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    let p = app.point(id, None, "a", "");
    app.change_point(p, PointChange::AsTask(true)).unwrap();
    let reply = false;
    app.note(
        id,
        Step::ReviewsOut {
            reply,
            due_at: None,
        },
    )
    .unwrap();
    assert_eq!(tasks_left(&app).len(), 2);
}

#[test]
fn a_pasted_text_is_kept_as_a_whole_or_not_at_all() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    let other = app.add("Others", "ICRA 2027", "2026-10-09");
    paste(
        &mut app,
        id,
        &[
            draft("R1", false, Some(4.0), None),
            draft("R2", false, None, None),
        ],
    )
    .unwrap();
    paste(&mut app, other, &[draft("R9", false, None, None)]).unwrap();
    let ids: Vec<i64> = app.reviews(id).reviews.iter().map(|r| r.id).collect();
    let foreign = app.reviews(other).reviews[0].id;
    let keep = |app: &mut App, added: &[ReviewDraft], found: &[FoundReview]| {
        let (today, now) = (app.today(), app.now);
        app.changing(id, |db, texts| {
            reviews::keep(db, texts, id, added, found, today, now)
        })
    };
    let found = |review: i64, score: f64, text: &str| FoundReview {
        review,
        changes: vec![
            ReviewChange::Score(Some(score)),
            ReviewChange::Text(text.into()),
            ReviewChange::Recommendation("Accept".into()),
        ],
    };
    let new = [draft("R3", false, Some(7.0), Some(10.0))];
    let before = app.everything();
    // Another's review, one that is gone, a score above the highest.
    for wrong in [
        found(foreign, 5.0, "x"),
        found(99, 5.0, "x"),
        found(ids[1], 11.0, "x"),
    ] {
        assert!(keep(&mut app, &new, &[found(ids[0], 5.0, "x"), wrong]).is_err());
        assert_eq!(app.everything(), before);
    }

    keep(
        &mut app,
        &new,
        &[found(ids[0], 5.0, "one"), found(ids[1], 6.0, "two")],
    )
    .unwrap();
    let all = app.reviews(id).reviews;
    let texts: Vec<_> = all.iter().map(|r| r.text.clone().unwrap()).collect();
    assert_eq!(texts, ["one", "two", "words"]);
    assert_eq!(
        (all[0].score_before, all[1].score_before),
        (Some(4.0), None)
    );
    assert_eq!(
        (app.get(id).average, app.get(id).score_max),
        (Some(6.0), Some(10.0))
    );
    let changed = query::events(&app.db, id).unwrap();
    let changed: Vec<_> = changed
        .iter()
        .filter(|e| e.what == "ScoreChanged")
        .collect();
    assert_eq!(changed.len(), 1); // the score filled in is no change
    assert_eq!(changed[0].detail, "R1: 4 to 5");
    let after = app.everything();
    let undone = app.undo();
    assert_eq!(app.everything(), before);
    app.redo(&undone);
    assert_eq!(app.everything(), after);
}
