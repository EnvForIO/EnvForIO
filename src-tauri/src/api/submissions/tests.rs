//! Every command, called as a window calls it, with the app's real state. A
//! command that locks the database twice panics here (see `AppState::db`).

use tauri::test::{mock_app, MockRuntime};
use tauri::{App, Manager};

use super::*;
use crate::api::tasks::{set_task_done, undo_now};
use crate::entity::submission::{AuthorPlace, PointState, Step, SubmissionDateKind, VenueKind};

fn app(folder: &tempfile::TempDir) -> App<MockRuntime> {
    let app = mock_app();
    let state = AppState::open_at(folder.path().join("envio.db"));
    app.manage(state.unwrap_or_else(|_| panic!("no database")));
    app
}

fn paper() -> NewSubmission {
    NewSubmission {
        title: "Small things".into(),
        venue: "AAMAS 2027".into(),
        kind: VenueKind::Conference,
        submitted_on: "2026-01-09".into(),
        publisher: String::new(),
        number: String::new(),
        site: String::new(),
        idea_id: None,
        project_id: None,
        previous_id: None,
        author: AuthorPlace::First,
        is_corresponding: false,
        round: 0,
        decision_on: (None, None),
        dates: Vec::new(),
        to_revise: false,
    }
}

fn step(step: Step) -> Noted {
    Noted {
        step,
        since: None,
        look_on: None,
    }
}

