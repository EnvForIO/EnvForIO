//! Where a paper goes next: one change, and gone with its project.

use super::*;
use crate::db::updated_from;
use crate::domain::conference::{parse_all, tests::SAMPLE};
use crate::entity::conference::RoundRef;
use crate::service::projects::mutation as projects;
use crate::service::submissions::planning;
use crate::service::undo::UndoOutcome;
use crate::service::{conferences, ideas};

const NEEDS: Option<Need> = Some(Need::ChooseNext);

/// A new journal's project for the idea 1.
fn journal(name: &str, deadline: Option<&str>) -> NextVenue {
    NextVenue {
        idea_id: 1,
        project_id: None,
        input: projects::ProjectInput {
            name: name.into(),
            color: "#3b82f6".into(),
            start_date: None,
            deadline: deadline.map(String::from),
            buffer_days: 0,
            is_archived: false,
        },
        template: "journal".into(),
        phases: vec![projects::PhaseInput {
            name: "Writing".into(),
            end_date: None,
            budget: None,
        }],
        round: None,
    }
}

impl App {
    fn plan(&mut self, id: i64, next: &NextVenue) -> AppResult<i64> {
        let (today, now) = (self.today(), self.now);
        let touched = planning::touched(&self.db, id, next.idea_id)?;
        self.undo
            .change_rows(&mut self.db, "Plan", &touched.tasks, &touched.rows, |db| {
                planning::plan(db, id, next, today, now)
            })
    }

    /// As the command does it.
    fn delete_project(&mut self, id: i64) -> i64 {
        let tasks = projects::tasks_to_delete(&self.db, id).unwrap();
        let parts: [(&str, &[i64]); 2] = [("projects", &[id]), ("tasks", &tasks)];
        self.undo
            .remove_parts(&mut self.db, "Delete project", &parts, |db| {
                projects::delete(db, id)
            })
            .unwrap()
    }

    /// Also the projects and ideas.
    fn whole(&self) -> String {
        let sql = "SELECT group_concat(line, '; ') FROM (
            SELECT 'p' || id || name || coalesce(deadline, '') AS line FROM projects
            UNION ALL SELECT 'm' || id || name || project_id FROM modules
            UNION ALL SELECT 'c' || edition_id || project_id FROM conference_projects
            UNION ALL SELECT 'i' || id || coalesce(project_id, 0) FROM ideas)";
        let more: Option<String> = self.db.query_row(sql, [], |r| r.get(0)).unwrap();
        self.everything() + &more.unwrap_or_default()
    }

    fn stands(&self, id: i64) -> (Option<String>, Option<Need>) {
        let s = self.get(id);
        assert_eq!(s.is_my_turn, s.needs.is_some());
        (s.planned_for, s.needs)
    }
}

/// A paper that was turned down, of no idea; the idea 1 has a to-do with a step.
fn rejected() -> (App, i64) {
    let mut app = App::at("2026-12-28 10:00");
    app.db
        .execute_batch(
            "INSERT INTO ideas (id, title, sort_order, created_at, updated_at)
                 VALUES (1, 'The idea', 0, 'i', '');
             INSERT INTO tasks (id, title, idea_id, parent_id, created_at, updated_at)
                 VALUES (90, 'to-do', 1, NULL, 'a', ''), (91, 'its step', NULL, 90, 'b', '');",
        )
        .unwrap();
    let id = app.add("Small things", "MICCAI 2026", "2026-09-01");
    let decision = String::new();
    app.note(id, Step::Rejected { decision }).unwrap();
    (app, id)
}

fn plan_for(name: &str) -> (Option<String>, Option<Need>) {
    (Some(name.into()), None)
}

fn lines(app: &App, id: i64) -> Vec<String> {
    let all = query::events(&app.db, id).unwrap().into_iter();
    let plans = all.filter(|e| e.what == "Planned");
    plans.map(|e| e.detail).collect()
}

