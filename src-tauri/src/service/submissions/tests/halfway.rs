//! A paper entered when it was at the venue for some time, and the deadline of
//! a step changed on its line.

use super::*;

const DAY: &str = "2026-12-28";

fn journal() -> NewSubmission {
    NewSubmission {
        kind: VenueKind::Journal,
        ..sent("Small things", "Journal of Things", "2026-01-09")
    }
}

fn typed(kind: SubmissionDateKind, day: &str) -> SubmissionDateInput {
    SubmissionDateInput {
        kind,
        ..own("", day)
    }
}

fn what(app: &App, id: i64) -> Vec<String> {
    let mut all = query::events(&app.db, id).unwrap();
    all.sort_by_key(|e| e.id);
    all.into_iter().map(|e| e.what).collect()
}

fn line(app: &App, id: i64, what: &str) -> i64 {
    let all = query::events(&app.db, id).unwrap().into_iter();
    all.filter(|e| e.what == what).map(|e| e.id).max().unwrap()
}

#[test]
fn all_of_the_form_is_one_step_of_undo() {
    for kind in [VenueKind::Journal, VenueKind::Conference] {
        let mut app = App::at("2026-12-28 10:00");
        let before = app.everything();
        let new = NewSubmission {
            kind,
            round: 2,
            decision_on: (Some("2027-05-01".into()), Some("2027-05-03".into())),
            dates: vec![
                typed(SubmissionDateKind::Revise, "2027-01-19"),
                own("Registration", "2027-06-01"),
            ],
            to_revise: true,
            ..journal()
        };
        let s = app.send(&new).unwrap();
        assert_eq!(
            (s.stage, s.needs, s.is_my_turn),
            (SubmissionStage::Revision, Some(Need::Revise), true)
        );
        assert_eq!((s.round, s.stage_since.as_str()), (2, DAY));
        assert_eq!(
            (s.finish_on.as_deref(), s.dates.len()),
            (Some("2027-01-19"), 1)
        );
        assert_eq!(s.decision_to.as_deref(), Some("2027-05-03"));
        assert_eq!(what(&app, s.id), ["Submitted", "RevisionAsked"]);
        let all = app.everything();
        let undone = app.undo();
        assert_eq!(app.everything(), before);
        app.redo(&undone);
        assert_eq!(app.everything(), all);

        // The step was a mistake: the date is one that is known again.
        app.delete_step(line(&app, s.id, "RevisionAsked")).unwrap();
        let s = app.get(s.id);
        assert_eq!((s.needs, s.round, s.dates.len()), (None, 2, 2));
        app.undo();
        let s = app.note(s.id, Step::RevisionSent).unwrap();
        assert_eq!(s.round, 3);
    }
}

#[test]
fn at_the_venue_its_dates_only_wait() {
    let mut app = App::at("2026-12-28 10:00");
    let new = NewSubmission {
        round: 1,
        dates: vec![typed(SubmissionDateKind::Revise, "2027-01-19")],
        ..journal()
    };
    let s = app.send(&new).unwrap();
    assert_eq!(
        (s.stage, s.needs, s.dates.len()),
        (SubmissionStage::Submitted, None, 1)
    );
    // With a revision to write, but no date.
    let new = NewSubmission {
        to_revise: true,
        ..journal()
    };
    let s = app.send(&new).unwrap();
    assert_eq!((s.needs, s.due_at), (Some(Need::Revise), None));
}

#[test]
fn one_wrong_field_adds_nothing() {
    let mut app = App::at("2026-12-28 10:00");
    let wrong = [
        NewSubmission {
            round: 100,
            ..journal()
        },
        NewSubmission {
            decision_on: (Some("2027-05-03".into()), Some("2027-05-01".into())),
            ..journal()
        },
        NewSubmission {
            dates: vec![own("a", "2027-01-19"), own("", "2027-01-19")],
            to_revise: true,
            ..journal()
        },
    ];
    for new in wrong {
        assert!(app.send(&new).is_err());
        assert_eq!(app.everything(), "");
    }
}

