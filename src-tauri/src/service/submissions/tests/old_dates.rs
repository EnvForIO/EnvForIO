//! Dates that a step had sent before the step said so (up to 0035), where the
//! step's day was corrected after that: the two are still one thing.

use super::*;
use crate::db::updated_from;

/// A journal at 34. The revision was sent on Jun 1 and the date with it, then
/// its day was corrected to Jun 5; the reply the other way, from Sep 9 to 3.
/// Mar 1 was written down by hand, for a round before the paper was here.
const AT_34: &str = "
    INSERT INTO submissions (id, title, venue, kind, submitted_on, stage, stage_since, round,
                             noted_at, created_at)
        VALUES (1, 'Small things', 'Journal of Things', 'Journal', '2026-01-09', 'ReplySent',
                '2026-09-03', 2, 1798300000000, 'c');
    INSERT INTO submission_events (id, submission_id, date, what, detail)
        VALUES (1, 1, '2026-01-09', 'Submitted', ''), (2, 1, '2026-05-01', 'InReview', ''),
               (3, 1, '2026-06-05', 'RevisionSent', 'R2'), (4, 1, '2026-08-01', 'InReview', ''),
               (5, 1, '2026-09-03', 'ReplySent', '');
    INSERT INTO submission_dates (id, submission_id, kind, name, day, done_on)
        VALUES (1, 1, 'Revise', '', '2026-03-01', '2026-03-01'),
               (2, 1, 'Revise', '', '2026-06-10', '2026-06-01'),
               (3, 1, 'Reply', '', '2026-09-12', '2026-09-09'),
               (4, 1, 'Other', 'Form', '2026-06-01', '2026-06-01');";

fn old() -> App {
    App {
        db: updated_from(34, AT_34),
        ..App::at("2026-12-28 10:00")
    }
}

/// Each date with the step that sent it.
fn told(app: &App) -> Vec<(i64, Option<i64>)> {
    let mut dates = app.get(1).dates;
    dates.sort_by_key(|date| date.id);
    dates.iter().map(|date| (date.id, date.sent_by)).collect()
}

#[test]
fn a_sent_date_finds_its_step_though_that_was_moved() {
    let app = old();
    let both = [(1, None), (2, Some(3)), (3, Some(5)), (4, None)];
    assert_eq!(told(&app), both);
    let listed = query::list(&app.db).unwrap().remove(0);
    assert_eq!(
        listed.dates.iter().filter(|d| d.sent_by.is_some()).count(),
        2
    );
}

#[test]
fn the_step_takes_its_date_along_from_then_on() {
    let mut app = old();
    let before = app.everything();
    // The step before it moves past the day that the date still has.
    app.change_event(2, "2026-06-03", "").unwrap();
    assert_eq!(told(&app)[1], (2, Some(3)));
    app.undo();
    assert_eq!(app.everything(), before);

    app.change_event(3, "2026-06-07", "").unwrap();
    let sent = own_dates::get(&app.db, 2).unwrap();
    assert_eq!(
        (sent.done_on.as_deref(), sent.sent_by),
        (Some("2026-06-07"), Some(3))
    );
    app.undo();
    // Deleted, the letter is not sent, and its date does not say so either.
    app.now = ms("2026-06-08 10:00");
    app.delete_step(3).unwrap();
    let date = own_dates::get(&app.db, 2).unwrap();
    assert_eq!((date.done_on, date.sent_by), (None, None));
    app.undo();
    assert_eq!(app.everything(), before);
}

#[test]
fn a_past_round_written_by_hand_stays_one() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    app.note(id, Step::RevisionSent).unwrap();
    let by_hand = SubmissionDateInput {
        kind: SubmissionDateKind::Revise,
        done_on: Some("2026-06-01".into()),
        ..own("", "2026-06-10")
    };
    app.date(id, by_hand).unwrap();
    assert_eq!(app.get(id).dates[0].sent_by, None);
}