#[test]
fn one_undo_takes_back_project_link_and_history() {
    for deadline in [None, Some("2027-03-01")] {
        let (mut app, id) = rejected();
        let before = app.whole();
        let project = app.plan(id, &journal("Neuro Letters", deadline)).unwrap();
        assert_eq!(app.stands(id), plan_for("Neuro Letters"));
        assert_eq!(app.get(id).idea.unwrap().id, 1);
        let after = app.whole();
        assert!(after.contains(&format!("i1{project}")));
        let undone = app.undo();
        assert_eq!(app.whole(), before);
        assert_eq!(
            (undone.outcome, &undone.titles[..]),
            (UndoOutcome::Changed, &["Small things".to_string()][..])
        );
        let again = app.redo(&undone);
        assert_eq!(app.whole(), after);
        assert_eq!(again.outcome, UndoOutcome::Changed);
        app.redo(&again);
        assert_eq!(app.whole(), before);
    }
}

#[test]
fn a_plan_that_was_worked_on_is_not_undone() {
    let (mut app, id) = rejected();
    let project = app.plan(id, &journal("Neuro Letters", None)).unwrap();
    projects::add_task(&app.db, project, None, "figures", &None).unwrap();
    let whole = app.whole();
    assert!(app.undo.undo(&mut app.db).is_err());
    assert_eq!(app.whole(), whole);
}

#[test]
fn a_conference_too_with_its_abstract_and_twice_it_joins() {
    let (mut app, id) = rejected();
    let list = parse_all(SAMPLE).unwrap();
    conferences::replace_all(&mut app.db, &list, "2026-11-20T00:00:00Z").unwrap();
    let open = conferences::list(&app.db, 2026).unwrap().conferences;
    let day = |at: i64| super::super::local(at).unwrap().date();
    let found = open.iter().find_map(|c| {
        let mut editions = c.editions.iter();
        editions.find_map(|e| {
            let stage = e.stages.first()?;
            (day(stage.deadline_at?) > app.today()).then_some((c, e))
        })
    });
    let (conference, edition) = found.expect("an open round");
    let next = NextVenue {
        round: Some(RoundRef {
            key: conference.key.clone(),
            edition_id: edition.id.clone(),
            stage: 0,
        }),
        template: "conference".into(),
        ..journal("As typed", None)
    };
    let venue = format!("{} {}", conference.title, edition.year);
    let before = app.whole();
    let project = app.plan(id, &next).unwrap();
    assert_eq!(app.stands(id), plan_for(&venue));
    let after = app.whole();
    let undone = app.undo();
    assert_eq!(app.whole(), before);
    app.redo(&undone);
    assert_eq!(app.whole(), after);

    assert!(app.plan(id, &next).is_err()); // it is planned there
    assert_eq!(app.whole(), after);
    let other = app.add("Other things", "MICCAI 2026", "2026-09-02");
    let decision = String::new();
    app.note(other, Step::Rejected { decision }).unwrap();
    assert_eq!(app.plan(other, &next).unwrap(), project);
    assert_eq!(app.stands(other), plan_for(&venue));
    app.undo();
    assert_eq!(app.stands(other), (None, NEEDS));
    assert_eq!(app.stands(id), plan_for(&venue)); // whose project it is
}

#[test]
fn refused_it_leaves_nothing() {
    let (mut app, id) = rejected();
    let sent = app.add("In review", "ICRA 2027", "2026-09-01");
    let there = app.plan(id, &journal("Neuro Letters", None)).unwrap();
    let before = app.whole();
    let nobody = NextVenue {
        idea_id: 77,
        ..journal("Elsewhere", None)
    };
    let of_nothing = NextVenue {
        project_id: Some(77),
        ..journal("Elsewhere", None)
    };
    let itself = NextVenue {
        project_id: Some(there),
        ..journal("", None)
    };
    for (paper, next) in [
        (sent, &journal("Elsewhere", None)),
        (id, &journal(" ", None)),
        (id, &journal("neuro letters", None)), // a second one of the name
        (id, &nobody),
        (id, &of_nothing),
        (id, &itself),
    ] {
        assert!(app.plan(paper, next).is_err(), "{next:?}");
        assert_eq!(app.whole(), before);
    }
}

