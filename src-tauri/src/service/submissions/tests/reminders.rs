//! What Windows says, and when; and the question about conference projects.

use super::*;
use crate::domain::conference::{parse_all, tests::SAMPLE};
use crate::service::conferences;
use crate::service::submissions::reminders::{skip_past, take, Reminder};
use crate::service::submissions::{news, projects};

impl App {
    fn said(&mut self, time: &str) -> Option<Reminder> {
        self.now = ms(time);
        take(&self.db, self.today(), self.now, "en").unwrap()
    }

    /// The title alone, "" when nothing is said.
    fn title(&mut self, time: &str) -> String {
        self.said(time).map_or(String::new(), |r| r.title)
    }
}

#[test]
fn twice_before_a_deadline_and_never_at_night() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-05 04:00"))).unwrap();
    assert_eq!(app.title("2027-01-02 19:59"), "");
    // 48 hours before is Sunday, 04:00: Saturday evening.
    let first = app.said("2027-01-02 20:00").unwrap();
    assert_eq!(
        first.title,
        "AAMAS 2027: Rebuttal due Tue 04:00, finish Mon"
    );
    assert_eq!((first.body.as_str(), first.id), ("", Some(id)));
    assert_eq!(app.title("2027-01-02 20:01"), "");
    assert_eq!(app.title("2027-01-04 15:59"), "");
    assert_eq!(
        app.title("2027-01-04 16:00"),
        "AAMAS 2027: Rebuttal due Tue 04:00, finish Mon"
    );
    assert_eq!(app.title("2027-01-05 09:00"), "");
}

#[test]
fn a_reminder_has_the_days_of_the_language() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Secret paper", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-05 04:00"))).unwrap();
    let now = ms("2027-01-02 20:00");
    let said = take(&app.db, app.today(), now, "zh-Hans").unwrap().unwrap();
    assert!(said.title.starts_with("AAMAS 2027"), "{}", said.title);
    assert!(said.title.contains("周二 04:00"), "{}", said.title);
    assert!(said.title.contains("周一"), "{}", said.title);
}

#[test]
fn asleep_through_both_it_is_said_once() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-05 20:00"))).unwrap();
    assert_eq!(
        app.title("2027-01-05 15:00"),
        "AAMAS 2027: Rebuttal due Tue 20:00"
    );
    assert_eq!(app.title("2027-01-05 15:01"), "");
    // The clock is set back, and a day later the deadline has gone by.
    assert_eq!(app.title("2027-01-04 21:00"), "");
    app.change(id, SubmissionChange::DueAt(Some(ms("2027-01-09 20:00"))))
        .unwrap();
    assert_eq!(app.title("2027-01-10 12:00"), "");
}

#[test]
fn what_was_past_when_it_was_written_is_not_said() {
    let mut app = App::at("2027-01-04 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-05 20:00"))).unwrap();
    assert_eq!(app.title("2027-01-04 10:01"), ""); // 34 hours are left
    assert_ne!(app.title("2027-01-05 08:00"), "");
    // Written on the day itself.
    app.now = ms("2027-01-05 10:00");
    app.change(
        id,
        SubmissionChange::DecisionOn(Some("2027-01-05".into()), None),
    )
    .unwrap();
    assert_eq!(app.title("2027-01-05 12:00"), "");
}

