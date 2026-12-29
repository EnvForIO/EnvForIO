//! From sending a paper to its last word, and back.

use super::*;
use crate::service::submissions::{news, venues};

#[test]
fn a_paper_sent_weeks_ago_waits_since_then() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("  Small things ", "IEEE RA-L", "2026-10-15");
    let s = app.get(id);
    assert_eq!(
        (s.title.as_str(), s.stage),
        ("Small things", SubmissionStage::Submitted)
    );
    assert_eq!((s.stage_since.as_str(), s.counts), ("2026-10-15", true));
    assert_eq!(s.look_on.as_deref(), Some("2027-01-28"));
    let events = query::events(&app.db, id).unwrap();
    assert_eq!(
        (events[0].what.as_str(), events[0].date.as_str()),
        ("Submitted", "2026-10-15")
    );

    let wrong = |change: fn(&mut NewSubmission)| {
        let mut new = sent("A", "B", "2026-12-01");
        change(&mut new);
        new
    };
    for new in [
        wrong(|n| n.title = " ".into()),
        wrong(|n| n.venue = String::new()),
        wrong(|n| n.submitted_on = "2026-12-29".into()),
        wrong(|n| n.submitted_on = "soon".into()),
        wrong(|n| n.site = "javascript:alert(1)".into()),
        wrong(|n| n.site = "file:///C:/x".into()),
        wrong(|n| n.idea_id = Some(9)),
        wrong(|n| n.project_id = Some(9)),
        wrong(|n| n.previous_id = Some(9)),
    ] {
        assert!(app.send(&new).is_err(), "{new:?}");
    }
    assert_eq!(query::list(&app.db).unwrap().len(), 1);
    app.change(
        id,
        SubmissionChange::Site("ras.papercept.net/journals".into()),
    )
    .unwrap();
    assert_eq!(app.get(id).site, "https://ras.papercept.net/journals");
}

#[test]
fn a_conference_paper_to_its_final_version() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    let s = app.note(id, out(Some("2027-01-05 04:00"))).unwrap();
    assert_eq!((s.needs, s.is_my_turn), (Some(Need::Reply), true));
    assert_eq!(s.finish_on.as_deref(), Some("2027-01-04"));

    let s = app.note(id, Step::Coauthor { has_it: true }).unwrap();
    assert_eq!((s.needs, s.is_my_turn), (Some(Need::Reply), false));
    assert!(s.due_at.is_some());
    let s = app.note(id, Step::Coauthor { has_it: false }).unwrap();
    assert!(s.is_my_turn);

    let s = app.note(id, Step::ReplySent).unwrap();
    assert_eq!((s.is_my_turn, s.due_at), (false, None));
    let s = app
        .note(
            id,
            Step::Accepted {
                due_at: None,
                decision: String::new(),
            },
        )
        .unwrap();
    assert_eq!((s.needs, s.counts), (Some(Need::SendFinal), true));
    let s = app.note(id, Step::FinalSent).unwrap();
    assert_eq!((s.needs, s.outcome), (None, Some(VenueOutcome::Accepted)));

    let what: Vec<String> = query::events(&app.db, id)
        .unwrap()
        .into_iter()
        .map(|e| format!("{} {}", e.what, e.detail).trim().to_string())
        .collect();
    assert_eq!(
        what,
        [
            "FinalSent",
            "Accepted",
            "ReplySent",
            "Coauthor no",
            "Coauthor yes",
            "ReviewsOut 2027-01-05 04:00",
            "Submitted"
        ]
    );
}

