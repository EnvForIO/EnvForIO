//! Papers planned here and there, ideas moved by hand, projects deleted: random
//! steps, and what has to hold after each of them.
//!
//! - undo right after a change always works, and all is as before it; so does
//!   redo, and undo again
//! - an older change is undone, or refused and nothing is touched
//! - an idea is only where a hand or a step that is there has put it, and its
//!   to-dos are with it
//! - nothing points to a row that is gone, and no recorded time is lost

use std::collections::{BTreeMap, HashMap};

use super::planning::{delete_project, plan_for_idea, NEEDS};
use super::*;
use crate::service::ideas::mutation::{delete as delete_idea, set_project};
use crate::service::projects::mutation::add_task;
use crate::service::submissions::plan;
use crate::service::undo::UndoOutcome;

fn texts(app: &App, sql: &str) -> Vec<String> {
    let mut stmt = app
        .db
        .prepare(&format!(
            "SELECT CAST(x AS TEXT) FROM (WITH q (x) AS ({sql}) SELECT x FROM q)"
        ))
        .unwrap();
    let rows = stmt
        .query_map([], |r| r.get::<_, Option<String>>(0))
        .unwrap();
    rows.map(|row| row.unwrap().unwrap_or_default()).collect()
}

/// All that undo has to put back.
fn shot(app: &App) -> String {
    let more = [
        "SELECT id || name || coalesce(deadline, '') || is_archived FROM projects ORDER BY id",
        "SELECT id || name || project_id FROM modules ORDER BY id",
        "SELECT id || ' in ' || coalesce(project_id, 0) FROM ideas ORDER BY id",
        "SELECT id || ' of ' || task_id || started_at || ended_at FROM time_entries ORDER BY id",
    ];
    let more: Vec<String> = more.iter().map(|sql| texts(app, sql).join("; ")).collect();
    let plans: Vec<String> = query::list(&app.db)
        .unwrap()
        .iter()
        .map(|s| format!("{} {:?} {:?}", s.id, s.planned_for, s.needs))
        .collect();
    app.everything() + &more.join("\n") + &plans.join("\n")
}

/// What is wrong now. `hand`: the project a hand has put each idea in last.
fn wrong(app: &App, hand: &HashMap<i64, String>) -> Vec<String> {
    let mut wrong = texts(
        app,
        "SELECT \"table\" || rowid FROM pragma_foreign_key_check",
    );
    wrong.extend(texts(
        app,
        "SELECT 'task ' || id || ' in a deleted project ' || quote(project_id) || quote(module_id) FROM tasks
          WHERE (project_id IS NOT NULL AND project_id NOT IN (SELECT id FROM projects))
             OR (module_id IS NOT NULL AND module_id NOT IN (SELECT id FROM modules))",
    ));
    wrong.extend(texts(
        app,
        "SELECT 'to-do ' || t.id || ' is not with its idea'
           FROM tasks t LEFT JOIN tasks above ON above.id = t.parent_id
           JOIN ideas i ON i.id = coalesce(t.idea_id, above.idea_id)
          WHERE t.project_id IS NOT i.project_id",
    ));
    let put = "SELECT i.id || ':' || p.name FROM ideas i JOIN projects p ON p.id = i.project_id
        WHERE NOT EXISTS (SELECT 1 FROM submission_events e
                           WHERE e.idea_id = i.id AND e.project_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM submissions s
                           WHERE s.idea_id = i.id AND s.project_id = p.id)";
    for alone in texts(app, put) {
        let (idea, project) = alone.split_once(':').unwrap();
        if hand.get(&idea.parse().unwrap()).map(String::as_str) != Some(project) {
            wrong.push(format!(
                "idea {idea} is in {project}, and nobody put it there"
            ));
        }
    }
    // Of one paper as of all.
    for s in query::list(&app.db).unwrap() {
        let plan = plan::of_papers(&app.db, None).unwrap().remove(&s.id);
        if plan.map(|plan| plan.venue) != app.get(s.id).planned_for {
            wrong.push(format!("two answers for paper {}", s.id));
        }
    }
    wrong
}

