//! Dates the user adds, several rounds of a journal, and what was decided.

use super::*;
use crate::db::updated_from;

fn typed(kind: SubmissionDateKind, day: &str) -> SubmissionDateInput {
    SubmissionDateInput {
        kind,
        ..own("", day)
    }
}

fn asked(due: Option<&str>, decision: &str) -> Step {
    Step::RevisionAsked {
        due_at: due.map(ms),
        decision: decision.into(),
    }
}

fn accepted(decision: &str) -> Step {
    Step::Accepted {
        due_at: None,
        decision: decision.into(),
    }
}

/// "what decision", the first one first.
fn history(app: &App, id: i64) -> Vec<String> {
    let mut all = query::events(&app.db, id).unwrap();
    all.sort_by_key(|e| e.id);
    all.iter()
        .map(|e| format!("{} {}", e.what, e.decision).trim().to_string())
        .collect()
}

fn event(app: &App, id: i64, what: &str) -> SubmissionEvent {
    let all = query::events(&app.db, id).unwrap();
    all.into_iter().find(|e| e.what == what).unwrap()
}

#[test]
fn a_date_known_before_becomes_the_deadline() {
    use SubmissionDateKind::{Reply, Revise, SendFinal};
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.date(id, typed(Reply, "2027-01-30")).unwrap();
    let at_night = SubmissionDateInput {
        due_at: Some(ms("2027-03-03 04:00")),
        ..typed(Revise, "2027-03-09") // the hour says which day
    };
    app.date(id, at_night).unwrap();
    app.date(id, typed(SendFinal, "2027-04-01")).unwrap();
    let days: Vec<_> = app
        .get(id)
        .dates
        .into_iter()
        .map(|d| (d.day, d.finish_on))
        .collect();
    assert_eq!(days[0], ("2027-01-30".into(), "2027-01-30".into()));
    assert_eq!(days[1], ("2027-03-03".into(), "2027-03-02".into()));
    let before = app.everything();

    let s = app.note(id, out(None)).unwrap();
    assert_eq!(s.due_at, Some(ms("2027-01-30 23:59")));
    assert_eq!(
        (s.dates.len(), s.finish_on.as_deref()),
        (2, Some("2027-01-30"))
    );
    assert_eq!(event(&app, id, "ReviewsOut").detail, "2027-01-30 23:59");
    let after = app.everything();
    let undone = app.undo(); // one step, the row too
    assert_eq!(app.everything(), before);
    app.redo(&undone);
    assert_eq!(app.everything(), after);

    // Now it is asked for: no second date of that kind.
    assert!(app.date(id, typed(Reply, "2027-02-01")).is_err());
    app.note(id, Step::ReplySent).unwrap();
    // The step's own date wins; the row goes all the same.
    let s = app
        .note(id, asked(Some("2027-02-20 12:00"), "Major revision"))
        .unwrap();
    assert_eq!((s.due_at, s.dates.len()), (Some(ms("2027-02-20 12:00")), 1));
    app.note(id, Step::RevisionSent).unwrap();
    let s = app.note(id, accepted("Oral")).unwrap();
    assert_eq!((s.due_at, s.dates.len()), (Some(ms("2027-04-01 23:59")), 0));
}

#[test]
fn a_reply_task_gets_the_date_too() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    let p = app.point(id, None, "a", "");
    app.change_point(p, PointChange::AsTask(true)).unwrap();
    app.date(id, typed(SubmissionDateKind::Reply, "2027-01-30"))
        .unwrap();
    app.note(id, out(None)).unwrap();
    let due = "SELECT due_date FROM tasks WHERE parent_id IS NULL";
    let due: Option<String> = app.db.query_row(due, [], |r| r.get(0)).unwrap();
    assert_eq!(due.as_deref(), Some("2027-01-30"));
}

#[test]
fn what_is_sent_unasked_or_over_is_done() {
    use SubmissionDateKind::{Reply, Revise};
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.date(id, typed(Reply, "2027-01-30")).unwrap();
    let before = app.everything();
    let s = app.note(id, Step::ReplySent).unwrap();
    assert_eq!(s.dates[0].done_on.as_deref(), Some("2026-12-28"));
    app.undo();
    assert_eq!(app.everything(), before);
    // A decision leaves them as they are.
    app.date(id, typed(Revise, "2027-03-03")).unwrap();
    app.now = ms("2027-02-10 10:00");
    let s = app.note(id, accepted("Conditional accept")).unwrap();
    assert!(s.dates.iter().all(|d| d.done_on.is_none()));
}