#[test]
fn a_journals_project_takes_another_paper_whatever_its_age() {
    let (mut app, id) = rejected();
    let first = journal("Neuro Letters", None);
    let project = projects::create(&app.db, &first.input, "journal", None).unwrap();
    app.db
        .execute("UPDATE projects SET created_at = '2020-01-01'", [])
        .unwrap();
    let join = NextVenue {
        project_id: Some(project.id),
        ..first
    };
    assert_eq!(app.plan(id, &join).unwrap(), project.id);
    assert_eq!(app.stands(id), plan_for("Neuro Letters"));
}

#[test]
fn without_its_project_the_paper_needs_the_user_again() {
    let (mut app, id) = rejected();
    let project = app
        .plan(id, &journal("Neuro Letters", Some("2027-03-01")))
        .unwrap();
    projects::add_task(&app.db, project, None, "figures", &None).unwrap();
    let whole = app.whole();
    let deletion = app.delete_project(project);
    assert_eq!(app.stands(id), (None, NEEDS));
    let left: i64 = app
        .db
        .query_row("SELECT count(*) FROM tasks", [], |r| r.get(0))
        .unwrap();
    assert_eq!(left, 2); // the idea's to-do and its step
    let undone = app.undo.undo_one(&mut app.db, deletion).unwrap();
    assert_eq!(
        (undone.outcome, undone.undid),
        (UndoOutcome::Back, deletion)
    );
    assert_eq!(app.whole(), whole);
    assert_eq!(app.stands(id), plan_for("Neuro Letters"));

    let archive = |app: &App, to: i64| {
        let sql = "UPDATE projects SET is_archived = ?1";
        app.db.execute(sql, [to]).unwrap();
    };
    archive(&app, 1);
    assert_eq!(app.stands(id), (None, NEEDS));
    archive(&app, 0);
    assert_eq!(app.stands(id), plan_for("Neuro Letters"));
    ideas::mutation::set_project(&app.db, 1, None).unwrap();
    assert_eq!(app.stands(id), (None, NEEDS));
    // Now the user lets it rest: no plan is missed any more.
    app.note(id, Step::LetRest).unwrap();
    assert_eq!(app.stands(id), (None, None));
}

#[test]
fn deleting_a_project_again_does_all_that_deleting_it_did() {
    let (mut app, id) = rejected();
    let project = app.plan(id, &journal("Neuro Letters", None)).unwrap();
    app.db
        .execute_batch(&format!(
            "UPDATE tasks SET project_id = {project}, module_id = (SELECT max(id) FROM modules);
             INSERT INTO tasks (id, title, project_id, created_at, updated_at)
                 VALUES (95, 'a point', {project}, 'c', '');
             INSERT INTO review_points (id, submission_id, key, title, task_id)
                 VALUES (8, {id}, 'k', 'a point', 95);"
        ))
        .unwrap();
    let deletion = app.delete_project(project);
    let deleted = app.whole();
    let undone = app.undo.undo_one(&mut app.db, deletion).unwrap();
    // The point is answered while the project is back.
    let done = "UPDATE tasks SET done_at = 'd' WHERE id = 95";
    app.db.execute(done, []).unwrap();
    let again = app.redo(&undone);
    assert_eq!(app.whole(), deleted.replace("\"ToDo\"", "\"Done\""));
    app.redo(&again);
    assert_eq!(app.stands(id), plan_for("Neuro Letters"));
}