fn time(app: &App) -> usize {
    texts(
        app,
        "SELECT id FROM time_entries WHERE ended_at IS NOT NULL",
    )
    .len()
}

/// Three ideas with a timed to-do that has a timed step, in no project or in
/// "Home"; three rejected papers, two of them on one idea.
fn begin() -> App {
    let mut app = App::at("2026-12-28 10:00");
    app.db
        .execute_batch(
            "INSERT INTO projects (id, name, template, deadline, created_at, updated_at) VALUES
                 (1, 'Home', 'blank', NULL, 'p1', ''),
                 (2, 'ICRA 2027', 'conference', '2027-03-01', 'p2', ''),
                 (3, 'Neuro Letters', 'journal', NULL, 'p3', '');
             INSERT INTO modules (id, project_id, name) VALUES (1, 1, 'Phase'), (2, 2, 'Phase');
             INSERT INTO ideas (id, title, sort_order, created_at, updated_at) VALUES
                 (1, 'One', 0, 'i1', ''), (2, 'Two', 0, 'i2', ''), (3, 'Three', 0, 'i3', '');
             INSERT INTO tasks (id, title, idea_id, parent_id, created_at, updated_at) VALUES
                 (1, 'a', 1, NULL, 't1', ''), (2, 'b', 2, NULL, 't2', ''),
                 (3, 'c', 3, NULL, 't3', ''), (4, 'its step', NULL, 1, 't4', '');
             INSERT INTO time_entries (task_id, started_at, ended_at) VALUES
                 (1, 'a', 'z'), (2, 'b', 'z'), (3, 'c', 'z'), (4, 'd', 'z');",
        )
        .unwrap();
    for (title, idea) in [("A", 1), ("B", 1), ("C", 2)] {
        let new = NewSubmission {
            idea_id: Some(idea),
            ..sent(title, "MICCAI 2026", "2026-09-01")
        };
        let id = app.send(&new).unwrap().id;
        let decision = String::new();
        app.note(id, Step::Rejected { decision }).unwrap();
    }
    app.undo.clear();
    app
}

