//! A week with something of everything in it, and the weeks around it.

use rusqlite::params;

use super::*;
use crate::db::open_in_memory;
use crate::domain::day::bounds;
use crate::domain::notes::week_draft::{note, unwritten};

fn day(text: &str) -> NaiveDate {
    text.parse().unwrap()
}

/// `minutes` after a day of EnvForIO's starts, as `done_at` and in ms.
fn at(date: &str, minutes: i64) -> (String, i64) {
    let start = chrono::DateTime::parse_from_rfc3339(&bounds(day(date)).0).unwrap();
    let at = start + chrono::Duration::minutes(minutes);
    (at.to_rfc3339(), at.timestamp_millis())
}

fn run(conn: &Connection, id: i64, ended: (&str, i64), aim: &str, result: &str, idea: Option<i64>) {
    let ended = at(ended.0, ended.1).1;
    conn.execute(
        "INSERT INTO jobs (id, machine_kind, machine_name, pid, name, gpus, started_at,
                           last_seen_at, ended_at, aim, result, idea_id)
         VALUES (?1, 'ssh', 'lab', ?1, 'train.py', '0', ?2, ?3, ?3, ?4, ?5, ?6)",
        params![id, ended - 7 * 3_600_000, ended, aim, result, idea],
    )
    .unwrap();
}

fn task(conn: &Connection, id: i64, title: &str, project: Option<i64>, done: Option<(&str, i64)>) {
    conn.execute(
        "INSERT INTO tasks (id, title, project_id, done_at, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 'c', 'u')",
        params![id, title, project, done.map(|(date, m)| at(date, m).0)],
    )
    .unwrap();
}

