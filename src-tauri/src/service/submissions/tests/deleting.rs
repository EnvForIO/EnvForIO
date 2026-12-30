//! Deleting a step that was noted by mistake.

use std::collections::BTreeMap;

use super::*;
use crate::db::updated_from;
use crate::service::submissions::reminders::take;

const HOUR: i64 = 3_600_000;

fn asked(due: Option<&str>) -> Step {
    Step::RevisionAsked {
        due_at: due.map(ms),
        decision: "Major revision".into(),
    }
}

fn accepted() -> Step {
    Step::Accepted {
        due_at: None,
        decision: "Accept".into(),
    }
}

fn rejected() -> Step {
    Step::Rejected {
        decision: "Reject".into(),
    }
}

fn typed(kind: SubmissionDateKind, day: &str) -> SubmissionDateInput {
    SubmissionDateInput {
        kind,
        ..own("", day)
    }
}

/// The last line of this kind.
fn line(app: &App, id: i64, what: &str) -> i64 {
    let all = query::events(&app.db, id).unwrap().into_iter();
    all.filter(|e| e.what == what).map(|e| e.id).max().unwrap()
}

fn tasks_left(app: &App) -> Vec<String> {
    let sql = "SELECT title || iif(done_at IS NULL, '', ' done') || coalesce(' ' || due_date, '')
                 FROM tasks ORDER BY id";
    let mut stmt = app.db.prepare(sql).unwrap();
    let rows = stmt.query_map([], |r| r.get(0)).unwrap();
    rows.collect::<Result<_, _>>().unwrap()
}

// ---------------------------------------------------------------------------
// Random sequences

/// Something the user does. Refused ones are left out of a sequence.
#[derive(Debug, Clone)]
enum Act {
    Note(Step, bool), // with "since today"
    Date(SubmissionDateInput),
    Review(f64),
    Counts(u32),
    Venue(Option<String>), // the day of the decision
}

fn act(app: &mut App, id: i64, act: &Act) -> bool {
    match act {
        Act::Note(step, is_dated) => {
            let (today, now) = (app.today(), app.now);
            let noted = Noted {
                step: step.clone(),
                since: is_dated.then(|| today.to_string()),
                look_on: None,
            };
            let note = |db: &Connection, _: &Texts| noting::note(db, id, &noted, today, now);
            app.changing(id, note).is_ok()
        }
        Act::Date(date) => app.date(id, date.clone()).is_ok(),
        Act::Review(score) => {
            app.review(id, "R", *score, "words");
            true
        }
        Act::Counts(n) => app
            .change(id, SubmissionChange::ReviewCount(Some(*n), Some(9)))
            .is_ok(),
        Act::Venue(day) => app
            .change(id, SubmissionChange::DecisionOn(day.clone(), None))
            .is_ok(),
    }
}

/// The whole submission as it is shown, without ids; the dates apart.
fn shown(app: &App, id: i64, with_look: bool) -> (String, String) {
    let mut s = app.get(id);
    if !with_look {
        s.look_on = None;
    }
    let mut dates: Vec<String> = std::mem::take(&mut s.dates)
        .into_iter()
        .map(|d| format!("{:?} {} {:?} {:?}", d.kind, d.day, d.due_at, d.done_on))
        .collect();
    dates.sort();
    let reviews = app.reviews(id).reviews;
    let reviews: Vec<_> = reviews.iter().map(|r| (r.round, r.score)).collect();
    s.task_id = None;
    (format!("{s:#?} {reviews:?}"), dates.join(", "))
}

fn history(app: &App, id: i64) -> Vec<String> {
    let mut all = query::events(&app.db, id).unwrap();
    all.sort_by_key(|e| e.id);
    let told = all
        .iter()
        .map(|e| format!("{} {} {} {}", e.date, e.what, e.detail, e.decision));
    told.collect()
}