#[test]
fn plans_and_ideas_through_all_that_can_happen() {
    let mut bad: BTreeMap<String, (usize, String)> = BTreeMap::new();
    let (mut undone, mut refused) = (0, 0);
    for seed in 1..160u64 {
        let mut x = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15);
        let mut rnd = move |n: u64| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            x % n.max(1)
        };
        let mut app = begin();
        let mut hand: HashMap<i64, String> = HashMap::new();
        let mut known: Vec<i64> = Vec::new(); // changes that can be undone
        let mut log: Vec<String> = Vec::new();
        let mut fault = |what: String, log: &[String]| {
            let found = bad.entry(what).or_insert((0, String::new()));
            found.0 += 1;
            if found.0 == 1 || log.len() < found.1.lines().count() {
                found.1 = format!("seed {seed}\n{}", log.join("\n"));
            }
        };
        'walk: for _ in 0..14 {
            app.now += 3_600_000;
            let ids = |app: &App, sql: &str| -> Vec<i64> {
                texts(app, sql)
                    .iter()
                    .map(|id| id.parse().unwrap())
                    .collect()
            };
            let projects = ids(&app, "SELECT id FROM projects");
            let papers = ids(&app, "SELECT id FROM submissions");
            let ideas = ids(&app, "SELECT id FROM ideas");
            let steps = ids(
                &app,
                "SELECT id FROM submission_events WHERE what = 'Planned'",
            );
            let one = |of: &[i64], n: u64| of.get(n as usize % of.len().max(1)).copied();
            let (paper, idea) = (one(&papers, rnd(99)), one(&ideas, rnd(99)));
            let (Some(paper), Some(idea)) = (paper, idea) else {
                break;
            };
            let project = one(&projects, rnd(99));
            let (before, last, hours) = (shot(&app), app.undo.latest(), time(&app));
            let op = match rnd(26) {
                0..=4 => {
                    let made = plan_for_idea(&mut app, paper, idea, project);
                    format!(
                        "plan {paper} on idea {idea} for {project:?}: {}",
                        made.is_ok()
                    )
                }
                5 => {
                    let made = plan_for_idea(&mut app, paper, idea, None);
                    format!(
                        "plan {paper} on idea {idea} for a new one: {}",
                        made.is_ok()
                    )
                }
                6..=9 => match one(&steps, rnd(99)) {
                    Some(step) => {
                        app.delete_step(step).unwrap();
                        format!("delete the step {step}")
                    }
                    None => continue,
                },
                10 | 11 => {
                    let to = project.filter(|_| rnd(4) > 0);
                    if plan::project_of(&app.db, idea).unwrap() == to {
                        set_project(&app.db, idea, to).unwrap(); // that is no move
                        continue;
                    }
                    set_project(&app.db, idea, to).unwrap();
                    let name = "SELECT name FROM projects WHERE id = ";
                    hand.remove(&idea);
                    if let Some(to) = to {
                        hand.insert(idea, texts(&app, &format!("{name}{to}")).remove(0));
                    }
                    format!("move idea {idea} to {to:?} by hand")
                }
                12 | 13 => {
                    app.change(paper, SubmissionChange::Idea(Some(idea)))
                        .unwrap();
                    format!("paper {paper} is of idea {idea}")
                }
                14 => match project {
                    Some(project) => {
                        delete_project(&mut app, project);
                        format!("delete project {project}")
                    }
                    None => continue,
                },
                15 => {
                    let new = NewSubmission {
                        previous_id: Some(paper),
                        ..sent(
                            "Next",
                            ["Neuro Letters", "Brain"][rnd(2) as usize],
                            "2026-12-28",
                        )
                    };
                    let made = app.send(&new).map(|s| s.id);
                    if let (Ok(id), true) = (&made, rnd(2) == 0) {
                        let decision = String::new();
                        app.note(*id, Step::Rejected { decision }).unwrap();
                        app.undo.clear(); // two changes: not one to undo
                        known.clear();
                    }
                    format!("send {paper} on: {}", made.is_ok())
                }
                16 | 17 => {
                    app.db
                        .execute_batch(&format!(
                            "INSERT INTO tasks (title, idea_id, project_id, created_at, updated_at)
                                 SELECT 'more', id, project_id, 't' || random(), '' FROM ideas
                                  WHERE id = {idea};
                             INSERT INTO time_entries (task_id, started_at, ended_at)
                                 VALUES (last_insert_rowid(), 'x', 'z');"
                        ))
                        .unwrap();
                    format!("a to-do for idea {idea}")
                }
                18 => match project {
                    Some(project) => {
                        let task = add_task(&app.db, project, None, "own", &None).unwrap();
                        let sql = "INSERT INTO time_entries (task_id, started_at, ended_at)
                                       VALUES (?1, 'y', 'z')";
                        app.db.execute(sql, [task.id]).unwrap();
                        format!("a task in project {project}")
                    }
                    None => continue,
                },
                19 | 20 => {
                    app.delete(paper);
                    format!("delete paper {paper}")
                }
                21 => {
                    let delete = |db: &Connection| delete_idea(db, idea);
                    let undo = &mut app.undo;
                    undo.remove(&mut app.db, "Delete idea", "ideas", idea, delete)
                        .unwrap();
                    format!("delete idea {idea}")
                }
                22 => match project {
                    Some(project) => {
                        let sql = "UPDATE projects SET is_archived = NOT is_archived WHERE id = ?1";
                        app.db.execute(sql, [project]).unwrap();
                        format!("archive project {project}, or not")
                    }
                    None => continue,
                },
                23 => {
                    let made = app.note(paper, Step::LetRest);
                    format!("let paper {paper} rest: {}", made.is_ok())
                }
                // An older change, out of its turn.
                _ => {
                    let Some(id) = one(&known, rnd(99)) else {
                        continue;
                    };
                    known.retain(|other| *other != id);
                    let is_done = app.undo.undo_one(&mut app.db, id).is_ok();
                    match is_done {
                        true => undone += 1,
                        false => refused += 1,
                    }
                    if !is_done && shot(&app) != before {
                        fault("a refused undo changed something".into(), &log);
                    }
                    format!("undo {id}, out of its turn: {is_done}")
                }
            };
            // A paper that was sent there has put its idea there too.
            let sent = "SELECT DISTINCT i.id || ':' || p.name FROM ideas i
                JOIN projects p ON p.id = i.project_id
                JOIN submissions s ON s.idea_id = i.id AND s.project_id = p.id";
            for put in texts(&app, sent) {
                let (idea, project) = put.split_once(':').unwrap();
                hand.insert(idea.parse().unwrap(), project.into());
            }
            let kind: String = op.chars().filter(|c| !c.is_numeric()).collect();
            let is_deletion = op.starts_with("delete project") || op.starts_with("delete idea");
            let is_out_of_turn = op.starts_with("undo");
            log.push(op);
            for what in wrong(&app, &hand) {
                log.push(what.clone());
                fault(what.chars().filter(|c| !c.is_numeric()).collect(), &log);
                break 'walk;
            }
            if time(&app) < hours && !is_deletion {
                fault(format!("lost time: {kind}"), &log);
            }
            let id = app.undo.latest().filter(|id| Some(*id) != last);
            let (Some(id), false) = (id, is_out_of_turn) else {
                continue;
            };
            if rnd(3) == 0 {
                known.push(id); // to be undone as it was made
                continue;
            }
            // There and back twice.
            let after = shot(&app);
            let mut change = id;
            for n in 0..4 {
                match app.undo.undo_one(&mut app.db, change) {
                    Ok(done) => change = done.back,
                    Err(e) => {
                        fault(
                            format!("undo {n} of its last change refused: {}", e.message()),
                            &log,
                        );
                        break 'walk;
                    }
                }
                let should = if n % 2 == 0 { &before } else { &after };
                let is = shot(&app);
                if is != *should {
                    let differs = |a: &str, b: &str| -> Vec<String> {
                        a.lines()
                            .filter(|l| !b.contains(l))
                            .map(String::from)
                            .collect()
                    };
                    log.push(format!("is {:?}", differs(&is, should)));
                    log.push(format!("should {:?}", differs(should, &is)));
                    fault(format!("undo {n} is not as before: {kind}"), &log);
                    break 'walk;
                }
            }
            known.push(change);
        }
    }
    for (what, (count, how)) in &bad {
        println!("{count} times: {what}\n{how}\n");
    }
    assert!(bad.is_empty(), "{:#?}", bad.keys());
    assert!(
        undone > 30 && refused > 5,
        "{undone} undone, {refused} refused"
    );
}