#[test]
fn on_the_day_to_look() {
    let mut app = App::at("2026-12-10 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.change(id, SubmissionChange::ReviewsOn(Some("2026-12-15".into())))
        .unwrap();
    app.change(
        id,
        SubmissionChange::DecisionOn(Some("2026-12-21".into()), None),
    )
    .unwrap();
    assert_eq!(app.title("2026-12-15 08:59"), "");
    assert_eq!(
        app.title("2026-12-15 09:00"),
        "AAMAS 2027: reviews are due today"
    );
    assert_eq!(app.title("2026-12-16 09:00"), "");
    // EnvForIO was closed on the day.
    assert_eq!(
        app.title("2026-12-23 07:00"),
        "AAMAS 2027: decisions were due Dec 21"
    );
    app.note(id, Step::WroteToEditor).unwrap(); // look again in a month
    assert_eq!(
        app.title("2027-01-23 09:00"),
        "AAMAS 2027: time to look at the site again"
    );
    app.note(id, Step::NoChange).unwrap(); // "Do not remind me"
    assert_eq!(app.title("2027-05-23 09:00"), "");
    app.note(
        id,
        Step::Rejected {
            decision: String::new(),
        },
    )
    .unwrap();
    assert_eq!(app.title("2027-06-23 09:00"), "");
}

#[test]
fn a_coauthor_who_has_it_leaves_one_reminder() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-05 20:00"))).unwrap();
    app.note(id, Step::Coauthor { has_it: true }).unwrap();
    assert_eq!(app.title("2027-01-04 10:00"), "");
    assert_eq!(
        app.title("2027-01-05 08:00"),
        "AAMAS 2027: Rebuttal due Tue 20:00, with your coauthor"
    );
}

#[test]
fn several_make_one_notice_without_titles() {
    let mut app = App::at("2026-12-28 10:00");
    for n in 1..=5 {
        let id = app.add(
            &format!("Secret paper {n}"),
            &format!("Venue {n}"),
            "2026-10-09",
        );
        app.change(
            id,
            SubmissionChange::DecisionOn(Some("2027-01-05".into()), None),
        )
        .unwrap();
        if n == 5 {
            app.note(id, out(Some("2027-01-06 20:00"))).unwrap();
        }
    }
    let all = app.said("2027-01-05 09:00").unwrap();
    assert_eq!(
        (all.title.as_str(), all.id),
        ("5 submissions need you", None)
    );
    assert_eq!(
        all.body,
        "Venue 5: Rebuttal due Wed 20:00\nVenue 5: decisions are due today\n\
         Venue 4: decisions are due today\nand 3 more"
    );
}

#[test]
fn a_restored_backup_does_not_say_old_news() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.change(
        id,
        SubmissionChange::DecisionOn(Some("2026-12-30".into()), None),
    )
    .unwrap();
    app.now = ms("2027-01-05 10:00");
    skip_past(&app.db, app.today(), app.now).unwrap();
    assert_eq!(app.title("2027-01-05 10:01"), "");
}

#[test]
fn asks_about_a_conference_project_until_told() {
    let mut app = App::at("2026-12-28 10:00");
    let list = parse_all(SAMPLE).unwrap();
    conferences::replace_all(&mut app.db, &list, "2026-11-20T00:00:00Z").unwrap();
    app.db
        .execute_batch(
            "INSERT INTO projects (id, name, deadline, created_at, updated_at)
                 VALUES (1, 'Our paper', '2026-12-20', 'c1', ''),
                        (2, 'Later one', '2026-12-28', 'c2', ''),
                        (3, 'Long ago', '2026-02-01', 'c3', ''),
                        (4, 'No conference', '2026-12-20', 'c4', ''),
                        (5, 'Sent by hand', '2026-12-20', 'c5', '');
             INSERT INTO conference_projects (edition_id, project_id)
                 VALUES ('a', 1), ('b', 2), ('c', 3), ('e', 5);
             INSERT INTO ideas (id, title, project_id, sort_order, created_at, updated_at)
                 VALUES (1, 'The idea', 1, 0, '', '');",
        )
        .unwrap();
    app.add("X", "sent by hand", "2026-12-20");
    let asked = |app: &App| -> Vec<i64> {
        let news = news::news(&app.db, app.today(), app.now).unwrap();
        news.to_ask.iter().map(|p| p.project_id).collect()
    };
    assert_eq!(asked(&app), [1]);
    let news = news::news(&app.db, app.today(), app.now).unwrap();
    assert_eq!(news.to_ask[0].deadline, "2026-12-20");
    assert_eq!(news.to_ask[0].idea.as_ref().unwrap().title, "The idea");

    let of_idea = NewSubmission {
        idea_id: Some(1),
        ..sent("X", "Named otherwise", "2026-12-19")
    };
    app.send(&of_idea).unwrap();
    assert_eq!(asked(&app), [1]); // it may be at a journal
    let to_it = SubmissionChange::Venue("Our paper".into());
    let id = query::list(&app.db).unwrap()[0].id.max(2);
    app.change(id, to_it).unwrap();
    assert!(asked(&app).is_empty());
    app.undo();
    app.undo();
    projects::decline(&app.db, 1, Some(1)).unwrap();
    projects::decline(&app.db, 1, Some(1)).unwrap();
    assert!(asked(&app).is_empty());
    app.now = ms("2026-12-29 10:00");
    assert_eq!(asked(&app), [2]);
}

