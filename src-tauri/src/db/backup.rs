//! Copies of the database in `backups/` next to it, and putting one back.
//!
//! One is made each day, one before an update changes the schema, and one
//! before a restore (so that can be taken back too). Old ones are deleted
//! kind by kind: many tries at restoring never push out the daily ones.
//! The name says all there is to know: `daily_2026-12-27_091500.db`.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::{DateTime, Local, NaiveDateTime, TimeZone};
use rusqlite::{backup, params, Connection};
use serde::Serialize;
use specta::Type;

use super::{configure, migrate, version, MIGRATIONS};
use crate::errors::{AppError, AppResult};

const TIME: &str = "%Y-%m-%d_%H%M%S";
const BUSY_WAIT: Duration = Duration::from_millis(20);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum BackupKind {
    Daily,
    Update,
    Restore,
}

impl BackupKind {
    const ALL: [Self; 3] = [Self::Daily, Self::Update, Self::Restore];

    fn prefix(self) -> &'static str {
        match self {
            Self::Daily => "daily",
            Self::Update => "update",
            Self::Restore => "restore",
        }
    }

    fn keep(self) -> usize {
        match self {
            Self::Daily => 14,
            Self::Update | Self::Restore => 5,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    pub name: String,
    pub kind: BackupKind,
    pub made_at: i64, // Unix milliseconds
    pub size: u64,    // bytes
}

/// Where the copies of the database at `path` are.
pub fn folder(path: &Path) -> PathBuf {
    path.with_file_name("backups")
}

fn file_error(what: &str, e: &std::io::Error) -> AppError {
    AppError::invalid(format!("{what}: {e}"))
}

/// None for a file that is not one of ours.
fn read(entry: &fs::DirEntry) -> Option<Backup> {
    let name = entry.file_name().into_string().ok()?;
    let (prefix, time) = name.strip_suffix(".db")?.split_once('_')?;
    let kind = BackupKind::ALL.into_iter().find(|k| k.prefix() == prefix)?;
    let time = NaiveDateTime::parse_from_str(time, TIME).ok()?;
    Some(Backup {
        kind,
        made_at: Local
            .from_local_datetime(&time)
            .earliest()?
            .timestamp_millis(),
        size: entry.metadata().ok()?.len(),
        name,
    })
}

/// Newest first; empty when there is no folder yet.
pub fn list(folder: &Path) -> Vec<Backup> {
    let Ok(entries) = fs::read_dir(folder) else {
        return Vec::new();
    };
    let mut backups: Vec<Backup> = entries.flatten().filter_map(|e| read(&e)).collect();
    backups.sort_by(|a, b| b.made_at.cmp(&a.made_at).then(b.name.cmp(&a.name)));
    backups
}

/// Copies what `conn` has open. The copy gets its name only once it is
/// whole, and only then are old ones deleted.
pub fn save(
    conn: &Connection,
    folder: &Path,
    kind: BackupKind,
    now: DateTime<Local>,
) -> AppResult<()> {
    fs::create_dir_all(folder).map_err(|e| file_error("no backups folder", &e))?;
    let unfinished = folder.join("unfinished.tmp");
    let _ = fs::remove_file(&unfinished); // left by a crash
    conn.execute("VACUUM INTO ?1", params![unfinished.to_string_lossy()])?;
    let name = format!("{}_{}.db", kind.prefix(), now.format(TIME));
    fs::rename(&unfinished, folder.join(name)).map_err(|e| file_error("backup not saved", &e))?;

    let old = list(folder)
        .into_iter()
        .filter(|b| b.kind == kind)
        .skip(kind.keep());
    for backup in old {
        if let Err(e) = fs::remove_file(folder.join(&backup.name)) {
            log::warn!("could not delete the old backup {}: {e}", backup.name);
        }
    }
    Ok(())
}

/// Makes today's copy of the database at `path` unless there is one. Uses a
/// connection of its own, so nothing waits for it.
pub fn daily(path: &Path, now: DateTime<Local>) -> AppResult<bool> {
    let folder = folder(path);
    let today = format!("{}_{}", BackupKind::Daily.prefix(), now.format("%Y-%m-%d"));
    if list(&folder).iter().any(|b| b.name.starts_with(&today)) {
        return Ok(false);
    }
    save(&Connection::open(path)?, &folder, BackupKind::Daily, now)?;
    Ok(true)
}

/// Puts the copy `name` in place of what `conn` has open, after saving that.
/// The copy is checked and brought up to date on the side first: a damaged
/// one changes nothing.
pub fn restore(
    conn: &mut Connection,
    folder: &Path,
    name: &str,
    now: DateTime<Local>,
) -> AppResult<()> {
    // Only what the list shows: `name` comes from the UI.
    if !list(folder).iter().any(|b| b.name == name) {
        return Err(AppError::invalid("this backup is no longer there"));
    }
    let side = folder.join("restoring.tmp");
    fs::copy(folder.join(name), &side).map_err(|e| file_error("backup not readable", &e))?;
    let result = checked(&side).and_then(|source| {
        save(conn, folder, BackupKind::Restore, now)?;
        backup::Backup::new(&source, conn)?.run_to_completion(1000, BUSY_WAIT, None)?;
        configure(conn)
    });
    let _ = fs::remove_file(&side);
    result
}

fn checked(side: &Path) -> AppResult<Connection> {
    let mut source = Connection::open(side)?;
    let health: String = source.query_row("PRAGMA quick_check(1)", [], |r| r.get(0))?;
    if health != "ok" {
        return Err(AppError::invalid("this backup is damaged"));
    }
    if version(&source)? > MIGRATIONS.len() {
        return Err(AppError::invalid(
            "this backup was made by a newer EnvForIO",
        ));
    }
    source.pragma_update(None, "foreign_keys", "ON")?;
    migrate(&mut source)?;
    Ok(source)
}

#[cfg(test)]
mod tests {
    use super::super::open;
    use super::*;
    use chrono::Days;

    /// An empty folder of this test's own, deleted at the end.
    struct Folder(PathBuf);

    impl Folder {
        fn new(test: &str) -> Self {
            let path = std::env::temp_dir().join(format!("envforio-{test}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn at(day: u64, second: u32) -> DateTime<Local> {
        let start = Local.with_ymd_and_hms(2026, 12, 1, 9, 0, second).unwrap();
        start + Days::new(day)
    }

    fn add_tag(conn: &Connection, name: &str) {
        conn.execute("INSERT INTO tags (name) VALUES (?1)", params![name])
            .unwrap();
    }

    fn tags(conn: &Connection) -> String {
        conn.query_row("SELECT group_concat(name ORDER BY id) FROM tags", [], |r| {
            r.get::<_, Option<String>>(0)
        })
        .unwrap()
        .unwrap_or_default()
    }

    #[test]
    fn one_a_day_and_the_last_fourteen_are_kept() {
        let dir = Folder::new("daily");
        let path = dir.0.join("envio.db");
        let conn = open(&path).unwrap();
        fs::create_dir_all(folder(&path)).unwrap();
        fs::write(folder(&path).join("mine.db"), "not ours").unwrap();
        save(&conn, &folder(&path), BackupKind::Update, at(0, 0)).unwrap();
        for day in 0..20 {
            assert!(daily(&path, at(day, 0)).unwrap());
            assert!(!daily(&path, at(day, 5)).unwrap());
        }
        let kept = list(&folder(&path));
        assert_eq!(kept.len(), 15);
        assert_eq!(kept[0].name, "daily_2026-12-20_090000.db");
        assert_eq!(kept[13].name, "daily_2026-12-07_090000.db");
        assert_eq!(kept[14].kind, BackupKind::Update);
        assert!(folder(&path).join("mine.db").exists());
    }

    #[test]
    fn a_restore_brings_the_copy_back_and_can_be_taken_back() {
        let dir = Folder::new("restore");
        let path = dir.0.join("envio.db");
        let mut conn = open(&path).unwrap();
        add_tag(&conn, "old");
        daily(&path, at(0, 0)).unwrap();
        add_tag(&conn, "new");

        let backups = folder(&path);
        restore(&mut conn, &backups, "daily_2026-12-01_090000.db", at(1, 0)).unwrap();
        assert_eq!(tags(&conn), "old");
        add_tag(&conn, "after"); // still writable, and written to the file
        drop(conn);
        let mut conn = open(&path).unwrap();
        assert_eq!(tags(&conn), "old,after");

        let before = "restore_2026-12-02_090000.db";
        restore(&mut conn, &backups, before, at(1, 1)).unwrap();
        assert_eq!(tags(&conn), "old,new");
        assert!(!backups.join("restoring.tmp").exists());
    }

    #[test]
    fn a_bad_copy_changes_nothing() {
        let dir = Folder::new("bad");
        let path = dir.0.join("envio.db");
        let mut conn = open(&path).unwrap();
        add_tag(&conn, "mine");
        let backups = folder(&path);
        fs::create_dir_all(&backups).unwrap();
        fs::write(backups.join("daily_2026-12-01_090000.db"), "garbage").unwrap();
        save(&conn, &backups, BackupKind::Daily, at(1, 0)).unwrap();
        let newer = Connection::open(backups.join("daily_2026-12-02_090000.db")).unwrap();
        newer.pragma_update(None, "user_version", 9999).unwrap();
        drop(newer);
        for name in [
            "daily_2026-12-01_090000.db",
            "daily_2026-12-02_090000.db",
            "../envio.db",
        ] {
            assert!(restore(&mut conn, &backups, name, at(2, 0)).is_err());
        }
        assert_eq!(tags(&conn), "mine");
        assert!(list(&backups).iter().all(|b| b.kind == BackupKind::Daily));
    }

    #[test]
    fn an_update_saves_the_database_as_it_was() {
        let dir = Folder::new("update");
        let path = dir.0.join("envio.db");
        let old = Connection::open(&path).unwrap();
        old.execute_batch(MIGRATIONS[0]).unwrap();
        old.pragma_update(None, "user_version", 1).unwrap();
        drop(old);
        assert!(list(&folder(&path)).is_empty());
        drop(open(&path).unwrap());
        drop(open(&path).unwrap()); // nothing to update: no second copy
        let saved = list(&folder(&path));
        assert_eq!(saved.len(), 1);
        let copy = Connection::open(folder(&path).join(&saved[0].name)).unwrap();
        assert_eq!(version(&copy).unwrap(), 1);
    }
}