// ---------------------------------------------------------------------------
// One by one

fn idea_in(app: &App, idea: i64) -> String {
    let sql = format!(
        "SELECT p.name FROM ideas i LEFT JOIN projects p ON p.id = i.project_id WHERE i.id = {idea}"
    );
    texts(app, &sql).remove(0)
}

fn step_of(app: &App, paper: i64, venue: &str) -> i64 {
    let all = query::events(&app.db, paper).unwrap();
    let mut all = all
        .iter()
        .filter(|e| e.what == "Planned" && e.detail == venue);
    all.next().unwrap().id
}

fn asks(app: &App, paper: i64) -> bool {
    let s = app.get(paper);
    (s.planned_for, s.needs) == (None, NEEDS)
}

#[test]
fn the_step_of_a_paper_whose_idea_changed_can_be_deleted_and_undone() {
    let mut app = begin();
    plan_for_idea(&mut app, 1, 1, Some(2)).unwrap();
    app.change(1, SubmissionChange::Idea(Some(3))).unwrap();
    let before = shot(&app);
    app.delete_step(step_of(&app, 1, "ICRA 2027")).unwrap();
    assert_eq!(idea_in(&app, 1), "");
    app.undo();
    assert_eq!(shot(&app), before);

    let mut app = begin();
    plan_for_idea(&mut app, 1, 1, Some(2)).unwrap();
    plan_for_idea(&mut app, 1, 2, Some(3)).unwrap();
    app.delete_step(step_of(&app, 1, "Neuro Letters")).unwrap();
    let before = shot(&app);
    app.delete_step(step_of(&app, 1, "ICRA 2027")).unwrap();
    app.undo();
    assert_eq!(shot(&app), before);
}

