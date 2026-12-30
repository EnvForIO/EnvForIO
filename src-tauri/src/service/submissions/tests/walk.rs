//! One deadline through all that can happen to it before it comes: sleep, a
//! restart, another date, a step, a decision, another time zone.

use super::*;
use crate::service::submissions::reminders::take;

fn said(app: &mut App, time: &str) -> String {
    app.now = ms(time);
    let said = take(&app.db, app.today(), app.now, "en").unwrap();
    said.map_or(String::new(), |reminder| reminder.title)
}

/// Asked for on Dec 28: a rebuttal until Tuesday, Jan 12, 20:00.
fn asked() -> (App, i64) {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-12 20:00"))).unwrap();
    (app, id)
}

const TUE: &str = "AAMAS 2027: Rebuttal due Tue 20:00";

#[test]
fn asleep_over_the_first_the_second_still_comes() {
    let (mut app, _) = asked();
    assert_eq!(said(&mut app, "2027-01-10 19:59"), "");
    // Awake a day late: 48 hours are over, 12 are not.
    assert_eq!(said(&mut app, "2027-01-11 21:00"), TUE);
    assert_eq!(said(&mut app, "2027-01-11 21:01"), "");
    assert_eq!(said(&mut app, "2027-01-12 07:59"), "");
    assert_eq!(said(&mut app, "2027-01-12 08:00"), TUE);
    // Asleep until it is over: nothing can be done any more.
    let (mut app, _) = asked();
    assert_eq!(said(&mut app, "2027-01-12 20:00"), "");
}

#[test]
fn another_date_is_another_deadline() {
    let (mut app, id) = asked();
    let due = |time: &str| SubmissionChange::DueAt(Some(ms(time)));
    assert_eq!(said(&mut app, "2027-01-10 20:00"), TUE);
    app.change(id, due("2027-01-14 20:00")).unwrap();
    assert_eq!(said(&mut app, "2027-01-12 08:00"), ""); // of the old one
    let thu = "AAMAS 2027: Rebuttal due Thu 20:00";
    assert_eq!(said(&mut app, "2027-01-12 20:00"), thu);
    // Nearer than two days: the user knows, the last word still comes.
    app.change(id, due("2027-01-13 20:00")).unwrap();
    assert_eq!(said(&mut app, "2027-01-12 20:01"), "");
    let wed = "AAMAS 2027: Rebuttal due Wed 20:00";
    assert_eq!(said(&mut app, "2027-01-13 08:00"), wed);
    // Back to the one before: what was said of it is not said again.
    app.undo();
    assert_eq!(said(&mut app, "2027-01-13 08:01"), "");
    assert_eq!(said(&mut app, "2027-01-14 08:00"), thu);
}

#[test]
fn sent_or_decided_it_is_quiet_and_taken_back_it_goes_on() {
    let (mut app, id) = asked();
    assert_eq!(said(&mut app, "2027-01-10 20:00"), TUE);
    app.note(id, Step::ReplySent).unwrap();
    assert_eq!(said(&mut app, "2027-01-11 10:00"), "");
    app.undo();
    assert_eq!(said(&mut app, "2027-01-11 10:01"), "");
    let decision = String::new();
    app.note(id, Step::Rejected { decision }).unwrap();
    assert_eq!(said(&mut app, "2027-01-12 08:00"), "");
    app.undo();
    assert_eq!(said(&mut app, "2027-01-12 08:01"), TUE);
}

#[test]
fn a_day_that_has_come_is_not_tomorrow() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.date(id, own("Copyright form", "2027-01-12")).unwrap();
    // Closed the day before, and started before nine on the day itself.
    assert_eq!(said(&mut app, "2027-01-12 08:00"), "");
    assert_eq!(
        said(&mut app, "2027-01-12 09:00"),
        "AAMAS 2027: Copyright form, today"
    );
}

// ---------------------------------------------------------------------------
// Another time zone

#[test]
fn the_history_has_the_hours_of_here() {
    let (mut app, id) = asked();
    let due_at = Some(ms("2027-01-20 02:00"));
    let form = SubmissionDateInput {
        due_at,
        ..own("Copyright form", "2027-01-20")
    };
    app.date(id, form).unwrap();
    // As they were written where it is another hour, and another day.
    app.db
        .execute_batch(
            "UPDATE submission_events SET detail = '2027-01-13 09:00' WHERE what = 'ReviewsOut';
             UPDATE submission_dates SET day = '2027-01-19';",
        )
        .unwrap();
    let events = query::events(&app.db, id).unwrap();
    let asking = events.iter().find(|e| e.what == "ReviewsOut").unwrap();
    assert_eq!(asking.detail, "2027-01-12 20:00");
    assert_eq!(app.get(id).dates[0].day, "2027-01-20");
}

/// The zone of a process is set from outside, so each part is one of its own.
#[cfg(unix)]
#[test]
fn a_deadline_travels_with_the_user() {
    const NAME: &str = "service::submissions::tests::walk::a_deadline_travels_with_the_user";
    const PLACE: &str = "ENVFORIO_TEST_PLACE";
    let utc = |text: &str| {
        let time = NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M").unwrap();
        time.and_utc().timestamp_millis()
    };
    let say = |app: &mut App, time: &str| -> String {
        app.now = utc(time);
        let said = take(&app.db, app.today(), app.now, "en").unwrap();
        said.map_or(String::new(), |reminder| reminder.title)
    };
    let Ok(place) = std::env::var(PLACE) else {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("envio.db");
        for zone in ["Asia/Shanghai", "America/New_York"] {
            let part = std::process::Command::new(std::env::current_exe().unwrap())
                .args([NAME, "--exact"])
                .env("TZ", zone)
                .env(PLACE, &file)
                .output()
                .unwrap();
            let told = String::from_utf8_lossy(&part.stdout);
            assert!(part.status.success(), "{zone}: {told}");
            assert!(told.contains("1 passed"), "{zone}: {told}");
        }
        return;
    };
    let is_first = !std::path::Path::new(&place).exists();
    let mut app = App {
        db: crate::db::open(std::path::Path::new(&place)).unwrap(),
        ..App::at("2026-12-28 10:00")
    };
    if is_first {
        let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
        app.note(id, out(Some("2027-01-05 20:00"))).unwrap(); // 12:00 UTC
        assert_eq!(say(&mut app, "2027-01-03 11:59"), "");
        let said = "AAMAS 2027: Rebuttal due Tue 20:00";
        assert_eq!(say(&mut app, "2027-01-03 12:00"), said);
        return;
    }
    // 07:00 there. What was said is not said again, the rest by its own night.
    assert_eq!(say(&mut app, "2027-01-03 13:00"), "");
    assert_eq!(say(&mut app, "2027-01-04 23:59"), "");
    let said = "AAMAS 2027: Rebuttal due Tue 07:00";
    assert_eq!(say(&mut app, "2027-01-05 00:00"), said);
    let id = query::list(&app.db).unwrap()[0].id;
    let events = query::events(&app.db, id).unwrap();
    let asking = events.iter().find(|e| e.what == "ReviewsOut").unwrap();
    assert_eq!(asking.detail, "2027-01-05 07:00");
}