#[test]
fn each_step_and_edit_can_be_undone_and_done_again() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    use SubmissionChange as C;
    let edits = [
        C::Title("Smaller things".into()),
        C::Venue("AAMAS 2028".into()),
        C::Kind(VenueKind::Journal),
        C::Publisher("OpenReview".into()),
        C::Number("4182".into()),
        C::Site("https://openreview.net/x".into()),
        C::Author(AuthorPlace::Last),
        C::Corresponding(true),
        C::SubmittedOn("2026-10-10".into()),
        C::DueAt(Some(ms("2027-01-05 04:00"))),
        C::DueAt(Some(ms("2027-01-06 04:00"))), // the same line of the history
        C::ReviewsOn(Some("2027-01-02".into())),
        C::DecisionOn(Some("2027-01-21".into()), Some("2027-01-22".into())),
        C::ReviewCount(Some(2), Some(3)),
        C::ScoreMax(Some(10.0)),
        C::Overall(Some(3.5), Some(5.0)),
        C::Note("ask".into()),
    ];
    let mut states = vec![app.everything()];
    for edit in edits {
        app.change(id, edit).unwrap();
        states.push(app.everything());
    }
    for step in [
        Step::NoChange,
        Step::InReview,
        out(None),
        Step::RevisionAsked {
            due_at: None,
            decision: String::new(),
        },
        Step::RevisionSent,
        Step::Rejected {
            decision: String::new(),
        },
        Step::LetRest,
    ] {
        app.now += 60_000;
        app.note(id, step).unwrap();
        states.push(app.everything());
    }
    for i in (1..states.len()).rev() {
        assert_ne!(states[i], states[i - 1], "{i}");
        let undone = app.undo();
        assert_eq!(app.everything(), states[i - 1], "undo {i}");
        assert_eq!(undone.titles.len(), 1);
        let back = app.redo(&undone);
        assert_eq!(app.everything(), states[i], "redo {i}");
        app.redo(&back);
    }
    // And adding it, with its history.
    let undone = app.undo();
    assert_eq!(undone.titles, ["Small things"]);
    assert_eq!(app.everything(), "");
    app.redo(&undone);
    assert_eq!(app.everything(), states[0]);
}

#[test]
fn what_makes_no_sense_changes_nothing() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    let before = app.everything();
    use SubmissionChange as C;
    for wrong in [
        C::Title(String::new()),
        C::SubmittedOn("2027-01-01".into()),
        C::DecisionOn(Some("2027-01-22".into()), Some("2027-01-21".into())),
        C::DecisionOn(None, Some("2027-01-21".into())),
        C::ReviewCount(Some(4), Some(3)),
        C::ScoreMax(Some(0.0)),
        C::Overall(Some(6.0), Some(5.0)),
        C::Idea(Some(7)),
        C::DueAt(Some(12)),
    ] {
        assert!(app.change(id, wrong.clone()).is_err(), "{wrong:?}");
    }
    assert!(app.note(id, Step::FinalSent).is_err());
    let today = app.today();
    for (since, look_on) in [
        (Some("2026-10-08"), None),
        (Some("2026-12-29"), None),
        (None, Some("2026-12-28")),
    ] {
        let noted = Noted {
            step: Step::InReview,
            since: since.map(str::to_string),
            look_on: look_on.map(str::to_string),
        };
        assert!(noting::note(&app.db, id, &noted, today, app.now).is_err());
    }
    assert!(app.note(99, Step::NoChange).is_err());
    assert_eq!(app.everything(), before);
}

#[test]
fn after_a_rejection_the_next_venue_takes_its_place() {
    let mut app = App::at("2026-12-28 10:00");
    let first = app.add("Small things", "NeurIPS 2026", "2026-05-10");
    let s = app
        .note(
            first,
            Step::Rejected {
                decision: String::new(),
            },
        )
        .unwrap();
    assert_eq!(
        (s.needs, s.is_my_turn, s.counts),
        (Some(Need::ChooseNext), true, false)
    );

    let again = NewSubmission {
        previous_id: Some(first),
        ..sent("Small things", "AAMAS 2027", "2026-10-09")
    };
    let second = app.send(&again).unwrap();
    assert_eq!(second.previous.as_ref().unwrap().venue, "NeurIPS 2026");
    let s = app.get(first);
    assert_eq!((s.needs, s.is_my_turn), (None, false));
    assert_eq!(s.next.unwrap().id, second.id);
    assert!(app.send(&again).is_err()); // sent on once

    // Without it the question is open again.
    app.delete(second.id);
    assert!(app.get(first).is_my_turn);
    app.undo();
    assert_eq!(app.get(first).next.unwrap().id, second.id);

    let s = app.note(second.id, Step::Withdrawn).unwrap();
    assert_eq!((s.needs, s.counts), (None, false));
}