#[test]
fn an_idea_of_two_papers_is_back_once_both_plans_are_deleted() {
    let mut app = begin();
    set_project(&app.db, 1, Some(1)).unwrap();
    plan_for_idea(&mut app, 1, 1, Some(2)).unwrap();
    plan_for_idea(&mut app, 2, 1, Some(3)).unwrap();
    app.delete_step(step_of(&app, 1, "ICRA 2027")).unwrap();
    assert_eq!(idea_in(&app, 1), "Neuro Letters");
    app.delete_step(step_of(&app, 2, "Neuro Letters")).unwrap();
    assert_eq!(idea_in(&app, 1), "Home");
    assert!(asks(&app, 1) && asks(&app, 2));
}

#[test]
fn an_idea_goes_past_a_deleted_project_to_where_it_was() {
    let mut app = begin();
    set_project(&app.db, 1, Some(1)).unwrap();
    plan_for_idea(&mut app, 1, 1, Some(2)).unwrap();
    plan_for_idea(&mut app, 1, 1, Some(3)).unwrap();
    delete_project(&mut app, 2);
    app.delete_step(step_of(&app, 1, "Neuro Letters")).unwrap();
    assert_eq!(idea_in(&app, 1), "Home");
}

#[test]
fn a_deleted_plan_hides_no_plan_of_another_idea() {
    let mut app = begin();
    let deadline = |app: &App, to: &str| {
        let sql = format!("UPDATE projects SET deadline = {to} WHERE id = 2");
        app.db.execute(&sql, []).unwrap();
    };
    deadline(&app, "NULL");
    for idea in [1, 3] {
        set_project(&app.db, idea, Some(2)).unwrap();
    }
    plan_for_idea(&mut app, 1, 1, Some(2)).unwrap();
    deadline(&app, "'2027-03-01'");
    app.delete_step(step_of(&app, 1, "ICRA 2027")).unwrap();
    assert!(asks(&app, 1));
    app.change(1, SubmissionChange::Idea(Some(3))).unwrap();
    assert_eq!(app.get(1).planned_for.as_deref(), Some("ICRA 2027"));
}

#[test]
fn a_deleted_step_does_not_keep_the_project_before_it_away() {
    let mut app = begin();
    set_project(&app.db, 1, Some(1)).unwrap();
    plan_for_idea(&mut app, 1, 1, Some(2)).unwrap();
    let deletion = delete_project(&mut app, 1);
    app.delete_step(step_of(&app, 1, "ICRA 2027")).unwrap();
    app.undo.undo_one(&mut app.db, deletion).unwrap();
    assert!(wrong(&app, &HashMap::new()).is_empty());
}

#[test]
fn undoing_a_plan_leaves_a_project_that_has_another_idea_now() {
    let mut app = begin();
    let made = plan_for_idea(&mut app, 1, 1, None).unwrap();
    let plan = app.undo.latest().unwrap();
    set_project(&app.db, 1, None).unwrap();
    set_project(&app.db, 2, Some(made)).unwrap();
    let before = shot(&app);
    let refused = app.undo.undo_one(&mut app.db, plan).unwrap_err();
    assert_eq!(
        refused.message(),
        "Plan (it has been used since: the idea \"Two\" was added to it)"
    );
    assert_eq!(shot(&app), before);
}

#[test]
fn a_to_do_added_while_the_project_was_deleted_goes_back_with_its_idea() {
    let mut app = begin();
    set_project(&app.db, 3, Some(3)).unwrap();
    let deletion = delete_project(&mut app, 3);
    let sql = "INSERT INTO tasks (title, idea_id, created_at, updated_at) VALUES ('d', 3, 'd', '')";
    app.db.execute(sql, []).unwrap();
    app.undo.undo_one(&mut app.db, deletion).unwrap();
    assert_eq!(idea_in(&app, 3), "Neuro Letters");
    let hand = HashMap::from([(3, "Neuro Letters".to_string())]);
    assert_eq!(wrong(&app, &hand), [""; 0]);
}