#[test]
fn a_plan_follows_its_project() {
    let (mut app, id) = rejected();
    let mut next = journal("Neuro Letters", Some("2027-03-01"));
    let project = app.plan(id, &next).unwrap();
    // Another name, and no date, or one before the paper was turned down.
    next.input.name = "NeuroImage".into();
    for deadline in [None, Some("2026-01-01")] {
        next.input.deadline = deadline.map(String::from);
        projects::update(&mut app.db, project, &next.input, &[]).unwrap();
        assert_eq!(app.stands(id), plan_for("NeuroImage"));
    }
    let new = NewSubmission {
        previous_id: Some(id),
        ..sent("Small things", "neuroimage", "2026-12-28")
    };
    let there = app.send(&new).unwrap();
    assert_eq!(there.project_id, Some(project)); // the project says so
    assert_eq!(app.stands(id), (None, None));
    app.undo();
    let elsewhere = NewSubmission {
        venue: "Brain".into(),
        ..new
    };
    assert_eq!(app.send(&elsewhere).unwrap().project_id, None);
}

#[test]
fn each_plan_has_its_line() {
    let (mut app, id) = rejected();
    app.plan(id, &journal("Neuro Letters", None)).unwrap();
    app.plan(id, &journal("Second Journal", None)).unwrap();
    assert_eq!(app.stands(id), plan_for("Second Journal"));
    assert_eq!(lines(&app, id), ["Second Journal", "Neuro Letters"]);
    app.undo();
    assert_eq!(app.stands(id), plan_for("Neuro Letters"));
    assert_eq!(lines(&app, id), ["Neuro Letters"]);
}

#[test]
fn a_step_deleted_again_is_a_change_of_the_paper() {
    let (mut app, id) = rejected();
    let all = query::events(&app.db, id).unwrap();
    let step = all.iter().find(|e| e.what == "Rejected").unwrap().id;
    app.delete_step(step).unwrap();
    let undone = app.undo();
    let again = app.redo(&undone);
    assert_eq!(again.outcome, UndoOutcome::Changed);
    assert_eq!(again.titles, ["Small things"]);
}

#[test]
fn plans_from_before_are_told_from_a_rest() {
    let rejected = |id: i64, idea: &str| {
        format!(
            "INSERT INTO submissions (id, title, venue, kind, idea_id, submitted_on, stage,
                                      stage_since, outcome, noted_at, created_at)
                 VALUES ({id}, 'Paper {id}', 'MICCAI 2026', 'Conference', {idea}, '2026-01-09',
                         'Decided', '2026-06-01', 'Rejected', 1, 'c{id}');
             INSERT INTO submission_events (submission_id, date, what)
                 VALUES ({id}, '2026-01-09', 'Submitted'), ({id}, '2026-06-01', 'Rejected');"
        )
    };
    let rested = |id: i64, detail: &str| {
        format!(
            "INSERT INTO submission_events (submission_id, date, what, detail)
                 VALUES ({id}, '2026-06-02', 'LetRest', '{detail}');"
        )
    };
    let sql = [
        "INSERT INTO projects (id, name, template, deadline, created_at, updated_at)
             VALUES (1, 'ICRA 2027', 'conference', '2027-03-01', 'c', '');
         INSERT INTO ideas (id, title, project_id, sort_order, created_at, updated_at)
             VALUES (1, 'The idea', 1, 0, '', '');"
            .to_string(),
        rejected(1, "1"),
        rested(1, "ICRA 2027"),
        rejected(2, "NULL"), // its project was deleted
        rested(2, "Gone 2027"),
        rejected(3, "NULL"),
        rested(3, ""),
    ];
    let app = App {
        db: updated_from(37, &sql.concat()),
        ..App::at("2026-12-28 10:00")
    };
    assert_eq!(app.stands(1), plan_for("ICRA 2027"));
    assert_eq!(app.stands(2), (None, NEEDS));
    assert_eq!(app.stands(3), (None, None));
}
