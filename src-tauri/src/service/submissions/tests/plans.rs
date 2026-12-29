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
    app.note(old, Step::LetRest).unwrap();
    let events = query::events(&app.db, old).unwrap();
    assert_eq!(
        (events[0].what.as_str(), events[0].detail.as_str()),
        ("LetRest", "BETA 2027")
    );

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

#[test]
fn a_journal_can_be_next_with_a_date_or_without() {
    for deadline in [None, Some("2027-03-01")] {
        let mut app = late();
        app.db
            .execute("UPDATE ideas SET project_id = NULL", [])
            .unwrap();
        let new = NewSubmission {
            idea_id: Some(1),
            kind: VenueKind::Journal,
            ..sent("Small things", "Journal of Things", "2026-09-01")
        };
        let old = app.send(&new).unwrap().id;
        let plan = |app: &App, id: i64, name: &str, template: &str, made: &str| {
            let sql = "INSERT INTO projects (id, name, template, deadline, created_at, updated_at)
                           VALUES (?1, ?2, ?3, ?4, ?5, '')";
            let made = chrono::DateTime::from_timestamp_millis(ms(made)).unwrap();
            let row = rusqlite::params![id, name, template, deadline, made.to_rfc3339()];
            app.db.execute(sql, row).unwrap();
            let link = "UPDATE ideas SET project_id = ?1 WHERE id = 1";
            app.db.execute(link, [id]).unwrap();
        };
        let decision = String::new();
        app.note(old, Step::Rejected { decision }).unwrap();
        let next = |app: &App| app.get(old).planned_for;
        // No date and not of a journal, or from before the paper was rejected.
        if deadline.is_none() {
            plan(&app, 7, "My thesis", "thesis", "2026-12-28 11:00");
            assert_eq!(next(&app), None);
            plan(&app, 8, "IEEE TMI", "journal", "2026-12-01 10:00");
            assert_eq!(next(&app), None);
        }
        plan(&app, 9, "IEEE TMI", "journal", "2026-12-28 10:05");
        assert_eq!(next(&app).as_deref(), Some("IEEE TMI"));
        app.note(old, Step::LetRest).unwrap();
        let events = query::events(&app.db, old).unwrap();
        assert_eq!(events[0].detail, "IEEE TMI");
        // Sent again to the same journal, as a new paper.
        plan(&app, 10, "Journal of Things", "journal", "2026-12-28 10:06");
        assert_eq!(next(&app).as_deref(), Some("Journal of Things"));
        // Once it is sent there, it is no plan.
        let next_one = NewSubmission {
            previous_id: Some(old),
            kind: VenueKind::Journal,
            ..sent("Small things", "Journal of Things", "2026-12-28")
        };
        app.send(&next_one).unwrap();
        assert_eq!(next(&app), None);
    }
}