#[test]
fn what_is_past_when_it_is_entered_is_not_said() {
    let mut app = App::at("2026-12-28 10:00");
    let new = NewSubmission {
        dates: vec![own("Registration", "2026-12-29")],
        ..journal()
    };
    app.send(&new).unwrap();
    let mut said = |time: &str| {
        app.now = ms(time);
        super::super::reminders::take(&app.db, app.today(), app.now, "en").unwrap()
    };
    assert_eq!(said("2026-12-28 10:01"), None); // "tomorrow" was at nine
    assert!(said("2026-12-29 09:00").is_some());
}

#[test]
fn a_revision_can_be_sent_from_wherever_the_paper_was() {
    for step in [None, Some(Step::InReview), Some(Step::WithEditor)] {
        for (kind, sending) in [
            (SubmissionDateKind::Revise, Step::RevisionSent),
            (SubmissionDateKind::Reply, Step::ReplySent),
        ] {
            let mut app = App::at("2026-12-28 10:00");
            let new = NewSubmission {
                dates: vec![typed(kind, "2027-01-19")],
                ..journal()
            };
            let id = app.send(&new).unwrap().id;
            if let Some(step) = step.clone() {
                app.note(id, step).unwrap();
            }
            let s = app.note(id, sending.clone()).unwrap();
            assert_eq!(
                s.dates[0].done_on.as_deref(),
                Some(DAY),
                "{step:?}, {kind:?}"
            );
            assert_eq!(s.round, u32::from(sending == Step::RevisionSent));
            app.undo();
            assert_eq!(app.get(id).dates[0].done_on, None);
        }
    }
}

#[test]
fn the_deadline_of_a_step_is_changed_on_its_line() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.send(&journal()).unwrap().id;
    let asked = |due: &str| Step::RevisionAsked {
        due_at: Some(ms(due)),
        decision: "Major revision".into(),
    };
    app.note(id, asked("2027-02-01 23:59")).unwrap();
    let first = line(&app, id, "RevisionAsked");
    app.note(id, Step::RevisionSent).unwrap();
    app.note(id, asked("2027-06-01 23:59")).unwrap();
    let point = app.point(id, None, "a", "");
    app.change_point(point, PointChange::AsTask(true)).unwrap();
    let now = line(&app, id, "RevisionAsked");
    let detail = |app: &App, line: i64| {
        let all = query::events(&app.db, id).unwrap();
        all.into_iter().find(|e| e.id == line).unwrap().detail
    };
    let task_due = |app: &App| -> Option<String> {
        let sql = "SELECT due_date FROM tasks WHERE parent_id IS NULL";
        app.db.query_row(sql, [], |r| r.get(0)).unwrap()
    };
    let words = "Major revision";

    // An older one: only that line.
    app.change_step(first, DAY, words, Some(ms("2027-03-03 12:00")))
        .unwrap();
    assert_eq!(detail(&app, first), "2027-03-03 12:00");
    assert_eq!(app.get(id).due_at, Some(ms("2027-06-01 23:59")));
    // The one that asks now: the deadline and the task too.
    let before = app.everything();
    app.change_step(now, DAY, words, Some(ms("2027-07-01 12:00")))
        .unwrap();
    assert_eq!(app.get(id).due_at, Some(ms("2027-07-01 12:00")));
    assert_eq!(task_due(&app).as_deref(), Some("2027-07-01"));
    app.undo();
    assert_eq!(app.everything(), before);
    app.change_step(now, DAY, words, None).unwrap();
    assert_eq!((app.get(id).due_at, task_due(&app)), (None, None));
    assert_eq!(app.get(id).needs, Some(Need::Revise));

    // To a step that asks nothing there is no date.
    let sent = line(&app, id, "RevisionSent");
    assert!(app
        .change_step(sent, DAY, "", Some(ms("2027-07-01 12:00")))
        .is_err());
    app.change_step(sent, DAY, "", None).unwrap();
    app.note(
        id,
        Step::ReviewsOut {
            reply: false,
            due_at: None,
        },
    )
    .unwrap();
    let out = line(&app, id, "ReviewsOut");
    assert!(app
        .change_step(out, DAY, "", Some(ms("2027-07-01 12:00")))
        .is_err());
}