fn random_act(rnd: &mut impl FnMut(u64) -> u64) -> Act {
    let due = |n: u64| Some(ms("2027-06-01 23:59") + n as i64 * 24 * HOUR);
    let kind = |n| {
        use SubmissionDateKind::{Reply, Revise, SendFinal};
        [Reply, Revise, SendFinal][n as usize]
    };
    let step = match rnd(24) {
        0 => Step::NoChange,
        1 => Step::WithEditor,
        2 | 3 => Step::InReview,
        4 | 5 => Step::ReviewsOut {
            reply: rnd(3) > 0,
            due_at: due(rnd(50)).filter(|_| rnd(2) == 0),
        },
        6 | 7 => Step::ReplySent,
        8 | 9 => Step::RevisionAsked {
            due_at: due(rnd(50)).filter(|_| rnd(2) == 0),
            decision: ["Major", "Minor", ""][rnd(3) as usize].into(),
        },
        10 | 11 => Step::RevisionSent,
        12 => accepted(),
        13 => Step::FinalSent,
        14 => rejected(),
        15 => [Step::Withdrawn, Step::LetRest][rnd(2) as usize].clone(),
        16 => Step::WroteToEditor,
        17 => Step::Coauthor {
            has_it: rnd(2) == 0,
        },
        18..=20 => {
            let day = format!("2027-07-{:02}", 1 + rnd(28));
            return Act::Date(typed(kind(rnd(3)), &day));
        }
        21 => return Act::Review(rnd(9) as f64),
        22 => return Act::Counts(rnd(9) as u32),
        _ => {
            let day = (rnd(4) > 0).then(|| format!("2027-0{}-10", 1 + rnd(5)));
            return Act::Venue(day);
        }
    };
    Act::Note(step, rnd(3) == 0)
}

#[test]
fn deleting_any_step_is_as_if_it_had_never_been_noted() {
    let mut bad: BTreeMap<String, usize> = BTreeMap::new();
    let mut compared = 0;
    for seed in 1..40u64 {
        let mut x = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15);
        let mut rnd = move |n: u64| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            x % n
        };
        // When and what; those refused never happened.
        let begin = || {
            let mut app = App::at("2026-06-01 10:00");
            let id = app.add("One", "Journal of Things", "2026-05-09");
            (app, id)
        };
        let (mut app, id) = begin();
        let mut acts: Vec<(i64, Act)> = Vec::new();
        for _ in 0..40 {
            app.now += HOUR * (1 + rnd(72) as i64);
            let one = random_act(&mut rnd);
            if acts.len() < 12 && act(&mut app, id, &one) {
                acts.push((app.now, one));
            }
        }
        // A venue's day that is taken away again leaves a look in a month only
        // if the paper is waited for just then: no line can tell that.
        let with_look = !acts.iter().any(|(_, act)| matches!(act, Act::Venue(None)));
        let end = app.now + 24 * HOUR;
        app.now = end;
        let whole = app.everything();
        let steps: Vec<i64> = {
            let mut all = query::events(&app.db, id).unwrap();
            all.sort_by_key(|e| e.id);
            all.iter().skip(1).map(|e| e.id).collect()
        };
        let noted: Vec<usize> = (0..acts.len())
            .filter(|i| matches!(acts[*i].1, Act::Note(..)))
            .collect();
        assert_eq!(steps.len(), noted.len());
        for (n, (step, without)) in steps.iter().zip(&noted).enumerate() {
            app.delete_step(*step).unwrap();
            let deleted = app.everything();
            // The same without it.
            let (mut never, same) = begin();
            let mut refused = Vec::new();
            for (i, (at, one)) in acts.iter().enumerate() {
                never.now = *at;
                if i != *without && !act(&mut never, same, one) {
                    refused.push(one.clone());
                }
            }
            never.now = end;
            let (is, dates) = shown(&app, id, with_look);
            let (should, should_dates) = shown(&never, same, with_look);
            // A date that could not have been added has no counterpart, nor has
            // the deadline that it became.
            let has_same = !refused.iter().any(|act| matches!(act, Act::Date(_)));
            compared += usize::from(has_same);
            if has_same && is != should {
                let count = bad.entry(format!("{:?}", acts[*without].1)).or_insert(0);
                *count += 1;
                if bad.values().sum::<usize>() < 4 {
                    let not_in = |a: &str, b: &str| -> Vec<String> {
                        let lines = a.lines().filter(|l| !b.contains(*l));
                        lines.map(|l| l.trim().to_string()).collect()
                    };
                    println!("seed {seed}, without {n}: {:#?}", acts);
                    println!(
                        "is {:?}\nshould {:?}",
                        not_in(&is, &should),
                        not_in(&should, &is)
                    );
                }
            }
            if has_same && dates != should_dates {
                *bad.entry(format!("dates, {:?}", acts[*without].1))
                    .or_insert(0) += 1;
                println!("seed {seed}, without {n}: {acts:#?}\n{dates}\nshould {should_dates}");
            }
            if refused.is_empty() && history(&app, id) != history(&never, same) {
                *bad.entry(format!("history, {:?}", acts[*without].1))
                    .or_insert(0) += 1;
            }
            // There and back twice.
            let mut undone = app.undo();
            for _ in 0..2 {
                assert_eq!(app.everything(), whole, "seed {seed}, undo {n}");
                undone = app.redo(&undone);
                assert_eq!(app.everything(), deleted, "seed {seed}, redo {n}");
                undone = app.redo(&undone);
            }
        }
        // All of them, in any order: what is left is a paper that was sent.
        let mut left = steps;
        while !left.is_empty() {
            let step = left.swap_remove(rnd(left.len() as u64) as usize);
            app.delete_step(step).unwrap();
        }
        let s = app.get(id);
        assert_eq!(
            (s.stage, s.round, s.needs, s.outcome, s.due_at),
            (SubmissionStage::Submitted, 0, None, None, None),
            "seed {seed}"
        );
        assert_eq!(
            (s.stage_since.as_str(), s.decision.as_str()),
            ("2026-05-09", "")
        );
    }
    assert!(compared > 100);
    assert!(bad.is_empty(), "{bad:#?}");
}