#[test]
fn dates_that_make_no_sense_are_refused() {
    use SubmissionDateKind::Reply;
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    let reply = app.date(id, typed(Reply, "2027-01-30")).unwrap();
    let form = app.date(id, own(" Copyright form ", "2027-01-12")).unwrap();
    let before = app.everything();
    let done = |on: &str, date: SubmissionDateInput| SubmissionDateInput {
        done_on: Some(on.into()),
        ..date
    };
    for wrong in [
        own(" ", "2027-01-12"),
        own(&"x".repeat(201), "2027-01-12"),
        own("a", "soon"),
        typed(Reply, "2027-02-01"),
        done("2026-12-29", own("a", "2027-01-12")),
    ] {
        assert!(app.date(id, wrong.clone()).is_err(), "{wrong:?}");
    }
    assert!(app.date(99, own("a", "2027-01-12")).is_err());
    let today = "2026-12-28";
    assert!(app
        .change_date(reply, done(today, typed(Reply, "2027-01-30")))
        .is_err());
    assert!(app.change_date(form, typed(Reply, "2027-01-12")).is_err());
    assert_eq!(app.everything(), before);

    // Fine: a round before the paper was entered, and a tick on one's own.
    for day in ["2026-10-20", "2026-11-20"] {
        app.date(id, done(day, typed(Reply, day))).unwrap();
    }
    app.change_date(form, done(today, own("Copyright form", "2027-01-12")))
        .unwrap();
    app.change_date(reply, typed(Reply, "2027-01-31")).unwrap();
    app.undo();
    app.undo();
    assert_eq!(own_dates::get(&app.db, form).unwrap().done_on, None);
    app.undo
        .remove(&mut app.db, "Delete date", "submission_dates", form, |db| {
            own_dates::delete(db, form)
        })
        .unwrap();
    assert_eq!(app.undo().titles, ["Copyright form"]);
    let all = app.everything();
    app.delete(id);
    assert_eq!(app.everything(), "");
    app.undo();
    assert_eq!(app.everything(), all);
}

#[test]
fn four_rounds_keep_what_was_decided() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    for (round, words) in ["Major revision", "Major revision", "Minor revision", ""]
        .into_iter()
        .enumerate()
    {
        app.note(
            id,
            Step::ReviewsOut {
                reply: false,
                due_at: None,
            },
        )
        .unwrap();
        let s = app
            .note(id, asked(Some("2027-03-03 23:59"), words))
            .unwrap();
        assert_eq!(s.decision, words);
        let s = app.note(id, Step::RevisionSent).unwrap();
        assert_eq!((s.round as usize, s.decision.as_str()), (round + 1, words));
    }
    assert_eq!(app.note(id, accepted("Accept")).unwrap().decision, "Accept");
    let decided: Vec<String> = history(&app, id)
        .into_iter()
        .filter(|e| e.contains("Asked") || e.contains("Accepted"))
        .collect();
    assert_eq!(
        decided,
        [
            "RevisionAsked Major revision",
            "RevisionAsked Major revision",
            "RevisionAsked Minor revision",
            "RevisionAsked",
            "Accepted Accept"
        ]
    );
    app.change(id, SubmissionChange::Round(2)).unwrap();
    assert_eq!(app.get(id).round, 2);
    assert!(app.change(id, SubmissionChange::Round(100)).is_err());
}