#[test]
fn own_dates_are_reminded_of_like_deadlines() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Secret paper", "AAMAS 2027", "2026-10-09");
    app.date(id, own("Copyright form", "2027-01-12")).unwrap();
    let rebuttal = SubmissionDateInput {
        kind: SubmissionDateKind::Reply,
        due_at: Some(ms("2027-01-20 04:00")),
        ..own("", "2027-01-20")
    };
    app.date(id, rebuttal).unwrap();
    let last = SubmissionDateInput {
        kind: SubmissionDateKind::SendFinal,
        ..own("", "2027-02-10")
    };
    app.date(id, last).unwrap();
    app.db
        .execute("UPDATE submissions SET look_on = NULL", [])
        .unwrap();
    assert_eq!(app.title("2027-01-11 08:59"), "");
    assert_eq!(
        app.title("2027-01-11 09:00"),
        "AAMAS 2027: Copyright form, tomorrow"
    );
    assert_eq!(app.title("2027-01-11 21:00"), "");
    assert_eq!(
        app.title("2027-01-12 10:00"),
        "AAMAS 2027: Copyright form, today"
    );
    assert_eq!(app.title("2027-01-13 10:00"), "");
    assert_eq!(
        app.title("2027-01-17 20:00"),
        "AAMAS 2027: Rebuttal due Wed 04:00, finish Tue"
    );
    // Closed on the day before: only that it is today.
    assert_eq!(
        app.title("2027-02-10 11:00"),
        "AAMAS 2027: Camera-ready due today"
    );
}

#[test]
fn a_date_that_is_done_or_of_a_paper_that_is_out_says_nothing() {
    let mut app = App::at("2026-12-28 10:00");
    let done = app.add("A", "AAMAS 2027", "2026-10-09");
    let date = app.date(done, own("Registration", "2027-01-12")).unwrap();
    let ticked = SubmissionDateInput {
        done_on: Some("2026-12-28".into()),
        ..own("Registration", "2027-01-12")
    };
    app.change_date(date, ticked).unwrap();
    let out = app.add("B", "ICRA 2027", "2026-10-09");
    app.date(out, own("Registration", "2027-01-12")).unwrap();
    app.note(
        out,
        Step::Rejected {
            decision: String::new(),
        },
    )
    .unwrap();
    app.db
        .execute("UPDATE submissions SET look_on = NULL", [])
        .unwrap();
    assert_eq!(app.title("2027-01-12 10:00"), "");
    // Written on the day itself, after nine.
    app.now = ms("2027-01-12 10:00");
    app.date(done, own("Slides", "2027-01-12")).unwrap();
    assert_eq!(app.title("2027-01-12 10:01"), "");
}

#[test]
fn a_decision_ends_the_reminders_of_what_was_planned() {
    use SubmissionDateKind::{Reply, Revise};
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    for kind in [Reply, Revise] {
        let date = SubmissionDateInput {
            kind,
            ..own("", "2027-01-12")
        };
        app.date(id, date).unwrap();
    }
    app.date(id, own("Registration", "2027-01-20")).unwrap();
    let due_at = None;
    app.note(
        id,
        Step::Accepted {
            due_at,
            decision: String::new(),
        },
    )
    .unwrap();
    assert_eq!(app.title("2027-01-12 10:00"), "");
    assert_eq!(
        app.title("2027-01-20 10:00"),
        "AAMAS 2027: Registration, today"
    );
}
