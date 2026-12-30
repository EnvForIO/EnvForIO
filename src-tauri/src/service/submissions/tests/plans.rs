//! A project whose paper is sent is not late for its deadline.

use super::*;
use crate::service::capacity::set_weekday;
use crate::service::plans::forecast::{project_health, Health};
use crate::service::plans::today::today_line;
use crate::service::research::overview::deadlines;

fn health(app: &App) -> Option<Health> {
    let all = project_health(&app.db, &app.today().to_string()).unwrap();
    all.first().map(|p| p.health)
}

fn line(app: &App) -> i64 {
    let line = today_line(&app.db, &app.today().to_string()).unwrap();
    line.projects.iter().map(|p| p.minutes).sum()
}

/// A project that ended on Dec 20 with two hours of a phase still open.
fn late() -> App {
    let app = App::at("2026-12-28 10:00");
    for weekday in 0..7 {
        set_weekday(&app.db, weekday, Some(8 * 60)).unwrap();
    }
    app.db
        .execute_batch(
            "INSERT INTO projects (id, name, deadline, created_at, updated_at)
                 VALUES (1, 'Our paper, AAMAS 2027', '2026-12-20', 'c1', '');
             INSERT INTO modules (id, project_id, name, end_date)
                 VALUES (1, 1, 'Writing', '2026-12-19');
             INSERT INTO ideas (id, title, project_id, sort_order, created_at, updated_at)
                 VALUES (1, 'The idea', 1, 0, '', '');
             INSERT INTO tasks (id, title, project_id, module_id, estimate_minutes, created_at,
                                updated_at)
                 VALUES (1, 'tidy the code', 1, 1, 60, '', ''),
                        (2, 'thank them', 1, NULL, 60, '', '');",
        )
        .unwrap();
    app
}

fn send(app: &mut App, project: Option<i64>, idea: Option<i64>) -> i64 {
    let new = NewSubmission {
        project_id: project,
        idea_id: idea,
        ..sent("Small things", "AAMAS 2027", "2026-12-19")
    };
    app.send(&new).unwrap().id
}

#[test]
fn its_open_tasks_are_ordinary_work() {
    for (project, idea) in [(Some(1), None), (None, Some(1))] {
        let mut app = late();
        let of_project = |app: &App| {
            let all = deadlines(&app.db, &app.today().to_string(), 14).unwrap();
            all.iter().filter(|d| d.date == "2026-12-20").count()
        };
        assert_eq!((health(&app), of_project(&app)), (Some(Health::Overdue), 1));
        assert_eq!(line(&app), 120);
        let id = send(&mut app, project, idea);
        assert_eq!((health(&app), line(&app), of_project(&app)), (None, 0, 0));
        // Rejected, it is not late for that deadline either.
        app.note(
            id,
            Step::Rejected {
                decision: String::new(),
            },
        )
        .unwrap();
        assert_eq!(health(&app), None);
        app.delete(id);
        assert_eq!(health(&app), Some(Health::Overdue));
    }
}

#[test]
fn a_later_deadline_or_phase_counts_again() {
    let mut app = late();
    send(&mut app, Some(1), None);
    app.db
        .execute_batch(
            "INSERT INTO modules (id, project_id, name, end_date)
                 VALUES (2, 1, 'Final version', '2027-01-10');
             UPDATE tasks SET module_id = 2 WHERE id = 1;",
        )
        .unwrap();
    assert_eq!(health(&app), Some(Health::OnTrack));
    // Planned for the next conference.
    app.db
        .execute("UPDATE projects SET deadline = '2027-02-20'", [])
        .unwrap();
    let all = project_health(&app.db, "2026-12-28").unwrap();
    assert_eq!(all[0].remaining, 120); // the task without a phase counts too
}

#[test]
fn a_submission_elsewhere_changes_nothing() {
    let mut app = late();
    app.add("Another", "ICRA 2027", "2026-12-19");
    assert_eq!(health(&app), Some(Health::Overdue));
}

/// Two ideas in the project of a conference that is over since Dec 20.
fn two_ideas() -> App {
    let app = late();
    app.db
        .execute_batch(
            "UPDATE projects SET name = 'BETA 2027';
             INSERT INTO conference_projects (edition_id, project_id) VALUES ('beta27', 1);
             INSERT INTO ideas (id, title, project_id, sort_order, created_at, updated_at)
                 VALUES (2, 'Another idea', 1, 0, 'c2', ''), (3, 'Loose', NULL, 0, 'c3', '');",
        )
        .unwrap();
    app
}

fn asked(app: &App) -> Vec<SentProject> {
    let news = crate::service::submissions::news::news(&app.db, app.today(), app.now);
    news.unwrap().to_ask
}

fn asked_ideas(app: &App) -> Vec<Option<i64>> {
    let all = asked(app).into_iter();
    all.map(|p| p.idea.map(|idea| idea.id)).collect()
}