#[test]
fn the_last_decision_and_its_step_say_the_same() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    let words = |words: &str| SubmissionChange::Decision(words.into());
    // Known without a step noted.
    assert_eq!(
        app.change(id, words("Major revision")).unwrap().decision,
        "Major revision"
    );
    app.note(id, asked(None, "Major revision")).unwrap();
    app.note(id, Step::RevisionSent).unwrap();
    app.note(id, asked(None, "Minor revision")).unwrap();
    app.change(id, words(" Revise and resubmit ")).unwrap();
    assert_eq!(
        history(&app, id)[1..],
        [
            "RevisionAsked Major revision",
            "RevisionSent",
            "RevisionAsked Revise and resubmit"
        ]
    );
    let mut asked_twice: Vec<_> = query::events(&app.db, id).unwrap();
    asked_twice.retain(|e| e.what == "RevisionAsked");
    asked_twice.sort_by_key(|e| e.id);
    // An old one changes only itself, the last one the submission too.
    app.change_event(asked_twice[0].id, "2026-12-01", "Reject")
        .unwrap();
    assert_eq!(app.get(id).decision, "Revise and resubmit");
    let sent = event(&app, id, "RevisionSent").id;
    app.change_event(sent, "2026-12-10", "").unwrap();
    let before = app.everything();
    app.change_event(asked_twice[1].id, "2026-12-20", "Minor")
        .unwrap();
    let s = app.get(id);
    assert_eq!(
        (s.decision.as_str(), s.stage_since.as_str()),
        ("Minor", "2026-12-20")
    );
    app.undo();
    assert_eq!(app.everything(), before);
    assert!(app.change(id, words(&"x".repeat(201))).is_err());
    // Accepted without words: none, and the older ones stay on their steps.
    assert_eq!(app.note(id, accepted("")).unwrap().decision, "");
    assert_eq!(history(&app, id)[3], "RevisionAsked Revise and resubmit");
    // Withdrawn: a decision before that is no longer the last word.
    assert_eq!(app.note(id, Step::Withdrawn).unwrap().decision, "");
    app.change_event(asked_twice[1].id, "2026-12-20", "Minor")
        .unwrap();
    assert_eq!(app.get(id).decision, "");
}

#[test]
fn a_step_moves_to_its_right_day() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    app.note(id, Step::WithEditor).unwrap();
    app.note(id, Step::InReview).unwrap();
    app.note(id, Step::WroteToEditor).unwrap();
    let (editor, review) = (
        event(&app, id, "WithEditor").id,
        event(&app, id, "InReview").id,
    );
    let letter = event(&app, id, "WroteToEditor").id;
    app.change_event(editor, "2026-01-20", "").unwrap();
    assert_eq!(app.get(id).stage_since, "2026-12-28"); // not where it is now
    app.change_event(review, "2026-02-20", "").unwrap();
    app.change_event(letter, "2026-12-01", "").unwrap();
    let s = app.get(id);
    assert_eq!(s.stage_since, "2026-02-20");
    assert_eq!(s.wrote_editor_on.as_deref(), Some("2026-12-01"));

    let before = app.everything();
    let sent = event(&app, id, "Submitted").id;
    for (event, day, words) in [
        (review, "2026-01-08", ""),
        (review, "2026-12-29", ""),
        (review, "soon", ""),
        (review, "2026-02-20", "Accept"),
        (sent, "2026-01-21", ""), // the editor had it by then
        (99, "2026-02-20", ""),
    ] {
        assert!(
            app.change_event(event, day, words).is_err(),
            "{day} {words}"
        );
    }
    assert_eq!(app.everything(), before);
    app.change_event(sent, "2026-01-05", "").unwrap();
    assert_eq!(app.get(id).submitted_on, "2026-01-05");
}

#[test]
fn a_recommendation_needs_no_score_and_no_text() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    let draft = ReviewDraft {
        reviewer: "Reviewer 1".into(),
        recommendation: " Minor revision ".into(),
        is_meta: false,
        score: None,
        score_max: None,
        confidence: None,
        confidence_max: None,
        text: String::new(),
    };
    let now = app.now;
    app.changing(id, |db, texts| reviews::add(db, texts, id, &[draft], now))
        .unwrap();
    let review = app.reviews(id).reviews.remove(0);
    assert_eq!(
        (review.recommendation.as_str(), review.score),
        ("Minor revision", None)
    );
    app.change_review(id, review.id, ReviewChange::Recommendation("Accept".into()));
    assert_eq!(app.reviews(id).reviews[0].recommendation, "Accept");
    app.undo();
    assert_eq!(app.reviews(id).reviews[0].recommendation, "Minor revision");
}

