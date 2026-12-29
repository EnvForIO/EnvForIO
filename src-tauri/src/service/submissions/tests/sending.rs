//! A date that is saved and sent at once.

use super::*;

fn send(app: &mut App, of: i64, id: Option<i64>, day: &str, on: &str) -> AppResult<()> {
    let (today, now) = (app.today(), app.now);
    let date = SubmissionDateInput {
        kind: SubmissionDateKind::Revise,
        ..own("", day)
    };
    let noted = Noted {
        step: Step::RevisionSent,
        since: Some(on.into()),
        look_on: None,
    };
    app.changing(of, |db, _| {
        while_changing(db, of, today, now, || {
            noting::send_date(db, of, id, &date, &noted, today, now)
        })
    })
}

#[test]
fn one_undo_takes_back_the_date_and_its_sending() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    let before = app.everything();
    send(&mut app, id, None, "2027-01-10", "2026-12-20").unwrap();
    let s = app.get(id);
    let [date] = &s.dates[..] else {
        panic!("not one date: {:?}", s.dates)
    };
    assert_eq!(
        (date.day.as_str(), date.done_on.as_deref()),
        ("2027-01-10", Some("2026-12-20"))
    );
    assert!(date.sent_by.is_some());
    assert_eq!((s.stage, s.round), (SubmissionStage::RevisionSent, 1));
    let after = app.everything();
    let undone = app.undo();
    assert_eq!(app.everything(), before);
    let again = app.redo(&undone);
    assert_eq!(app.everything(), after);
    app.redo(&again);
    assert_eq!(app.everything(), before);
}

#[test]
fn a_known_date_gets_its_other_day_with_it() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    let planned = SubmissionDateInput {
        kind: SubmissionDateKind::Revise,
        ..own("", "2027-02-26")
    };
    let date = app.date(id, planned).unwrap();
    let before = app.everything();
    send(&mut app, id, Some(date), "2027-01-10", "2026-12-28").unwrap();
    assert_eq!(app.get(id).dates.len(), 1);
    assert_eq!(app.get(id).dates[0].day, "2027-01-10");
    app.undo();
    assert_eq!(app.everything(), before);
}

#[test]
fn refused_it_leaves_no_date_behind() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    let before = app.everything();
    // Before the paper was sent, and still to come.
    for on in ["2026-01-01", "2027-01-01"] {
        assert!(send(&mut app, id, None, "2027-01-10", on).is_err());
        assert_eq!(app.everything(), before);
    }
}