fn lab() -> Connection {
    let conn = open_in_memory();
    conn.execute_batch(
        "INSERT INTO ideas (id, title, status, created_at, updated_at) VALUES
             (1, 'Small organs', 'InProgress', '2026-12-01T00:00:00Z', 'u'),
             (2, 'Old one', 'Dropped', '2026-12-02T00:00:00Z', 'u');
         INSERT INTO projects (id, name, deadline, created_at, updated_at) VALUES
             (1, 'Thesis', '2027-01-09', '2026-12-03T00:00:00Z', 'u'),
             (2, 'Far away', '2027-03-09', '2026-12-04T00:00:00Z', 'u');
         INSERT INTO idea_problems (id, idea_id, problem, created_at) VALUES
             (1, 1, 'Why do the weights
collapse?', '2026-12-10T00:00:00Z'),
             (2, 2, 'Nobody asks', '2026-12-10T00:00:00Z'),
             (3, 1, 'Asked later', '2027-02-10T00:00:00Z');
         INSERT INTO papers (id, title, doi, created_at, updated_at) VALUES
             (1, 'Deep learning', '10.1/a', 'c', 'u'), (2, 'Teachers', '10.1/b', 'c', 'u'),
             (3, 'Not touched', '10.1/c', 'c', 'u');",
    )
    .unwrap();
    conn
}

fn full_week() -> Connection {
    let conn = lab();
    run(
        &conn,
        1,
        ("2026-12-27", 24 * 60 - 1),
        "Before",
        "x",
        Some(1),
    );
    run(
        &conn,
        2,
        ("2026-12-28", 0),
        "EMA teacher",
        "72.9 with EMA",
        Some(1),
    );
    run(&conn, 3, ("2027-01-03", 24 * 60 - 1), "No EMA", "", Some(1));
    run(&conn, 4, ("2027-01-04", 0), "After", "x", Some(1));
    run(&conn, 5, ("2026-12-30", 0), "", "crashed", None);
    run(&conn, 6, ("2026-12-30", 0), "Cleared", "", None);
    conn.execute_batch(
        "UPDATE jobs SET outcome = 'Worked' WHERE id = 2; UPDATE jobs SET dismissed = 1;",
    )
    .unwrap();
    conn.execute("UPDATE jobs SET dismissed = 0 WHERE id = 3", [])
        .unwrap();
    task(&conn, 1, "Outline", Some(1), Some(("2026-12-29", 5)));
    task(&conn, 2, "Buy tea", None, Some(("2026-12-29", 0)));
    task(
        &conn,
        3,
        "Read: Deep learning",
        None,
        Some(("2026-12-29", 0)),
    );
    task(
        &conn,
        4,
        "A step of the outline",
        Some(1),
        Some(("2026-12-29", 0)),
    );
    task(&conn, 5, "Send it", Some(1), None);
    // Of no project or idea, one of an idea, and steps of that one.
    task(&conn, 6, "Dentist", None, None);
    task(&conn, 7, "Work on the idea", None, None);
    task(
        &conn,
        8,
        "A step for the idea",
        None,
        Some(("2026-12-29", 0)),
    );
    task(&conn, 9, "Plot it", None, None);
    conn.execute_batch(
        "UPDATE tasks SET note = '[[paper:10.1/a|Deep learning]]' WHERE id = 3;
         UPDATE tasks SET parent_id = 1 WHERE id = 4;
         UPDATE tasks SET due_date = '2027-01-05' WHERE id = 5;
         UPDATE tasks SET due_date = '2027-01-04' WHERE id = 6;
         UPDATE tasks SET idea_id = 1 WHERE id = 7;
         UPDATE tasks SET parent_id = 7 WHERE id IN (8, 9);
         UPDATE tasks SET due_date = '2027-01-06' WHERE id = 9;",
    )
    .unwrap();
    let now = at("2026-12-30", 60);
    conn.execute("UPDATE papers SET status = 'Read' WHERE id = 1", [])
        .unwrap();
    conn.execute("UPDATE papers SET read_at = ?1 WHERE id = 1", [&now.0])
        .unwrap();
    conn.execute("UPDATE papers SET notes_at = ?1 WHERE id = 2", [now.1])
        .unwrap();
    conn
}

#[test]
fn a_week_is_written_down() {
    let conn = full_week();
    let today = day("2027-01-02");
    let week = Week::of(today);
    let all = sections(&conn, week, today).unwrap();
    let text = note("", &all);
    // Times and keys of runs follow the clock of this PC.
    let runs = regex::Regex::new(r"run:[0-9-]+|, started \w+ \d+, \d\d:\d\d").unwrap();
    let text = runs.replace_all(&text, "run");
    let idea = "[[idea:20261201-000000-000|Small organs]]";
    let thesis = "[[project:20261203-000000-000|Thesis]]";
    let expected = format!(
        "\n\n## Runs\n\n- {idea}\n  - [[run|EMA teacher]], worked: 72.9 with EMA\n\
         - [[run|train.pyrun]]: crashed\n\n\
         ## Not answered yet\n\n- {idea}\n  - [[run|No EMA]], 7h 00m on lab\n\n\
         ## Done\n\n- {thesis}\n  - Outline\n- {idea}\n  - A step for the idea\n\n\
         ## Papers\n\n- [[paper:10.1/a|Deep learning]]\n\
         - [[paper:10.1/b|Teachers]], still reading\n\n\
         ## Open questions\n\n- {idea}\n  - Why do the weights collapse?\n\n\
         ## Due next\n\n- Jan 5: Send it (Thesis)\n- Jan 6: Plot it (Small organs)\n- Jan 9: {thesis}\n"
    );
    assert_eq!(text, expected);
}

#[test]
fn a_week_without_anything_says_nothing() {
    let today = day("2027-01-02");
    let all = sections(&open_in_memory(), Week::of(today), today).unwrap();
    assert!(all
        .iter()
        .all(|section| section.groups.iter().all(|g| g.lines.is_empty())));
}

#[test]
fn an_answer_and_a_finished_task_are_news() {
    let conn = full_week();
    let today = day("2027-01-02");
    let week = Week::of(today);
    let all = sections(&conn, week, today).unwrap();
    let text = note("", &all);
    remember(&conn, week, &all, true).unwrap();
    let news = || {
        let all = sections(&conn, week, today).unwrap();
        let new = unwritten(&all, &known(&conn, week).unwrap(), &text);
        keys(&new).map(String::from).collect::<Vec<_>>()
    };
    assert!(news().is_empty());
    conn.execute("UPDATE jobs SET result = 'worse' WHERE id = 3", [])
        .unwrap();
    let done = at("2027-01-02", 60).0;
    conn.execute("UPDATE tasks SET done_at = ?1 WHERE id = 5", [done])
        .unwrap();
    assert_eq!(news(), ["run 3 answered", "task 5 done"]);
    // The week before had nothing, though something is due.
    assert_eq!(count(&sections(&conn, week.moved(-3), today).unwrap()), 0);
    // Another week knows nothing of it.
    assert!(known(&conn, week.moved(1)).unwrap().is_empty());
}

#[test]
fn a_paper_is_read_on_the_day_it_is_marked() {
    let conn = lab();
    let read_at = |conn: &Connection| -> Option<String> {
        conn.query_row("SELECT read_at FROM papers WHERE id = 1", [], |r| r.get(0))
            .unwrap()
    };
    let mark = |status: Option<&str>| {
        conn.execute("UPDATE papers SET status = ?1 WHERE id = 1", [status])
            .unwrap();
    };
    mark(Some("Reading"));
    assert_eq!(read_at(&conn), None);
    mark(Some("Read"));
    assert!(read_at(&conn).is_some());
    conn.execute("UPDATE papers SET read_at = 'then'", [])
        .unwrap();
    mark(Some("Read")); // again, as saving its notes does
    assert_eq!(read_at(&conn).as_deref(), Some("then"));
    mark(None);
    assert_eq!(read_at(&conn), None);
}