#[test]
fn a_journal_through_two_rounds() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "IEEE T-RO", "2026-08-01");
    app.note(id, Step::WithEditor).unwrap();
    app.change(id, SubmissionChange::ReviewCount(Some(2), Some(3)))
        .unwrap();
    app.review(id, "Reviewer 1", 4.0, "Shorter.");
    app.note(
        id,
        Step::RevisionAsked {
            due_at: Some(ms("2027-02-01 23:59")),
            decision: String::new(),
        },
    )
    .unwrap();
    let s = app.note(id, Step::RevisionSent).unwrap();
    assert_eq!((s.round, s.reviews_in, s.needs), (1, None, None));
    assert_eq!(s.average, Some(4.0)); // until the next round has one
    app.review(id, "Reviewer 1", 7.0, "Good.");
    app.review(id, "Reviewer 2", 8.0, "Good.");
    let s = app.get(id);
    assert_eq!(
        (s.scores.len(), s.average, s.score_max),
        (2, Some(7.5), Some(10.0))
    );
    assert_eq!(
        app.reviews(id).reviews.iter().map(|r| r.round).max(),
        Some(1)
    );
}

#[test]
fn my_day_asks_to_look_until_answered() {
    let mut app = App::at("2026-12-10 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.change(
        id,
        SubmissionChange::DecisionOn(Some("2026-12-21".into()), Some("2026-12-22".into())),
    )
    .unwrap();
    let to_look = |app: &App| news::news(&app.db, app.today(), app.now).unwrap().to_look;
    assert!(to_look(&app).is_empty());
    app.now = ms("2026-12-21 08:00");
    assert_eq!(to_look(&app), [id]);
    app.note(id, Step::NoChange).unwrap();
    assert!(to_look(&app).is_empty());
    app.now = ms("2026-12-22 08:00");
    assert_eq!(to_look(&app), [id]);
    app.note(
        id,
        Step::Rejected {
            decision: String::new(),
        },
    )
    .unwrap();
    assert!(to_look(&app).is_empty()); // it is my turn now
}

#[test]
fn a_venue_is_known_from_before() {
    let mut app = App::at("2026-12-28 10:00");
    let new = NewSubmission {
        kind: VenueKind::Journal,
        publisher: "Our society".into(),
        site: "https://example.org/submit".into(),
        ..sent("A", "AAMAS 2026", "2026-01-09")
    };
    let guess = |app: &App, name| venues::guess(&app.db, name).unwrap();
    assert_eq!(guess(&app, "AAMAS 2027").publisher, "OpenReview");
    app.send(&new).unwrap();
    let known = guess(&app, "aamas 2027");
    assert_eq!(known.kind, Some(VenueKind::Journal));
    assert_eq!(known.publisher, "Our society");
    assert_eq!(known.site, "https://example.org/submit");
    // Another venue of a publisher used before: where that was.
    let ieee = NewSubmission {
        publisher: "IEEE".into(),
        site: "https://example.org/ieee".into(),
        ..sent("B", "IEEE Access", "2026-01-09")
    };
    app.send(&ieee).unwrap();
    assert_eq!(guess(&app, "ICRA 2027").site, "https://example.org/ieee");
    assert_eq!(guess(&app, "Some Venue").kind, None);
}

#[test]
fn two_hundred_are_listed_at_once() {
    let mut app = App::at("2026-12-28 10:00");
    let tx = app.db.transaction().unwrap();
    for n in 1..=200 {
        tx.execute_batch(&format!(
            "INSERT INTO submissions (id, title, venue, kind, submitted_on, stage_since, noted_at,
                                      created_at)
                 VALUES ({n}, 'Paper {n}', 'Venue', 'Journal', '2026-01-01', '2026-01-01', 1, '{n}');
             INSERT INTO submission_reviews (submission_id, key, reviewer, score)
                 VALUES ({n}, 'a{n}', 'R1', 5), ({n}, 'b{n}', 'R2', 6), ({n}, 'c{n}', 'R3', 7);"
        ))
        .unwrap();
        for p in 0..10 {
            tx.execute(
                "INSERT INTO review_points (submission_id, key, title) VALUES (?1, ?2, 'x')",
                rusqlite::params![n, format!("{n} {p}")],
            )
            .unwrap();
        }
    }
    tx.commit().unwrap();
    query::list(&app.db).unwrap();
    let start = std::time::Instant::now();
    let all = query::list(&app.db).unwrap();
    let took = start.elapsed();
    println!("200 submissions in {took:?}");
    assert_eq!(
        (all.len(), all[0].points, all[0].average),
        (200, 10, Some(6.0))
    );
    assert!(took.as_millis() < 100, "{took:?}"); // under 20 ms where nothing else runs
}