/// The owner's trial copy is at 33 and has data in it.
#[test]
fn what_is_there_at_33_survives() {
    let conn = updated_from(
        33,
        "INSERT INTO submissions (id, title, venue, kind, submitted_on, stage, stage_since, needs,
                                  due_at, noted_at, created_at)
             VALUES (1, 'Small things', 'AAMAS 2027', 'Conference', '2026-10-09', 'Revision',
                     '2026-12-01', 'Revise', 1800000000000, 5, 'c');
         INSERT INTO submission_events (submission_id, date, what, detail)
             VALUES (1, '2026-10-09', 'Submitted', ''), (1, '2026-12-01', 'RevisionAsked', 'x');
         INSERT INTO submission_reviews (submission_id, key, reviewer, score)
             VALUES (1, 'k', 'Reviewer 1', 4);
         INSERT INTO review_points (submission_id, key, title) VALUES (1, 'p', 'a');",
    );
    let s = query::get(&conn, 1).unwrap();
    assert_eq!(
        (s.needs, s.due_at),
        (Some(Need::Revise), Some(1_800_000_000_000))
    );
    assert_eq!(
        (s.decision.as_str(), s.dates.len(), s.average),
        ("", 0, Some(4.0))
    );
    assert_eq!((s.points, query::events(&conn, 1).unwrap().len()), (1, 2));
    assert_eq!(reviews::rows(&conn, 1).unwrap()[0].recommendation, "");
}

#[test]
fn undo_goes_back_to_the_task_of_the_round_before() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    let (a, b) = (app.point(id, None, "a", ""), app.point(id, None, "b", ""));
    app.note(id, asked(None, "Major revision")).unwrap();
    app.change_point(a, PointChange::AsTask(true)).unwrap();
    app.change_point(a, PointChange::State(PointState::Done))
        .unwrap();
    app.note(id, Step::RevisionSent).unwrap();
    let first = app.get(id).task_id;
    app.note(id, asked(None, "Minor revision")).unwrap();
    let before = app.everything();
    app.change_point(b, PointChange::AsTask(true)).unwrap(); // a task of its own
    assert_ne!(app.get(id).task_id, first);
    let after = app.everything();
    let mut undone = app.undo();
    for _ in 0..2 {
        assert_eq!(app.everything(), before);
        undone = app.redo(&undone);
        assert_eq!(app.everything(), after);
        undone = app.redo(&undone);
    }
}

#[test]
fn the_step_that_asked_says_the_date_that_holds() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    let due = |day: &str| SubmissionChange::DueAt(Some(ms(day)));
    app.note(id, asked(Some("2027-03-03 23:59"), "Major revision"))
        .unwrap();
    app.change(id, due("2027-09-15 23:59")).unwrap();
    app.note(id, Step::RevisionSent).unwrap();
    app.note(id, asked(Some("2027-10-01 23:59"), "Minor revision"))
        .unwrap();
    let before = app.everything();
    app.change(id, due("2027-11-10 23:59")).unwrap();
    let details = |app: &App, what: &str| -> Vec<String> {
        let mut all = query::events(&app.db, id).unwrap();
        all.sort_by_key(|e| e.id);
        let all = all.into_iter().filter(|e| e.what == what);
        all.map(|e| e.detail).collect()
    };
    let of_rounds = ["2027-09-15 23:59", "2027-11-10 23:59"];
    assert_eq!(details(&app, "RevisionAsked"), of_rounds);
    assert_eq!(details(&app, "DueAt"), of_rounds); // the history stays
    app.undo();
    assert_eq!(app.everything(), before);
    app.change(id, SubmissionChange::DueAt(None)).unwrap();
    assert_eq!(details(&app, "RevisionAsked")[1], "");
}

