//! Opening the SQLite database and bringing its schema up to date.
//!
//! Migrations are the numbered files in `src-tauri/migrations/`, compiled into
//! the binary. `PRAGMA user_version` records how many have run, so each one
//! runs exactly once. Never edit a migration that has shipped; add a new one.

pub mod backup;
pub mod rescue;
pub mod trouble;

use std::fs::OpenOptions;
use std::path::Path;

use chrono::Local;
use rusqlite::config::DbConfig;
use rusqlite::Connection;

use self::trouble::{Kind, Trouble};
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
    include_str!("../../migrations/0026_zotero_groups.sql"),
    include_str!("../../migrations/0027_library_map.sql"),
    include_str!("../../migrations/0028_paper_status.sql"),
    include_str!("../../migrations/0029_run_ideas.sql"),
    include_str!("../../migrations/0030_day_start.sql"),
    include_str!("../../migrations/0031_calendar_files.sql"),
    include_str!("../../migrations/0032_paper_read_at.sql"),
    include_str!("../../migrations/0033_submissions.sql"),
    include_str!("../../migrations/0034_submission_dates.sql"),
    include_str!("../../migrations/0035_deleting_steps.sql"),
    include_str!("../../migrations/0036_dates_sent.sql"),
    include_str!("../../migrations/0037_run_code.sql"),
    include_str!("../../migrations/0038_plans.sql"),
    include_str!("../../migrations/0039_plans_of_ideas.sql"),
    include_str!("../../migrations/0040_citation_keys.sql"),
];

/// Open the database file and migrate it, after saving a copy of it. Makes
/// a new one on the first start, but never in the place of one that is lost.
pub fn open(path: &Path) -> Result<Connection, Trouble> {
    if path.exists() {
        return open_existing(path);
    }
    let was_there = !backup::list(&backup::folder(path)).is_empty();
    if was_there || rescue::part(path, "-wal").exists() {
        return Err(Trouble::new(Kind::Missing, "the file is not there"));
    }
    create(path)
}

fn open_existing(path: &Path) -> Result<Connection, Trouble> {
    // Before SQLite: it calls a file in use "unable to open", and next to a
    // read-only one it makes files that are read-only too.
    drop(OpenOptions::new().read(true).write(true).open(path)?);
    let mut conn = Connection::open(path)?;
    // Closing writes the -wal into the file. Not before both are known to be
    // good: what is damaged stays as it is, to be repaired.
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, true)?;
    check(&conn)?;
    // A file whose -wal was lost can look like a new one. The backups tell.
    let tables: i64 = conn.query_row("SELECT count(*) FROM sqlite_master", [], |r| r.get(0))?;
    if tables == 0 && !backup::list(&backup::folder(path)).is_empty() {
        return Err(Trouble::new(Kind::Damaged, "the file holds no data"));
    }
    // Can it be written? Better said now than at the user's first change.
    if conn.is_readonly("main")? {
        return Err(Trouble::new(Kind::NotAllowed, "the file is read-only"));
    }
    conn.execute_batch("BEGIN IMMEDIATE; ROLLBACK")?;
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, false)?;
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

fn create(path: &Path) -> Result<Connection, Trouble> {
    let mut conn = Connection::open(path)?;
    configure(&conn)?;
    migrate(&mut conn)?;
    Ok(conn)
}

/// Runs `work` as one change: after a power cut all of its writes are there or
/// none. Inside a transaction it is a part of that one.
pub fn together<T>(conn: &Connection, work: impl FnOnce() -> AppResult<T>) -> AppResult<T> {
    if !conn.is_autocommit() {
        return work();
    }
    let tx = conn.unchecked_transaction()?;
    let result = work()?; // an error drops `tx`, which takes everything back
    tx.commit()?;
    Ok(result)
}

/// Is what `conn` has open whole, and not from a newer EnvForIO?
fn check(conn: &Connection) -> Result<(), Trouble> {
    // SQLite takes an empty file for a new database.
    let pages: i64 = conn.pragma_query_value(None, "page_count", |r| r.get(0))?;
    if pages == 0 {
        return Err(Trouble::new(Kind::Damaged, "the file is empty"));
    }
    let health: String = conn.query_row("PRAGMA quick_check(1)", [], |r| r.get(0))?;
    if health != "ok" {
        return Err(Trouble::new(Kind::Damaged, health));
    }
    let version = version(conn)?;
    if version > MIGRATIONS.len() {
        let why = format!("version {version}, this one knows {}", MIGRATIONS.len());
        return Err(Trouble::new(Kind::Newer, why));
    }
    Ok(())
}

/// How many migrations have run.
fn version(conn: &Connection) -> rusqlite::Result<usize> {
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

/// One of an older EnvForIO, filled by `sql` and then brought up to date.
#[cfg(test)]
pub fn updated_from(version: usize, sql: &str) -> Connection {
    let mut conn = Connection::open_in_memory().expect("in-memory database");
    configure(&conn).expect("configure");
    for migration in &MIGRATIONS[..version] {
        conn.execute_batch(migration).expect("migration");
    }
    conn.pragma_update(None, "user_version", version as i64)
        .expect("version");
    conn.execute_batch(sql).expect("rows");
    migrate(&mut conn).expect("migrate");
    conn
}

fn configure(conn: &Connection) -> rusqlite::Result<()> {
    // WAL keeps reads fast while a write is in progress; foreign keys are off by default in SQLite.
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    Ok(())
}

fn migrate(conn: &mut Connection) -> rusqlite::Result<()> {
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
