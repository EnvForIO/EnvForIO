//! Where a paper goes next: one change, and gone with its project.

use super::*;
use crate::db::updated_from;
use crate::domain::conference::{parse_all, tests::SAMPLE};
use crate::entity::conference::RoundRef;
use crate::service::projects::mutation as projects;
use crate::service::submissions::planning;
use crate::service::undo::UndoOutcome;
use crate::service::{conferences, ideas};

pub(super) const NEEDS: Option<Need> = Some(Need::ChooseNext);

/// The number of the paper's last plan in its history.
fn planned_step(app: &App, id: i64) -> i64 {
    let all = query::events(&app.db, id).unwrap().into_iter();
    let plans = all.filter(|e| e.what == "Planned").map(|e| e.id);
    plans.max().unwrap()
}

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
        let touched = planning::touched_by_plan(&self.db, id, next)?;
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

/// Plans a paper as one of `idea`, for a project that is there or a new one.
pub(super) fn plan_for_idea(
    app: &mut App,
    paper: i64,
    idea: i64,
    project: Option<i64>,
) -> AppResult<i64> {
    let next = NextVenue {
        idea_id: idea,
        project_id: project,
        ..journal(&format!("New {}", app.now), None)
    };
    app.plan(paper, &next)
}

pub(super) fn delete_project(app: &mut App, id: i64) -> i64 {
    app.delete_project(id)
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

/// A round of a conference that is still open, and what it is called.
fn open_round(app: &mut App) -> (NextVenue, String) {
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
    (next, format!("{} {}", conference.title, edition.year))
}

#[test]
fn a_conference_too_with_its_abstract_and_twice_it_joins() {
    let (mut app, id) = rejected();
    let (next, venue) = open_round(&mut app);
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

// ---------------------------------------------------------------------------
// The step is deleted

#[test]
fn a_deleted_plan_is_no_plan_and_leaves_the_project() {
    for deadline in [None, Some("2027-03-01")] {
        let (mut app, id) = rejected();
        let project = app.plan(id, &journal("Neuro Letters", deadline)).unwrap();
        projects::add_task(&app.db, project, None, "figures", &None).unwrap();
        let planned = app.whole();
        app.delete_step(planned_step(&app, id)).unwrap();
        assert_eq!(app.stands(id), (None, NEEDS), "{deadline:?}");
        assert!(lines(&app, id).is_empty());
        // The project stays with its own task; the idea and its to-dos left it.
        let sql = "SELECT group_concat(title) FROM tasks WHERE project_id = ?1";
        let left: String = app.db.query_row(sql, [project], |r| r.get(0)).unwrap();
        assert_eq!(left, "figures");
        assert!(app.whole().contains("i10"));
        let deleted = app.whole();
        let undone = app.undo();
        assert_eq!(app.whole(), planned);
        assert_eq!(app.stands(id), plan_for("Neuro Letters"));
        assert_eq!(undone.titles, ["Small things"]); // the paper, not its idea
        let again = app.redo(&undone);
        assert_eq!(again.titles, ["Small things"]);
        assert_eq!(app.whole(), deleted);
        app.redo(&again);
        assert_eq!(app.whole(), planned);
    }
}

const DATE: Option<&str> = Some("2027-03-01");

/// The project that the idea 1 is in.
fn idea_in(app: &App) -> Option<i64> {
    let sql = "SELECT project_id FROM ideas WHERE id = 1";
    app.db.query_row(sql, [], |r| r.get(0)).unwrap()
}

/// The idea's to-do and its step are where the idea is.
fn agree(app: &App) -> bool {
    let sql = "SELECT count(*) = 0 FROM tasks t JOIN ideas i ON i.id = 1
                WHERE (t.idea_id = 1 OR t.parent_id IN (SELECT id FROM tasks WHERE idea_id = 1))
                  AND t.project_id IS NOT i.project_id";
    app.db.query_row(sql, [], |r| r.get(0)).unwrap()
}

/// Another rejected paper of the idea 1.
fn second_paper(app: &mut App) -> i64 {
    let new = NewSubmission {
        idea_id: Some(1),
        ..sent("Other things", "MICCAI 2026", "2026-09-02")
    };
    let id = app.send(&new).unwrap().id;
    let decision = String::new();
    app.note(id, Step::Rejected { decision }).unwrap();
    id
}

fn join(project: i64) -> NextVenue {
    NextVenue {
        project_id: Some(project),
        ..journal("", None)
    }
}

#[test]
fn a_deleted_plan_leaves_the_plan_of_another_paper_of_the_idea() {
    for is_older in [true, false] {
        let (mut app, one) = rejected();
        let project = app.plan(one, &journal("Neuro Letters", DATE)).unwrap();
        let two = second_paper(&mut app);
        app.note(
            two,
            Step::Planned {
                project_id: project,
            },
        )
        .unwrap();
        let both = app.whole();
        let (gone, stays) = if is_older { (one, two) } else { (two, one) };
        app.delete_step(planned_step(&app, gone)).unwrap();
        assert_eq!(app.stands(gone), (None, NEEDS), "{is_older}");
        assert_eq!(app.stands(stays), plan_for("Neuro Letters"));
        assert_eq!(idea_in(&app), Some(project));
        app.undo();
        assert_eq!(app.whole(), both);
        // Without the other one too, the idea is where it was at first.
        app.delete_step(planned_step(&app, gone)).unwrap();
        app.delete_step(planned_step(&app, stays)).unwrap();
        assert_eq!(app.stands(stays), (None, NEEDS));
        assert_eq!((idea_in(&app), agree(&app)), (None, true));
        app.undo();
        app.undo();
        assert_eq!(app.whole(), both);
    }
}

#[test]
fn an_idea_goes_back_to_where_it_was_before_the_plan() {
    let thesis = journal("Thesis", None).input;
    let (mut app, id) = rejected();
    let home = projects::create(&app.db, &thesis, "blank", None)
        .unwrap()
        .id;
    ideas::mutation::set_project(&app.db, 1, Some(home)).unwrap();
    app.plan(id, &journal("Neuro Letters", DATE)).unwrap();
    let first = planned_step(&app, id);
    app.plan(id, &journal("Second Journal", DATE)).unwrap();
    let both = app.whole();
    // The older step first: there is no plan to go back to then.
    app.delete_step(first).unwrap();
    app.delete_step(planned_step(&app, id)).unwrap();
    assert_eq!((idea_in(&app), agree(&app)), (Some(home), true));
    assert_eq!(app.stands(id), (None, NEEDS));
    app.undo();
    app.undo();
    assert_eq!(app.whole(), both);
    // That project is gone too: then it is in none.
    app.delete_step(first).unwrap();
    app.delete_project(home);
    app.delete_step(planned_step(&app, id)).unwrap();
    assert_eq!((idea_in(&app), agree(&app)), (None, true));
}

#[test]
fn an_idea_that_was_there_before_the_plan_stays() {
    let (mut app, id) = rejected();
    let there = journal("Neuro Letters", None).input;
    let project = projects::create(&app.db, &there, "journal", None)
        .unwrap()
        .id;
    ideas::mutation::set_project(&app.db, 1, Some(project)).unwrap();
    app.plan(id, &join(project)).unwrap();
    let sql = "UPDATE projects SET deadline = '2027-03-01'";
    app.db.execute(sql, []).unwrap();
    app.delete_step(planned_step(&app, id)).unwrap();
    assert_eq!(app.stands(id), (None, NEEDS));
    assert_eq!(idea_in(&app), Some(project));
    // Put there again by hand, on the idea's page, it is a plan.
    ideas::mutation::set_project(&app.db, 1, None).unwrap();
    ideas::mutation::set_project(&app.db, 1, Some(project)).unwrap();
    assert_eq!(app.stands(id), plan_for("Neuro Letters"));
}

#[test]
fn a_paper_planned_again_for_the_project_it_was_sent_from() {
    let (mut app, _) = rejected();
    let there = journal("Neuro Letters", DATE).input;
    let project = projects::create(&app.db, &there, "journal", None)
        .unwrap()
        .id;
    ideas::mutation::set_project(&app.db, 1, Some(project)).unwrap();
    let new = NewSubmission {
        idea_id: Some(1),
        project_id: Some(project),
        ..sent("Small things", "Neuro Letters", "2026-09-01")
    };
    let id = app.send(&new).unwrap().id;
    let decision = String::new();
    app.note(id, Step::Rejected { decision }).unwrap();
    assert_eq!(app.stands(id), (None, NEEDS));
    for _ in 0..2 {
        app.plan(id, &join(project)).unwrap();
        assert_eq!(app.stands(id), plan_for("Neuro Letters"));
        app.delete_step(planned_step(&app, id)).unwrap();
        assert_eq!(app.stands(id), (None, NEEDS));
        assert_eq!(idea_in(&app), Some(project));
    }
}

#[test]
fn a_plan_from_an_earlier_version_leaves_the_idea_when_deleted() {
    let old = "
        INSERT INTO projects (id, name, template, deadline, created_at, updated_at)
            VALUES (1, 'Neuro Letters', 'journal', '2027-03-01', 'c', '');
        INSERT INTO ideas (id, title, project_id, sort_order, created_at, updated_at)
            VALUES (1, 'The idea', 1, 0, 'i', '');
        INSERT INTO submissions (id, title, venue, kind, idea_id, submitted_on, stage, stage_since,
                                 outcome, needs, noted_at, created_at)
            VALUES (1, 'Small things', 'MICCAI 2026', 'Conference', 1, '2026-01-09', 'Decided',
                    '2026-06-01', 'Rejected', 'ChooseNext', 1, 'c');
        INSERT INTO submission_events (id, submission_id, date, what, project_id)
            VALUES (1, 1, '2026-01-09', 'Submitted', NULL), (2, 1, '2026-06-01', 'Rejected', NULL),
                   (3, 1, '2026-06-02', 'Planned', 1);";
    let mut app = App {
        db: updated_from(38, old),
        ..App::at("2026-12-28 10:00")
    };
    assert_eq!(app.stands(1), plan_for("Neuro Letters"));
    let before = app.whole();
    app.delete_step(3).unwrap();
    assert_eq!((app.stands(1), idea_in(&app)), ((None, NEEDS), Some(1)));
    let undone = app.undo();
    assert_eq!(app.whole(), before);
    app.redo(&undone);
    assert_eq!(app.stands(1), (None, NEEDS));
    // And it can be planned there again.
    app.plan(1, &join(1)).unwrap();
    assert_eq!(app.stands(1), plan_for("Neuro Letters"));
}

/// Every session of the timer, whosever it is.
fn worked(app: &App) -> String {
    let sql = "SELECT group_concat(t.title || e.started_at || coalesce(e.ended_at, ''), '; ')
                 FROM time_entries e JOIN tasks t ON t.id = e.task_id";
    let all: Option<String> = app.db.query_row(sql, [], |r| r.get(0)).unwrap();
    all.unwrap_or_default()
}

#[test]
fn a_to_do_added_since_and_recorded_time_follow_the_idea() {
    let (mut app, id) = rejected();
    let project = app.plan(id, &journal("Neuro Letters", DATE)).unwrap();
    let own = projects::add_task(&app.db, project, None, "figures", &None).unwrap();
    let time = "INSERT INTO time_entries (task_id, started_at, ended_at) VALUES (?1, ?2, 'end')";
    for (task, start) in [(90, "a"), (91, "b"), (own.id, "c")] {
        app.db
            .execute(time, rusqlite::params![task, start])
            .unwrap();
    }
    app.delete_step(planned_step(&app, id)).unwrap();
    app.db
        .execute_batch(
            "INSERT INTO tasks (id, title, idea_id, created_at, updated_at)
                 VALUES (96, 'later', 1, 'l', '');
             INSERT INTO time_entries (task_id, started_at, ended_at) VALUES (96, 'd', 'end');",
        )
        .unwrap();
    let time = worked(&app);
    let mut undone = app.undo();
    for _ in 0..3 {
        assert!(agree(&app));
        assert_eq!(worked(&app), time);
        undone = app.redo(&undone);
    }
    // The project with its tasks, deleted and brought back.
    if idea_in(&app).is_none() {
        app.redo(&undone);
    }
    app.delete_project(project);
    assert!(agree(&app));
    app.undo();
    let mut all: Vec<String> = worked(&app).split("; ").map(String::from).collect();
    all.sort();
    let mut before: Vec<String> = time.split("; ").map(String::from).collect();
    before.sort();
    assert_eq!(all, before);
}

#[test]
fn a_plan_whose_idea_was_moved_away_does_not_come_back_without_a_word() {
    let (mut app, id) = rejected();
    app.plan(id, &journal("Neuro Letters", DATE)).unwrap();
    app.delete_step(planned_step(&app, id)).unwrap();
    let thesis = journal("Thesis", None).input;
    let home = projects::create(&app.db, &thesis, "blank", None)
        .unwrap()
        .id;
    ideas::mutation::set_project(&app.db, 1, Some(home)).unwrap();
    let whole = app.whole();
    let refused = app.undo.undo(&mut app.db).unwrap_err().message();
    assert_eq!(
        refused,
        "Step (\"The idea\" is in \"Thesis\" now, so the paper would not be planned for \
         \"Neuro Letters\". Plan it there again instead)"
    );
    assert_eq!(app.whole(), whole);
}

#[test]
fn a_new_target_date_for_a_journal_that_has_a_project() {
    let (mut app, id) = rejected();
    let there = journal("Neuro Letters", Some("2026-12-01")).input;
    let project = projects::create(&app.db, &there, "journal", None)
        .unwrap()
        .id;
    let before = app.whole();
    let next = NextVenue {
        project_id: Some(project),
        ..journal("Neuro Letters", DATE)
    };
    app.plan(id, &next).unwrap();
    assert!(app.whole().contains("Neuro Letters2027-03-01"));
    app.undo();
    assert_eq!(app.whole(), before);
    app.plan(id, &join(project)).unwrap(); // none given: it stays
    assert!(app.whole().contains("Neuro Letters2026-12-01"));
}

#[test]
fn a_deleted_plan_for_a_conference_can_be_made_again() {
    let (mut app, id) = rejected();
    let (next, venue) = open_round(&mut app);
    let project = app.plan(id, &next).unwrap();
    app.delete_step(planned_step(&app, id)).unwrap();
    assert_eq!(app.stands(id), (None, NEEDS));
    assert_eq!(app.plan(id, &next).unwrap(), project);
    assert_eq!(app.stands(id), plan_for(&venue));
}

#[test]
fn without_the_last_plan_the_one_before_it_holds() {
    let date = Some("2027-03-01");
    let (mut app, id) = rejected();
    app.plan(id, &journal("Neuro Letters", date)).unwrap();
    let first = planned_step(&app, id);
    app.plan(id, &journal("Second Journal", date)).unwrap();
    let both = app.whole();
    app.delete_step(first).unwrap(); // that one was over
    assert_eq!(app.stands(id), plan_for("Second Journal"));
    app.undo();
    app.delete_step(planned_step(&app, id)).unwrap();
    assert_eq!(app.stands(id), plan_for("Neuro Letters"));
    app.undo();
    assert_eq!(app.whole(), both);
}

#[test]
fn a_deleted_plan_leaves_a_paper_that_was_sent_there() {
    let (mut app, id) = rejected();
    let date = Some("2027-03-01");
    let project = app.plan(id, &journal("Neuro Letters", date)).unwrap();
    let new = NewSubmission {
        previous_id: Some(id),
        idea_id: Some(1),
        ..sent("Small things", "Neuro Letters", "2026-12-28")
    };
    app.send(&new).unwrap();
    app.delete_step(planned_step(&app, id)).unwrap();
    assert!(app.whole().contains(&format!("i1{project}")));
}

// ---------------------------------------------------------------------------
// Undo that cannot be

#[test]
fn a_conference_planned_again_says_why_the_first_project_stays_away() {
    let (mut app, id) = rejected();
    let (next, venue) = open_round(&mut app);
    let project = app.plan(id, &next).unwrap();
    let deletion = app.delete_project(project);
    app.plan(id, &next).unwrap();
    let whole = app.whole();
    let why = |app: &mut App| {
        let refused = app.undo.undo_one(&mut app.db, deletion);
        refused.unwrap_err().message()
    };
    assert_eq!(
        why(&mut app),
        format!("Delete project ({venue} was planned again since. Undo \"Plan\" first)")
    );
    assert_eq!(app.whole(), whole);
    app.undo(); // as it says
    app.undo.undo_one(&mut app.db, deletion).unwrap();
    assert_eq!(app.stands(id), plan_for(&venue));

    // Made in the conference's dialog, which Undo does not know.
    let deletion = app.delete_project(project);
    let today = app.today().to_string();
    let round = next.round.as_ref().unwrap();
    let input = projects::ProjectInput {
        name: "Our second try".into(),
        ..next.input.clone()
    };
    conferences::create_project(&app.db, &input, &[], round, &today, None).unwrap();
    let refused = app.undo.undo_one(&mut app.db, deletion);
    assert_eq!(
        refused.unwrap_err().message(),
        format!(
            "Delete project ({venue} has another project now, \"Our second try\". \
             A conference can have only one, so go on in that one)"
        )
    );
}

#[test]
fn a_plan_is_not_put_back_into_a_project_that_is_gone() {
    let (mut app, id) = rejected();
    let first = app.plan(id, &journal("Neuro Letters", None)).unwrap();
    app.plan(id, &journal("Second Journal", None)).unwrap();
    let plan = app.undo.latest().unwrap();
    app.delete_project(first);
    let whole = app.whole();
    let refused = app.undo.undo_one(&mut app.db, plan);
    assert_eq!(
        refused.unwrap_err().message(),
        "Plan (undo \"Delete project\" first, they belong together)"
    );
    assert_eq!(app.whole(), whole);
    app.undo();
    app.undo.undo_one(&mut app.db, plan).unwrap();
    assert_eq!(app.stands(id), plan_for("Neuro Letters"));
}

#[test]
fn a_later_round_gives_the_project_of_the_one_before_its_deadline() {
    let yaml = "
- title: ICML
  description: A conference
  sub: AI
  rank: { ccf: A }
  dblp: icml
  confs:
  - year: 2027
    id: icml27
    link: https://example.org
    timeline:
    - abstract_deadline: '2026-11-25 12:00:00'
      deadline: '2026-12-01 12:00:00'
    - abstract_deadline: '2027-01-25 12:00:00'
      deadline: '2027-02-01 12:00:00'
    - deadline: '2027-04-01 12:00:00'
    timezone: UTC
    date: July 2027
    place: Here
";
    let (mut app, id) = rejected();
    let list = parse_all(yaml).unwrap();
    conferences::replace_all(&mut app.db, &list, "2026-11-20T00:00:00Z").unwrap();
    let round = |stage| NextVenue {
        round: Some(RoundRef {
            key: list[0].key.clone(),
            edition_id: list[0].editions[0].id.clone(),
            stage,
        }),
        template: "conference".into(),
        ..journal("ICML 2027", None)
    };
    app.now = ms("2026-11-20 10:00");
    let other = second_paper(&mut app);
    let project = app.plan(other, &round(0)).unwrap();
    // While the first round is open, the project keeps it.
    app.plan(id, &round(1)).unwrap();
    assert!(app.whole().contains("ICML 20272026-12-01"));
    app.undo();
    app.now = ms("2026-12-28 10:00");
    let before = app.whole();
    assert_eq!(app.plan(id, &round(1)).unwrap(), project);
    assert!(app.whole().contains("ICML 20272027-02-01"));
    let asked = |app: &App| {
        crate::service::submissions::news::news(&app.db, app.today(), app.now)
            .unwrap()
            .to_ask
            .into_iter()
            .map(|ask| ask.deadline)
            .collect::<Vec<_>>()
    };
    assert!(asked(&app).is_empty());
    let undone = app.undo();
    assert_eq!(app.whole(), before);
    app.redo(&undone);
    let abstracts = |app: &App| -> String {
        let sql = "SELECT group_concat(due_date || note || (done_at IS NOT NULL), ' ')
                     FROM (SELECT * FROM tasks WHERE title = 'ICML abstract' ORDER BY id)";
        app.db.query_row(sql, [], |r| r.get(0)).unwrap()
    };
    assert_eq!(abstracts(&app), "2027-01-250"); // the same task
    app.now = ms("2027-02-03 10:00");
    assert_eq!(asked(&app), ["2027-02-01"]);
    // One that the user touched is left alone, beside a new one.
    app.now = ms("2026-12-28 10:00");
    app.undo();
    let sql = "INSERT INTO modules (project_id, name) VALUES (?1, 'Later')";
    app.db.execute(sql, [project]).unwrap();
    for (change, back) in [
        ("note = 'mine'", "note = ''"),
        ("done_at = 'd'", "done_at = NULL"),
        ("estimate_minutes = 60", "estimate_minutes = NULL"),
        ("is_important = 1", "is_important = 0"),
        ("is_pinned = 1", "is_pinned = 0"),
        ("my_day_date = '2026-11-20'", "my_day_date = NULL"),
        ("actual_minutes = 5", "actual_minutes = NULL"),
        (
            "module_id = (SELECT id FROM modules WHERE name = 'Later')",
            "module_id = NULL",
        ),
    ] {
        let set = |app: &App, to: &str| {
            let sql = format!("UPDATE tasks SET {to} WHERE title = 'ICML abstract'");
            app.db.execute(&sql, []).unwrap();
        };
        set(&app, change);
        let before = app.whole();
        app.plan(id, &round(1)).unwrap();
        let days = "SELECT group_concat(due_date, ' ') FROM
            (SELECT due_date FROM tasks WHERE title = 'ICML abstract' ORDER BY id)";
        let days: String = app.db.query_row(days, [], |r| r.get(0)).unwrap();
        assert_eq!(days, "2026-11-25 2027-01-25", "{change}");
        app.undo();
        assert_eq!(app.whole(), before);
        set(&app, back);
    }
    // A round without an abstract's date takes none away.
    let before = abstracts(&app);
    app.plan(id, &round(2)).unwrap();
    assert!(app.whole().contains("ICML 20272027-04-01"));
    assert_eq!(abstracts(&app), before);
}