// ---------------------------------------------------------------------------
// One by one

#[test]
fn the_date_known_before_is_open_again() {
    use SubmissionDateKind::Revise;
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    app.date(id, typed(Revise, "2027-03-03")).unwrap();
    let days = |app: &App| -> Vec<String> {
        app.get(id)
            .dates
            .into_iter()
            .map(|d| format!("{} {:?}", d.day, d.done_on))
            .collect()
    };
    app.note(id, asked(None)).unwrap();
    assert!(days(&app).is_empty());
    app.delete_step(line(&app, id, "RevisionAsked")).unwrap();
    assert_eq!(days(&app), ["2027-03-03 None"]);
    assert_eq!((app.get(id).needs, app.get(id).due_at), (None, None));

    // Corrected in the meantime: the corrected day.
    app.note(id, asked(None)).unwrap();
    app.change(id, SubmissionChange::DueAt(Some(ms("2027-09-15 12:00"))))
        .unwrap();
    app.delete_step(line(&app, id, "RevisionAsked")).unwrap();
    assert_eq!(days(&app), ["2027-09-15 None"]);
    assert_eq!(history(&app, id).len(), 1); // "due date set" went with it

    // One said with the step is a part of it. One gone by is over.
    app.note(id, asked(None)).unwrap();
    app.now = ms("2027-10-01 10:00");
    app.delete_step(line(&app, id, "RevisionAsked")).unwrap();
    assert_eq!(days(&app), ["2027-09-15 Some(\"2027-09-15\")"]);
    app.note(id, asked(Some("2027-12-01 12:00"))).unwrap();
    app.delete_step(line(&app, id, "RevisionAsked")).unwrap();
    assert_eq!(days(&app).len(), 1);
}