#[test]
fn every_command_answers() {
    let folder = tempfile::tempdir().unwrap();
    let app = app(&folder);
    let state = || app.state::<AppState>();

    let id = add_submission(state(), paper()).unwrap().id;
    change_submission(state(), id, SubmissionChange::Number("12".into())).unwrap();
    let reply = Step::ReviewsOut {
        reply: true,
        due_at: None,
    };
    assert!(note_submission(state(), id, step(reply))
        .unwrap()
        .undo
        .is_some());
    assert!(!list_submission_events(state(), id).unwrap().is_empty());
    guess_venue(state(), "ICLR 2027".into()).unwrap();
    let date = |name: &str| SubmissionDateInput {
        kind: SubmissionDateKind::Other,
        name: name.into(),
        day: "2099-01-12".into(),
        due_at: None,
        done_on: None,
    };
    let form = add_submission_date(state(), id, date("Copyright form"))
        .unwrap()
        .id;
    let changed = change_submission_date(state(), form, date("Form")).unwrap();
    assert_eq!(changed.name, "Form");
    let change = delete_submission_date(state(), form).unwrap();
    undo_now(&state(), None, Some(change)).unwrap();
    assert_eq!(get_submission(state(), id).unwrap().dates.len(), 1);
    let letter = SubmissionDateInput {
        kind: SubmissionDateKind::Revise,
        ..date("")
    };
    let sent = send_submission_date(state(), id, None, letter, step(Step::RevisionSent));
    undo_now(&state(), None, sent.unwrap().undo).unwrap();
    assert_eq!(get_submission(state(), id).unwrap().dates.len(), 1);
    let sent = list_submission_events(state(), id).unwrap().pop().unwrap();
    let moved = change_submission_event(state(), sent.id, "2026-01-08".into(), String::new(), None);
    assert_eq!(moved.unwrap().date, "2026-01-08");

    let text = "Reviewer 1:\nRating: 5\nGood.\nReviewer 2:\nBad.".to_string();
    let drafts = read_reviews(state(), text).unwrap();
    let kept = add_reviews(state(), id, drafts).unwrap().reviews;
    let (first, second) = (kept[0].id, kept[1].id);
    change_review(state(), first, ReviewChange::Score(Some(6.0))).unwrap();
    change_review(state(), first, ReviewChange::Text("Other".into())).unwrap();
    let found = |changes| FoundReview {
        review: first,
        changes,
    };
    let text = vec![ReviewChange::Text("SECRET".into())];
    assert!(keep_reviews(state(), id, Vec::new(), vec![found(text)])
        .unwrap()
        .is_some());
    assert_eq!(
        keep_reviews(state(), id, Vec::new(), Vec::new()).unwrap(),
        None
    );
    let wrong = vec![
        ReviewChange::Text("NOT KEPT".into()),
        ReviewChange::Reviewer(String::new()),
    ];
    assert!(keep_reviews(state(), id, Vec::new(), vec![found(wrong)]).is_err());
    let change = delete_review(state(), second).unwrap();
    undo_now(&state(), None, Some(change)).unwrap();

    let new = |title: &str| NewPoint {
        submission_id: id,
        review_id: Some(first),
        title: title.into(),
        quote: "words".into(),
    };
    let a = add_point(state(), new("a")).unwrap().id;
    let b = add_point(state(), new("b")).unwrap().id;
    move_points(state(), id, vec![b, a]).unwrap();
    for change in [
        PointChange::Title("c".into()),
        PointChange::Quote("others".into()),
        PointChange::State(PointState::Done),
        PointChange::Reply("yes".into()),
        PointChange::SameAs(Some(b)),
        PointChange::Run(None),
        PointChange::AsTask(true),
    ] {
        change_point(state(), a, change).unwrap();
    }
    let task = change_point(state(), b, PointChange::AsTask(true))
        .unwrap()
        .task_id;
    set_task_done(state(), task.unwrap(), true).unwrap();
    // The two that froze the app: one of several tasks, then the last one.
    assert_eq!(
        change_point(state(), a, PointChange::AsTask(false))
            .unwrap()
            .task_id,
        None
    );
    assert_eq!(
        change_point(state(), b, PointChange::AsTask(false))
            .unwrap()
            .task_id,
        None
    );
    assert_eq!(delete_task_of_point(state(), b).unwrap(), None);
    undo_now(&state(), None, None).unwrap();
    assert!(get_reviews(state(), id)
        .unwrap()
        .points
        .iter()
        .any(|p| p.task_id.is_some()));
    delete_point(state(), b).unwrap();
    delete_review_texts(state(), id).unwrap();

    note_submission(
        state(),
        id,
        step(Step::Rejected {
            decision: String::new(),
        }),
    )
    .unwrap();
    let again = NewSubmission {
        previous_id: Some(id),
        ..paper()
    };
    let next = add_submission(state(), again).unwrap().id;
    get_submission_news(state()).unwrap();
    assert_eq!(take_lost_reviews(state()).unwrap(), None);
    assert!(decline_submission(state(), 9, None).is_err());
    let change = delete_submission(state(), next).unwrap();
    undo_now(&state(), None, Some(change)).unwrap();
    assert_eq!(list_submissions(state()).unwrap().len(), 2);
    assert_eq!(
        get_submission(state(), next).unwrap().previous.unwrap().id,
        id
    );
}

#[test]
#[should_panic(expected = "locked twice")]
fn a_second_lock_panics_instead_of_waiting_for_itself() {
    let folder = tempfile::tempdir().unwrap();
    let app = app(&folder);
    let state = app.state::<AppState>();
    let _first = state.db();
    let _second = state.db();
}

/// The words of `submissions.paper.mark.*` in the interface.
#[test]
fn undo_calls_a_step_what_its_button_says() {
    let text = include_str!("../../../../locales/en.json");
    let words: serde_json::Value = serde_json::from_str(text).unwrap();
    for (kind, venue) in [
        (VenueKind::Conference, "Conference"),
        (VenueKind::Journal, "Journal"),
    ] {
        for (step, what) in [
            (Step::ReplySent, "Reply"),
            (Step::RevisionSent, "Revise"),
            (Step::FinalSent, "SendFinal"),
        ] {
            let button = &words[format!("submissions.paper.mark.{what}.{venue}")];
            assert_eq!(button.as_str(), Some(step_label(&step, kind)));
        }
    }
}