#[test]
fn each_idea_of_a_conference_is_asked_about() {
    let mut app = two_ideas();
    assert_eq!(asked_ideas(&app), [Some(1), Some(2)]);
    let first = send(&mut app, Some(1), Some(1));
    assert_eq!(asked_ideas(&app), [Some(2)]);
    assert_eq!(health(&app), Some(Health::Overdue)); // one paper is missing
    crate::service::submissions::projects::decline(&app.db, 1, Some(2)).unwrap();
    assert!(asked(&app).is_empty());
    assert_eq!(health(&app), None);
    app.delete(first);
    assert_eq!(asked_ideas(&app), [Some(1)]);
    // Without an idea it is the project's own paper.
    app.db
        .execute("UPDATE ideas SET project_id = NULL", [])
        .unwrap();
    assert_eq!(asked_ideas(&app), [None]);
    send(&mut app, Some(1), None);
    assert!(asked(&app).is_empty());
}

#[test]
fn a_planned_paper_goes_on_from_where_it_was_turned_down() {
    let mut app = two_ideas();
    app.now = ms("2026-12-10 10:00");
    app.db
        .execute("UPDATE ideas SET project_id = NULL", [])
        .unwrap();
    let new = NewSubmission {
        idea_id: Some(1),
        author: AuthorPlace::Second,
        is_corresponding: true,
        ..sent("Small things", "ALPHA 2026", "2026-09-01")
    };
    let old = app.send(&new).unwrap().id;
    app.note(
        old,
        Step::Rejected {
            decision: String::new(),
        },
    )
    .unwrap();
    assert_eq!(app.get(old).planned_for, None);
    app.db
        .execute("UPDATE ideas SET project_id = 1 WHERE id = 1", [])
        .unwrap();
    assert_eq!(app.get(old).planned_for.as_deref(), Some("BETA 2027"));
    // Planned on the idea's page: there is nothing left to choose.
    assert_eq!(app.get(old).needs, None);

    app.now = ms("2026-12-28 10:00");
    let ask = asked(&app).remove(0);
    assert_eq!(ask.previous.as_ref().map(|p| p.id), Some(old));
    assert_eq!(
        (ask.author, ask.is_corresponding),
        (AuthorPlace::Second, true)
    );
    let next = NewSubmission {
        project_id: Some(1),
        previous_id: Some(old),
        ..sent("Small things", &ask.venue, "2026-12-19")
    };
    app.send(&next).unwrap();
    assert!(asked(&app).is_empty());
    assert_eq!(app.get(old).planned_for, None);
}

// ---------------------------------------------------------------------------
// A journal, by a target date of the user's own

/// The idea 1 is in a journal's project with this target date.
fn for_journal(target: Option<&str>) -> App {
    let app = late();
    let sql = "UPDATE projects SET name = 'Neuro Letters', template = 'journal', deadline = ?1";
    app.db.execute(sql, [target]).unwrap();
    app
}

#[test]
fn a_journal_is_asked_about_once_its_target_date_is_over() {
    let mut app = for_journal(None);
    assert!(asked(&app).is_empty());
    for (target, is_asked) in [
        ("2026-12-29", false),
        ("2026-12-28", false), // the day is not over
        ("2026-12-27", true),
        ("2026-08-01", false), // of the time before this version
    ] {
        app = for_journal(Some(target));
        assert_eq!(!asked(&app).is_empty(), is_asked, "{target}");
    }
    let app = for_journal(Some("2026-12-27"));
    let ask = asked(&app).remove(0);
    assert_eq!(
        (ask.venue.as_str(), ask.kind, ask.deadline.as_str()),
        ("Neuro Letters", VenueKind::Journal, "2026-12-27")
    );
    assert_eq!(asked(&two_ideas()).remove(0).kind, VenueKind::Conference);
    // Asking makes nothing late that was not.
    assert_eq!(health(&app), Some(Health::Overdue));
    crate::service::submissions::projects::decline(&app.db, 1, Some(1)).unwrap();
    assert!(asked(&app).is_empty());
}

#[test]
fn a_journal_without_a_paper_or_put_away_is_not_asked_about() {
    for sql in [
        "UPDATE ideas SET project_id = NULL",
        "UPDATE ideas SET status = 'Dropped'",
        "UPDATE projects SET is_archived = 1",
        "UPDATE projects SET template = 'blank'",
    ] {
        let app = for_journal(Some("2026-12-20"));
        app.db.execute(sql, []).unwrap();
        assert!(asked(&app).is_empty(), "{sql}");
    }
}