#[test]
fn a_changed_deadline_can_be_taken_back() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    app.note(id, asked(Some("2027-03-03 12:00"))).unwrap();
    for (now, due) in [
        ("2026-12-29 10:00", "2027-04-04 12:00"),
        ("2026-12-30 10:00", "2027-05-05 12:00"),
    ] {
        app.now = ms(now);
        app.change(id, SubmissionChange::DueAt(Some(ms(due))))
            .unwrap();
    }
    let due = |app: &App| app.get(id).due_at;
    let first = line(&app, id, "DueAt") - 1;
    let last = line(&app, id, "DueAt");
    app.delete_step(first).unwrap(); // the later one holds
    assert_eq!(due(&app), Some(ms("2027-05-05 12:00")));
    app.delete_step(last).unwrap();
    assert_eq!(due(&app), Some(ms("2027-03-03 12:00")));
    assert_eq!(
        history(&app, id)[1],
        "2026-12-28 RevisionAsked 2027-03-03 12:00 Major revision"
    );
}

#[test]
fn what_the_user_corrected_by_hand_stays() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    app.change(id, SubmissionChange::Round(2)).unwrap(); // entered in R2
    let tick = |app: &mut App| app.now += HOUR;
    for _ in 0..2 {
        tick(&mut app);
        app.note(id, asked(None)).unwrap();
        tick(&mut app);
        app.note(id, Step::RevisionSent).unwrap();
        tick(&mut app);
        app.review(id, "R", 5.0, "x");
    }
    assert_eq!(app.get(id).round, 4);
    let first = query::events(&app.db, id)
        .unwrap()
        .iter()
        .filter(|e| e.detail == "R3")
        .map(|e| e.id)
        .next();
    app.delete_step(first.unwrap()).unwrap();
    assert_eq!(app.get(id).round, 3);
    let rounds: Vec<u32> = app.reviews(id).reviews.iter().map(|r| r.round).collect();
    assert_eq!(rounds, [2, 3]);
    assert!(history(&app, id)
        .iter()
        .any(|e| e.contains("RevisionSent R3")));
    // A score is never put back.
    let review = app.reviews(id).reviews[0].id;
    app.change_review(id, review, ReviewChange::Score(Some(7.0)));
    app.delete_step(line(&app, id, "ScoreChanged")).unwrap();
    assert_eq!(app.reviews(id).reviews[0].score, Some(7.0));
    let sent = line(&app, id, "Submitted");
    assert!(app.delete_step(sent).is_err());
    assert!(app.delete_step(99).is_err());
}

/// AAMAS with a reply asked for; "a" is a ticked task, "b" an open one.
fn with_tasks() -> (App, i64) {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-05 20:00"))).unwrap();
    for title in ["a", "b"] {
        let point = app.point(id, None, title, "");
        app.change_point(point, PointChange::AsTask(true)).unwrap();
        if title == "a" {
            app.change_point(point, PointChange::State(PointState::Done))
                .unwrap();
        }
    }
    (app, id)
}

#[test]
fn the_replys_task_goes_on_where_it_was() {
    let reply = "Reply to reviews, AAMAS 2027";
    let before = [format!("{reply} 2027-01-05"), "a done".into(), "b".into()];
    for steps in [
        vec![Step::ReplySent],
        vec![rejected()],
        vec![accepted()],
        vec![Step::ReplySent, rejected()],
        vec![Step::Withdrawn],
    ] {
        let (mut app, id) = with_tasks();
        assert_eq!(tasks_left(&app), before);
        for step in &steps {
            app.note(id, step.clone()).unwrap();
        }
        assert_ne!(tasks_left(&app), before);
        // The wrong ones, the first one first.
        for _ in &steps {
            let mut all = query::events(&app.db, id).unwrap();
            all.sort_by_key(|e| e.id);
            app.delete_step(all[2].id).unwrap();
        }
        let mut left = tasks_left(&app);
        left.sort();
        let mut expected = before.to_vec();
        expected.sort();
        assert_eq!(left, expected, "{steps:?}");
        assert_eq!(app.get(id).points_done, 1);
        let undone = app.undo();
        app.redo(&undone);
        let mut left = tasks_left(&app);
        left.sort();
        assert_eq!(left, expected, "{steps:?}");
    }
    // All ticked: the whole is done with the reply, and open again without.
    let (mut app, id) = with_tasks();
    let open = app.reviews(id).points[1].id;
    app.change_point(open, PointChange::State(PointState::Done))
        .unwrap();
    app.note(id, Step::ReplySent).unwrap();
    assert_eq!(tasks_left(&app)[0], format!("{reply} done"));
    app.delete_step(line(&app, id, "ReplySent")).unwrap();
    assert_eq!(tasks_left(&app)[0], format!("{reply} 2027-01-05"));
    // The step that asked: the user's task stays, but is not due.
    app.delete_step(line(&app, id, "ReviewsOut")).unwrap();
    assert_eq!(tasks_left(&app), [reply, "a done", "b done"]);
}

