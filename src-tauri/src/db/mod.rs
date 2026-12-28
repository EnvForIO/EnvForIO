//! Opening the SQLite database and bringing its schema up to date.
//!
//! Migrations are the numbered files in `src-tauri/migrations/`, compiled into
//! the binary. `PRAGMA user_version` records how many have run, so each one
//! runs exactly once. Never edit a migration that has shipped; add a new one.

pub mod backup;

use std::path::Path;

use chrono::Local;
use rusqlite::Connection;

use crate::errors::AppResult;

/// Every migration in order. The version of a migration is its index + 1.
const MIGRATIONS: &[&str] = &[
    include_str!("../../migrations/0001_initial_schema.sql"),
    include_str!("../../migrations/0002_projects.sql"),
    include_str!("../../migrations/0003_capacity.sql"),
    include_str!("../../migrations/0004_day_notes.sql"),
    include_str!("../../migrations/0005_time_entries.sql"),
    include_str!("../../migrations/0006_planning.sql"),
    include_str!("../../migrations/0007_ideas.sql"),
    include_str!("../../migrations/0008_idea_parts.sql"),
    include_str!("../../migrations/0009_papers.sql"),
    include_str!("../../migrations/0010_drop_paper_pdfs.sql"),
    include_str!("../../migrations/0011_machines.sql"),
    include_str!("../../migrations/0012_conferences.sql"),
    include_str!("../../migrations/0013_connect_ideas.sql"),
    include_str!("../../migrations/0014_task_started.sql"),
    include_str!("../../migrations/0015_calendars.sql"),
    include_str!("../../migrations/0016_month_widget.sql"),
    include_str!("../../migrations/0017_drop_widgets.sql"),
    include_str!("../../migrations/0018_feeds.sql"),
    include_str!("../../migrations/0019_merge_my_day.sql"),
    include_str!("../../migrations/0020_phases.sql"),
    include_str!("../../migrations/0021_subtasks.sql"),
    include_str!("../../migrations/0022_jobs.sql"),
    include_str!("../../migrations/0023_zotero.sql"),
    include_str!("../../migrations/0024_job_results.sql"),
    include_str!("../../migrations/0025_paper_graph.sql"),
];

/// Open (or create) the database file and migrate it, after saving a copy
/// of one that has data.
pub fn open(path: &Path) -> AppResult<Connection> {
    let mut conn = Connection::open(path)?;
    configure(&conn)?;
    if (1..MIGRATIONS.len()).contains(&version(&conn)?) {
        let folder = backup::folder(path);
        let saved = backup::save(&conn, &folder, backup::BackupKind::Update, Local::now());
        if let Err(e) = saved {
            // Each migration is all or nothing: better than not starting.
            log::error!("no backup before the database update: {e}");
        }
    }
    migrate(&mut conn)?;
    Ok(conn)
}

/// How many migrations have run.
fn version(conn: &Connection) -> AppResult<usize> {
    // SQLite integers are i64; rusqlite no longer converts them to usize.
    let version: i64 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    Ok(usize::try_from(version).unwrap_or(0))
}

/// An in-memory database with the full schema, for tests.
#[cfg(test)]
pub fn open_in_memory() -> Connection {
    let mut conn = Connection::open_in_memory().expect("in-memory database");
    configure(&conn).expect("configure");
    migrate(&mut conn).expect("migrate");
    conn
}

fn configure(conn: &Connection) -> AppResult<()> {
    // WAL keeps reads fast while a write is in progress; foreign keys are off by default in SQLite.
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    Ok(())
}

fn migrate(conn: &mut Connection) -> AppResult<()> {
    let done = version(conn)?;
    for (index, sql) in MIGRATIONS.iter().enumerate().skip(done) {
        let version = i64::try_from(index + 1).expect("migration count fits in i64");
        log::info!("running database migration {version}");
        // One transaction per migration: a failed migration leaves the previous version intact.
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", version)?;
        tx.commit()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_run_once_and_set_the_version() {
        let mut conn = open_in_memory();
        assert_eq!(version(&conn).unwrap(), MIGRATIONS.len());
        // Running again is a no-op rather than a "table already exists" error.
        migrate(&mut conn).unwrap();
    }

    #[test]
    fn steps_become_subtasks() {
        let mut conn = Connection::open_in_memory().unwrap();
        configure(&conn).unwrap();
        for sql in &MIGRATIONS[..20] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 20).unwrap();
        conn.execute_batch(
            "INSERT INTO tasks (id, title, done_at, created_at, updated_at)
                 VALUES (1, 'paper', NULL, 'c', '2026-11-20T10:00:00Z');
             INSERT INTO task_steps (task_id, title, is_done, sort_order)
                 VALUES (1, 'outline', 1, 1), (1, 'draft', 0, 2);",
        )
        .unwrap();
        migrate(&mut conn).unwrap();

        let subtasks: Vec<(String, Option<i64>, Option<String>)> = conn
            .prepare(
                "SELECT title, parent_id, done_at FROM tasks WHERE id <> 1 ORDER BY sort_order",
            )
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(
            subtasks,
            [
                (
                    "outline".into(),
                    Some(1),
                    Some("2026-11-20T10:00:00Z".into())
                ),
                ("draft".into(), Some(1), None),
            ]
        );
    }

    #[test]
    fn papers_survive_the_zotero_migration() {
        let mut conn = Connection::open_in_memory().unwrap();
        configure(&conn).unwrap();
        for sql in &MIGRATIONS[..22] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 22).unwrap();
        conn.execute_batch(
            "INSERT INTO papers (id, title, doi, status, notes, created_at, updated_at)
                 VALUES (1, 'A', '10.1/a', 'Read', 'mine', 'c', 'u'),
                        (2, 'B', NULL, 'ToRead', '', 'c', 'u');
             INSERT INTO ideas (id, title, sort_order, created_at, updated_at)
                 VALUES (1, 'I', 0, 'c', 'u');
             INSERT INTO idea_papers (idea_id, paper_id, note) VALUES (1, 1, 'why');",
        )
        .unwrap();
        migrate(&mut conn).unwrap();

        // Two papers without a key do not get in each other's way.
        let kept: String = conn
            .query_row(
                "SELECT group_concat(p.title || p.status || p.notes || coalesce(ip.note, '')
                                     || coalesce(p.zotero_key, '-'), ' ' ORDER BY p.id)
                 FROM papers p LEFT JOIN idea_papers ip ON ip.paper_id = p.id",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(kept, "AReadminewhy- BToRead-");
    }
}