#[test]
fn a_project_comes_back_without_an_idea_whose_plan_was_undone_meanwhile() {
    let mut app = begin();
    set_project(&app.db, 1, Some(1)).unwrap();
    plan_for_idea(&mut app, 1, 1, Some(3)).unwrap();
    let undone = app.undo();
    let plan = app.redo(&undone);
    let deletion = delete_project(&mut app, 3);
    app.redo(&plan);
    assert_eq!(idea_in(&app, 1), "Home");
    set_project(&app.db, 1, None).unwrap();
    app.undo.undo_one(&mut app.db, deletion).unwrap();
    assert_eq!(idea_in(&app, 1), "");
}

#[test]
fn a_deleted_paper_lets_go_of_the_idea_it_shares() {
    let mut app = begin();
    set_project(&app.db, 1, Some(1)).unwrap();
    plan_for_idea(&mut app, 1, 1, Some(2)).unwrap();
    let before = shot(&app);
    app.delete(1);
    assert_eq!(idea_in(&app, 1), "Home");
    assert!(asks(&app, 2));
    let after = shot(&app);
    let mut undone = app.undo();
    assert_eq!(
        (undone.outcome, &undone.titles[..]),
        (UndoOutcome::Back, &["A".to_string()][..])
    );
    assert_eq!(shot(&app), before);
    for should in [&after, &before, &after] {
        undone = app.redo(&undone);
        assert_eq!(undone.titles, ["A"]);
        assert_eq!(shot(&app), *should);
    }
}

#[test]
fn an_old_plans_line_is_not_the_plan_of_a_hand() {
    let mut app = begin();
    let sql = "INSERT INTO projects (id, name, template, deadline, created_at, updated_at)
                   VALUES (4, 'Brain', 'journal', '2027-04-01', 'p4', '')";
    app.db.execute(sql, []).unwrap();
    plan_for_idea(&mut app, 1, 1, Some(2)).unwrap();
    plan_for_idea(&mut app, 1, 1, Some(3)).unwrap();
    set_project(&app.db, 1, Some(4)).unwrap();
    for venue in ["ICRA 2027", "Neuro Letters"] {
        assert_eq!(app.get(1).planned_for.as_deref(), Some("Brain"));
        app.delete_step(step_of(&app, 1, venue)).unwrap();
        assert_eq!(app.get(1).planned_for.as_deref(), Some("Brain"));
    }
}

#[test]
fn undoing_a_plan_whose_project_is_deleted_says_what_comes_first() {
    let mut app = begin();
    plan_for_idea(&mut app, 1, 1, Some(3)).unwrap();
    let plan = app.undo.latest().unwrap();
    delete_project(&mut app, 3);
    let refused = app.undo.undo_one(&mut app.db, plan).unwrap_err();
    assert_eq!(
        refused.message(),
        "Plan (undo \"Delete project\" first, they belong together)"
    );
}

#[test]
fn undoing_a_plan_leaves_an_idea_that_a_hand_put_there_since() {
    let mut app = begin();
    set_project(&app.db, 1, Some(1)).unwrap();
    plan_for_idea(&mut app, 1, 1, Some(3)).unwrap();
    let plan = app.undo.latest().unwrap();
    for to in [None, Some(3)] {
        set_project(&app.db, 1, to).unwrap();
    }
    app.undo.undo_one(&mut app.db, plan).unwrap();
    assert_eq!(idea_in(&app, 1), "Neuro Letters");
}

#[test]
fn papers_back_out_of_order_leave_the_idea_to_the_newest_plan() {
    let mut app = begin();
    set_project(&app.db, 1, Some(1)).unwrap();
    plan_for_idea(&mut app, 1, 1, Some(2)).unwrap();
    plan_for_idea(&mut app, 2, 1, Some(3)).unwrap();
    let before = shot(&app);
    let (first, second) = (app.delete(1), app.delete(2));
    assert_eq!(idea_in(&app, 1), "Home");
    for deletion in [first, second] {
        app.undo.undo_one(&mut app.db, deletion).unwrap();
    }
    assert_eq!(idea_in(&app, 1), "Neuro Letters");
    assert_eq!(shot(&app), before);
}