#[test]
fn an_older_rounds_task_stays_done() {
    let (mut app, id) = with_tasks();
    let open = app.reviews(id).points[1].id;
    app.change_point(open, PointChange::State(PointState::Done))
        .unwrap();
    app.note(id, Step::ReplySent).unwrap();
    app.note(id, asked(None)).unwrap();
    app.note(id, Step::RevisionSent).unwrap();
    app.note(id, asked(Some("2027-06-01 12:00"))).unwrap();
    app.delete_step(line(&app, id, "ReplySent")).unwrap();
    assert!(tasks_left(&app)[0].contains(" done"));
}

#[test]
fn a_coauthor_a_letter_and_a_rest_are_taken_back() {
    let (mut app, id) = with_tasks();
    app.note(id, Step::Coauthor { has_it: true }).unwrap();
    assert_eq!(tasks_left(&app)[0], "Reply to reviews, AAMAS 2027");
    app.delete_step(line(&app, id, "Coauthor")).unwrap();
    assert!(app.get(id).is_my_turn);
    assert_eq!(
        tasks_left(&app)[0],
        "Reply to reviews, AAMAS 2027 2027-01-05"
    );

    app.note(id, Step::ReplySent).unwrap();
    let look = app.get(id).look_on;
    app.note(id, Step::WroteToEditor).unwrap();
    app.delete_step(line(&app, id, "WroteToEditor")).unwrap();
    assert_eq!(
        (app.get(id).wrote_editor_on, app.get(id).look_on),
        (None, look)
    );

    app.note(id, rejected()).unwrap();
    app.note(id, Step::LetRest).unwrap();
    app.delete_step(line(&app, id, "LetRest")).unwrap();
    assert_eq!(app.get(id).needs, Some(Need::ChooseNext));
}

#[test]
fn only_what_is_due_again_is_reminded_of() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "AAMAS 2027", "2026-10-09");
    app.note(id, out(Some("2027-01-05 20:00"))).unwrap();
    app.now = ms("2027-01-04 10:00");
    app.note(id, Step::ReplySent).unwrap(); // after the 48 hours
    app.delete_step(line(&app, id, "ReplySent")).unwrap();
    let mut said = |time: &str| {
        app.now = ms(time);
        let said = take(&app.db, app.today(), app.now, "en").unwrap();
        said.map_or(String::new(), |r| r.title)
    };
    assert_eq!(said("2027-01-04 10:01"), "");
    assert_eq!(
        said("2027-01-05 08:00"),
        "AAMAS 2027: Rebuttal due Tue 20:00"
    );
}

// ---------------------------------------------------------------------------
// Older data