#[test]
fn a_paper_sent_long_before_the_target_date_is_sent() {
    let mut app = for_journal(Some("2026-12-20"));
    let new = NewSubmission {
        project_id: Some(1),
        idea_id: Some(1),
        ..sent("Small things", "Neuro Letters", "2026-07-01")
    };
    let id = app.send(&new).unwrap().id;
    assert!(asked(&app).is_empty());
    // Turned down before the date: whether to send it again is asked elsewhere.
    let rejected = Step::Rejected {
        decision: String::new(),
    };
    app.now = ms("2026-12-10 10:00");
    app.note(id, rejected).unwrap();
    app.now = ms("2026-12-28 10:00");
    assert!(asked(&app).is_empty());
    // Planned there once more, before the date, it is waited for again.
    app.now = ms("2026-12-12 10:00");
    app.note(id, Step::Planned { project_id: 1 }).unwrap();
    app.now = ms("2026-12-28 10:00");
    assert_eq!(asked(&app).remove(0).previous.map(|p| p.id), Some(id));
}

/// The idea 1 has a rejected paper; the project 1 is not over yet.
fn turned_down(app: &mut App) -> i64 {
    app.now = ms("2026-12-10 10:00");
    let new = NewSubmission {
        idea_id: Some(1),
        ..sent("Small things", "ALPHA 2026", "2026-09-01")
    };
    let id = app.send(&new).unwrap().id;
    let decision = String::new();
    app.note(id, Step::Rejected { decision }).unwrap();
    id
}

#[test]
fn a_target_date_that_had_passed_before_the_plan_is_not_asked_about() {
    for (target, is_journal, is_asked) in [
        ("2026-12-09", true, false),
        ("2026-12-10", true, true),
        ("2026-12-09", false, false),
        ("2026-12-10", false, true),
    ] {
        let mut app = for_journal(Some(target));
        if !is_journal {
            let sql = "INSERT INTO conference_projects (edition_id, project_id) VALUES ('b', 1)";
            app.db.execute(sql, []).unwrap();
        }
        let id = turned_down(&mut app);
        app.note(id, Step::Planned { project_id: 1 }).unwrap();
        app.now = ms("2026-12-28 10:00");
        assert_eq!(!asked(&app).is_empty(), is_asked, "{target}");
    }
}

#[test]
fn a_paper_sent_elsewhere_after_the_plan_is_not_asked_about() {
    let journal = || for_journal(Some("2026-12-20"));
    let conference = || {
        let app = two_ideas();
        app.db
            .execute("DELETE FROM ideas WHERE id = 2", [])
            .unwrap();
        app
    };
    for mut app in [conference(), journal()] {
        let id = turned_down(&mut app);
        app.note(id, Step::Planned { project_id: 1 }).unwrap();
        let elsewhere = NewSubmission {
            previous_id: Some(id),
            ..sent("Small things", "Brain", "2026-12-10")
        };
        let there = app.send(&elsewhere).unwrap().id;
        app.now = ms("2026-12-28 10:00");
        assert!(asked(&app).is_empty());
        // Turned down there before the date: a hand has the idea here, so that
        // is where this one is planned to go.
        app.now = ms("2026-12-15 10:00");
        let decision = String::new();
        app.note(there, Step::Rejected { decision }).unwrap();
        app.now = ms("2026-12-28 10:00");
        assert!(app.get(there).planned_for.is_some());
        assert_eq!(asked_ideas(&app), [Some(1)]);
    }
}

#[test]
fn a_deleted_plan_is_not_asked_about_though_the_idea_stays() {
    let journal = || for_journal(Some("2026-12-20"));
    let conference = || {
        let app = two_ideas();
        let sql = "DELETE FROM ideas WHERE id = 2";
        app.db.execute(sql, []).unwrap();
        app
    };
    // The idea was there before the plan; or the plan is from 0.3.1.
    for (mut app, is_old) in [
        (journal(), false),
        (conference(), false),
        (journal(), true),
        (conference(), true),
    ] {
        let id = turned_down(&mut app);
        app.note(id, Step::Planned { project_id: 1 }).unwrap();
        if is_old {
            let sql = "UPDATE submission_events SET idea_id = NULL";
            app.db.execute(sql, []).unwrap();
        }
        let all = query::events(&app.db, id).unwrap();
        let step = all.iter().find(|e| e.what == "Planned").unwrap().id;
        app.delete_step(step).unwrap();
        assert_eq!(app.get(id).needs, Some(Need::ChooseNext));
        app.now = ms("2026-12-28 10:00");
        assert!(asked(&app).is_empty(), "{is_old}");
        app.undo();
        assert_eq!(asked_ideas(&app), [Some(1)]);
    }
}

#[test]
fn a_plan_on_the_ideas_page_is_over_once_the_paper_is_elsewhere() {
    let mut app = for_journal(Some("2026-12-20"));
    let id = turned_down(&mut app);
    let elsewhere = NewSubmission {
        previous_id: Some(id),
        ..sent("Small things", "Brain", "2026-12-10")
    };
    app.send(&elsewhere).unwrap();
    app.now = ms("2026-12-28 10:00");
    assert!(asked(&app).is_empty());
}