#[test]
fn steps_keep_their_order() {
    let mut app = App::at("2026-12-29 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    let journal = SubmissionChange::Kind(VenueKind::Journal);
    app.change(id, journal).unwrap();
    let on = |app: &mut App, step: Step, day: &str| {
        let (today, now) = (app.today(), app.now);
        let noted = Noted {
            step,
            since: Some(day.into()),
            look_on: None,
        };
        app.changing(id, |db, _| noting::note(db, id, &noted, today, now))
    };
    let why = |result: AppResult<()>| result.unwrap_err().message();
    on(&mut app, asked(None, "Major revision"), "2026-06-01").unwrap();
    app.note(id, Step::RevisionSent).unwrap(); // today, though it was in July
    app.note(id, Step::NoChange).unwrap();
    assert_eq!(
        why(on(&mut app, asked(None, "Minor revision"), "2026-09-01")),
        "the response letter was marked as sent on Dec 29. Correct that day first"
    );
    let sent = event(&app, id, "RevisionSent").id;
    app.change_event(sent, "2026-07-10", "").unwrap();
    on(&mut app, asked(None, "Minor revision"), "2026-09-01").unwrap();
    assert_eq!(
        why(app.change_event(sent, "2026-09-02", "")),
        "a revision was asked for on Sep 1. Correct that day first"
    );
    assert_eq!(
        why(app.change_event(sent, "2026-05-31", "")),
        "a revision was asked for on Jun 1, 2026. Correct that day first"
    );
    app.change_event(sent, "2026-09-01", "").unwrap(); // the same day is fine
                                                       // A letter to the editor stands beside the steps, but after the first.
    on(&mut app, Step::WroteToEditor, "2026-03-01").unwrap();
    assert_eq!(
        why(on(&mut app, Step::WroteToEditor, "2026-01-08")),
        "the paper was sent on Jan 9, 2026. Correct that day first"
    );
    let first = event(&app, id, "Submitted").id;
    assert!(why(app.change_event(first, "2026-06-02", "")).contains("Jun 1"));
    let change = SubmissionChange::SubmittedOn("2026-06-02".into());
    assert!(app.change(id, change).is_err());
}

/// Data from before this rule: the words can be changed, and each day put
/// right by itself.
#[test]
fn days_out_of_order_can_be_put_right() {
    let mut app = App::at("2026-12-29 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    app.note(id, asked(None, "Major revision")).unwrap();
    app.note(id, Step::RevisionSent).unwrap();
    app.note(id, asked(None, "Minor revision")).unwrap();
    app.db
        .execute(
            "UPDATE submission_events SET date = '2026-09-01' WHERE id = 4",
            [],
        )
        .unwrap();
    app.change_event(4, "2026-09-01", "Minor").unwrap();
    assert_eq!(app.get(id).decision, "Minor");
    app.change_event(3, "2026-08-01", "").unwrap_err(); // the one before is later
    app.change_event(2, "2026-06-01", "Major revision").unwrap();
    app.change_event(3, "2026-08-01", "").unwrap();
}

#[test]
fn a_decision_ends_what_was_planned_until_it_is_deleted() {
    use SubmissionDateKind::{Other, Reply, Revise, SendFinal};
    let rejected = Step::Rejected {
        decision: "Reject".into(),
    };
    for (step, over) in [
        (accepted("Accept"), vec![Reply, Revise]),
        (rejected, vec![Reply, Revise, SendFinal]),
        (Step::Withdrawn, vec![Reply, Revise, SendFinal]),
    ] {
        let mut app = App::at("2026-12-28 10:00");
        let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
        for kind in [Reply, Revise, SendFinal] {
            app.date(id, typed(kind, "2027-01-30")).unwrap();
        }
        app.date(id, own("Registration", "2027-01-30")).unwrap();
        app.note(id, step.clone()).unwrap();
        let s = app.get(id);
        for kind in [Reply, Revise, SendFinal, Other] {
            assert_eq!(own_dates::is_over(kind, s.outcome), over.contains(&kind));
        }
        // They are there, untouched, for when it goes on after all.
        let left = |app: &App| {
            app.get(id)
                .dates
                .iter()
                .filter(|d| d.done_on.is_none())
                .count()
        };
        assert_eq!(
            left(&app),
            if s.needs == Some(Need::SendFinal) {
                3
            } else {
                4
            }
        );
        let all = query::events(&app.db, id).unwrap();
        let line = all.iter().map(|e| e.id).max().unwrap();
        app.delete_step(line).unwrap();
        assert_eq!((left(&app), app.get(id).outcome), (4, None));
        app.undo();
        let s = app.note(id, asked(None, "Major revision")).unwrap();
        assert_eq!(s.due_at, Some(ms("2027-01-30 23:59")));
    }
}