/// At 34, as the owner has it. The deadline of the first round was corrected
/// there without the step that asked for it; the last is right.
const AT_34: &str = "
    INSERT INTO submissions (id, title, venue, kind, submitted_on, stage, stage_since, round,
                             needs, due_at, noted_at, look_on, decision, created_at)
        VALUES (1, 'Small things', 'Journal of Things', 'Journal', '2026-01-09', 'Revision',
                '2026-12-20', 1, 'Revise', 1830000000000, 1798300000000, NULL, 'Minor revision', 'c'),
               (2, 'Others', 'AAMAS 2027', 'Conference', '2026-10-09', 'ReplySent',
                '2026-12-20', 0, NULL, NULL, 1798300000000, '2027-01-20', '', 'd');
    INSERT INTO submission_events (id, submission_id, date, what, detail, decision)
        VALUES (1, 1, '2026-01-09', 'Submitted', '', ''),
               (2, 1, '2026-06-01', 'InReview', '', ''),
               (3, 1, '2026-08-01', 'InReview', '', ''),
               (4, 1, '2026-09-01', 'RevisionAsked', '2026-10-03 23:59', 'Major revision'),
               (5, 1, '2026-09-05', 'DueAt', '2026-11-15 23:59', ''),
               (6, 1, '2026-09-06', 'DueAt', '2026-11-20 23:59', ''),
               (7, 1, '2026-11-10', 'RevisionSent', 'R1', ''),
               (8, 1, '2026-12-20', 'RevisionAsked', '2027-12-28 23:59', 'Minor revision'),
               (9, 2, '2026-10-09', 'Submitted', '', ''),
               (10, 2, '2026-12-01', 'ReviewsOut', '', ''),
               (11, 2, '2026-12-20', 'ReplySent', '', '');
    INSERT INTO submission_reviews (submission_id, key, round, reviewer, score, sort_order)
        VALUES (1, 'k1', 0, 'R', 4, 1790000000000), (1, 'k2', 1, 'R', 6, 1797500000000);";

#[test]
fn data_from_before_can_be_deleted_too() {
    let mut app = App {
        db: updated_from(34, AT_34),
        ..App::at("2026-12-28 10:00")
    };
    let detail = |app: &App, id: i64| -> (String, Option<i64>) {
        let sql = "SELECT detail, due_at FROM submission_events WHERE id = ?1";
        app.db
            .query_row(sql, [id], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
    };
    // The correction is taken over once.
    let corrected = ("2026-11-20 23:59".to_string(), Some(ms("2026-11-20 23:59")));
    assert_eq!(detail(&app, 4), corrected);
    let whole = app.everything();
    let s = app.get(1);
    assert_eq!((s.round, s.due_at), (1, Some(1_830_000_000_000)));

    app.delete_step(7).unwrap(); // the first revision was never sent
    let s = app.get(1);
    assert_eq!((s.round, s.needs), (0, Some(Need::Revise)));
    assert_eq!(
        app.reviews(1).reviews.iter().map(|r| r.round).max(),
        Some(0)
    );
    app.undo();
    assert_eq!(app.everything(), whole);

    app.delete_step(8).unwrap();
    let s = app.get(1);
    assert_eq!(
        (s.stage, s.stage_since.as_str()),
        (SubmissionStage::RevisionSent, "2026-11-10")
    );
    assert_eq!(
        (s.decision.as_str(), s.needs, s.due_at),
        ("Major revision", None, None)
    );
    app.delete_step(7).unwrap();
    assert_eq!(app.get(1).due_at, corrected.1);
    app.delete_step(6).unwrap();
    assert_eq!(app.get(1).due_at, Some(ms("2026-11-15 23:59")));
    app.delete_step(5).unwrap();
    assert_eq!(app.get(1).due_at, Some(ms("2026-10-03 23:59")));
    app.delete_step(4).unwrap();
    let s = app.get(1);
    assert_eq!(
        (s.stage, s.stage_since.as_str()),
        (SubmissionStage::InReview, "2026-06-01")
    );

    // A reply was sent, so one could be: without it, it is to be sent again.
    app.delete_step(11).unwrap();
    assert_eq!(app.get(2).needs, Some(Need::Reply));
}

#[test]
fn a_deleted_step_comes_back_in_its_place() {
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    app.note(id, Step::WithEditor).unwrap();
    app.delete_step(line(&app, id, "WithEditor")).unwrap();
    let deletion = app.undo.latest().unwrap();
    app.note(id, Step::InReview).unwrap();
    app.undo.undo_one(&mut app.db, deletion).unwrap();
    let what: Vec<String> = history(&app, id)
        .iter()
        .map(|e| e[11..].trim().into())
        .collect();
    assert_eq!(what, ["Submitted", "WithEditor", "InReview"]);
    assert_eq!(app.get(id).stage, SubmissionStage::InReview);
}

#[test]
fn a_date_knows_the_step_that_sent_it() {
    use SubmissionDateKind::{Reply, Revise};
    let mut app = App::at("2026-12-28 10:00");
    let id = app.add("Small things", "Journal of Things", "2026-01-09");
    let done = SubmissionDateInput {
        done_on: Some("2026-06-01".into()),
        ..typed(Revise, "2026-06-01")
    };
    app.date(id, done).unwrap();
    app.date(id, typed(Revise, "2027-01-19")).unwrap();
    app.note(id, Step::RevisionSent).unwrap();
    let sent = line(&app, id, "RevisionSent");
    let told = |app: &App| -> Vec<(Option<String>, Option<i64>)> {
        app.get(id)
            .dates
            .into_iter()
            .map(|d| (d.done_on, d.sent_by))
            .collect()
    };
    let by_hand = (Some("2026-06-01".to_string()), None);
    assert_eq!(
        told(&app),
        [by_hand.clone(), (Some("2026-12-28".into()), Some(sent))]
    );
    let before = app.everything();
    app.change_event(sent, "2026-12-20", "").unwrap(); // its day is the date's
    assert_eq!(told(&app)[1], (Some("2026-12-20".into()), Some(sent)));
    app.undo();
    assert_eq!(app.everything(), before);
    app.delete_step(sent).unwrap();
    assert_eq!(told(&app), [by_hand, (None, None)]);

    // An acceptance does not send it. In an earlier build it ended it.
    app.date(id, typed(Reply, "2026-12-29")).unwrap();
    app.now = ms("2027-01-05 10:00");
    app.note(id, accepted()).unwrap();
    let reply = |app: &App| {
        app.get(id)
            .dates
            .into_iter()
            .find(|d| d.kind == Reply)
            .unwrap()
    };
    assert_eq!((reply(&app).done_on, reply(&app).sent_by), (None, None));
    let decision = line(&app, id, "Accepted");
    let ended = "UPDATE submission_dates SET done_by = ?1, done_on = day WHERE kind = 'Reply'";
    app.db.execute(ended, [decision]).unwrap();
    assert_eq!(
        (reply(&app).done_on.as_deref(), reply(&app).sent_by),
        (Some("2026-12-29"), None)
    );
    app.now = ms("2026-12-29 10:00");
    app.delete_step(decision).unwrap();
    assert_eq!(reply(&app).done_on, None);
}

#[test]
fn dates_sent_in_an_earlier_build_find_their_step() {
    let conn = updated_from(
        35,
        "INSERT INTO submissions (id, title, venue, kind, submitted_on, stage_since, noted_at,
                                  created_at)
             VALUES (1, 'Small things', 'Journal', 'Journal', '2026-01-09', '2026-01-09', 1, 'c');
         INSERT INTO submission_events (id, submission_id, date, what)
             VALUES (1, 1, '2026-01-09', 'Submitted'), (2, 1, '2026-06-01', 'RevisionSent'),
                    (3, 1, '2026-09-01', 'ReplySent');
         INSERT INTO submission_dates (id, submission_id, kind, name, day, done_on)
             VALUES (1, 1, 'Revise', '', '2026-06-10', '2026-06-01'),
                    (2, 1, 'Revise', '', '2026-03-01', '2026-03-01'),
                    (3, 1, 'Reply', '', '2026-09-03', '2026-09-01'),
                    (4, 1, 'Other', 'Form', '2026-09-01', '2026-09-01'),
                    (5, 1, 'Revise', '', '2027-01-19', NULL);",
    );
    let mut dates = own_dates::list(&conn, Some(1)).unwrap();
    dates.sort_by_key(|d| d.id);
    let by: Vec<Option<i64>> = dates.iter().map(|d| d.sent_by).collect();
    assert_eq!(by, [Some(2), None, Some(3), None, None]);
}
