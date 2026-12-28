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
use rusqlite::{backup, params, Connection, OpenFlags};
use serde::Serialize;
use specta::Type;

use super::rescue::{part, PARTS};
use super::trouble::{Kind, Trouble};
use super::{check, configure, migrate, version};
use crate::errors::{AppError, AppResult};
use crate::service::timer;

pub(super) const TIME: &str = "%Y-%m-%d_%H%M%S";
const LATE_MS: i64 = 2 * 24 * 3_600_000;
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

/// A file being written, deleted in the end with the files SQLite puts next
/// to it, unless it was renamed. What a crash left is deleted first: an old
/// -wal or -journal would be read into the new file.
pub(super) struct Temporary(PathBuf);

impl Temporary {
    fn new(folder: &Path, name: &str) -> AppResult<Self> {
        let file = Self(folder.join(name));
        file.delete();
        if file.all().iter().any(|p| p.exists()) {
            return Err(AppError::invalid(format!(
                "an old {name} in the backups folder cannot be deleted"
            )));
        }
        Ok(file)
    }

    pub fn path(&self) -> &Path {
        &self.0
    }

    fn all(&self) -> [PathBuf; 4] {
        PARTS.map(|end| part(&self.0, end))
    }

    fn delete(&self) {
        for path in self.all() {
            let _ = fs::remove_file(path);
        }
    }
}

impl Drop for Temporary {
    fn drop(&mut self) {
        self.delete();
    }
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
    // One per kind: the daily copy may be made during a restore.
    let unfinished = Temporary::new(folder, &format!("unfinished_{}.tmp", kind.prefix()))?;
    conn.execute("VACUUM INTO ?1", params![unfinished.0.to_string_lossy()])?;
    let name = format!("{}_{}.db", kind.prefix(), now.format(TIME));
    fs::rename(&unfinished.0, folder.join(&name))
        .map_err(|e| file_error("backup not saved", &e))?;

    // Not the newest by its date if the clock was set back, but never old.
    let old = list(folder)
        .into_iter()
        .filter(|b| b.kind == kind && b.name != name)
        .skip(kind.keep() - 1);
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
    // Never makes the file, and never copies a damaged one: in two weeks the
    // copies of it would have replaced all the good ones.
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    check(&conn)?;
    save(&conn, &folder, BackupKind::Daily, now)?;
    Ok(true)
}

/// Why the daily copies cannot be relied on.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BackupProblem {
    pub reason: Option<String>, // of the last try; None: there was none
    pub newest: Option<i64>,    // daily copy, Unix milliseconds
}

/// None if all is well: the last try did not fail (`failure`), and a daily
/// copy is recent, or EnvForIO has not been running long enough to make one.
pub fn problem(
    folder: &Path,
    failure: Option<String>,
    running_since: DateTime<Local>,
    now: DateTime<Local>,
) -> Option<BackupProblem> {
    let newest = list(folder)
        .into_iter()
        .find(|b| b.kind == BackupKind::Daily)
        .map(|b| b.made_at);
    let since = running_since.timestamp_millis().max(newest.unwrap_or(0));
    let late = now.timestamp_millis() - since > LATE_MS;
    (late || failure.is_some()).then_some(BackupProblem {
        reason: failure,
        newest,
    })
}

/// Puts the copy `name` in place of what `conn` has open, after saving that.
/// The copy is checked and brought up to date on the side first: a damaged
/// one changes nothing. A timer that ran then is stopped at the time of the
/// copy: it would count all the days since.
pub fn restore(
    conn: &mut Connection,
    folder: &Path,
    name: &str,
    now: DateTime<Local>,
) -> AppResult<()> {
    // Only what the list shows: `name` comes from the UI.
    let Some(backup) = list(folder).into_iter().find(|b| b.name == name) else {
        return Err(AppError::invalid("this backup is no longer there"));
    };
    let prepared = prepare(folder, &backup)?;
    save(conn, folder, BackupKind::Restore, now)?;
    backup::Backup::new(&prepared.source, conn)?.run_to_completion(1000, BUSY_WAIT, None)?;
    configure(conn)?;
    Ok(())
}

/// A backup copied to the side, whole and up to date, ready to be used.
pub(super) struct Prepared {
    pub source: Connection, // closed before the file under it is deleted
    side: Temporary,
}

impl Prepared {
    pub fn close(self) -> Temporary {
        drop(self.source);
        self.side
    }
}

pub(super) fn prepare(folder: &Path, backup: &Backup) -> Result<Prepared, Trouble> {
    let made = DateTime::from_timestamp_millis(backup.made_at).unwrap_or_default();
    let side = Temporary::new(folder, "restoring.tmp")?;
    fs::copy(folder.join(&backup.name), &side.0)?;
    let mut source = Connection::open(&side.0)?;
    check(&source)?;
    if version(&source)? == 0 {
        return Err(Trouble::new(Kind::Damaged, "it holds no data of EnvForIO"));
    }
    source.pragma_update(None, "foreign_keys", "ON")?;
    migrate(&mut source)?;
    timer::stop_at(&source, &made.to_rfc3339())?;
    Ok(Prepared { source, side })
}

#[cfg(test)]
pub(super) mod tests {
    use super::super::{open, MIGRATIONS};
    use super::*;
    use crate::entity::job::{JobChange, RunFilter};
    use crate::service::machines::records;
    use chrono::Days;

    /// An empty folder of this test's own, deleted at the end.
    pub struct Folder(pub PathBuf);

    impl Folder {
        pub fn new(test: &str) -> Self {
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
    fn a_failed_or_missing_daily_copy_is_a_problem() {
        let dir = Folder::new("problem");
        let path = dir.0.join("envio.db");
        drop(open(&path).unwrap());
        let folder = folder(&path);
        let check = |why: Option<&str>, since, now| {
            problem(&folder, why.map(Into::into), at(since, 0), at(now, 0))
        };
        assert_eq!(check(None, 0, 1), None); // just installed
        assert_eq!(check(None, 0, 3).unwrap().newest, None);
        daily(&path, at(3, 0)).unwrap();
        assert_eq!(check(None, 0, 5), None);
        assert_eq!(check(None, 9, 9), None); // was closed since
        let newest = Some(at(3, 0).timestamp_millis());
        let late = check(None, 0, 6).unwrap();
        assert_eq!((late.reason, late.newest), (None, newest));
        let failed = check(Some("disk full"), 3, 4).unwrap();
        assert_eq!(
            (failed.reason.as_deref(), failed.newest),
            (Some("disk full"), newest)
        );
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

    #[test]
    fn a_timer_running_then_is_stopped_at_the_backup() {
        let dir = Folder::new("timer");
        let path = dir.0.join("envio.db");
        let mut conn = open(&path).unwrap();
        conn.execute_batch(
            "INSERT INTO tasks (id, title, actual_minutes, created_at, updated_at) VALUES (1, 't', 5, '', '')",
        )
        .unwrap();
        let started = (at(0, 0) - chrono::Duration::minutes(25))
            .to_utc()
            .to_rfc3339();
        conn.execute(
            "INSERT INTO time_entries (task_id, started_at) VALUES (1, ?1)",
            params![started],
        )
        .unwrap();
        daily(&path, at(0, 0)).unwrap();
        restore(
            &mut conn,
            &folder(&path),
            "daily_2026-12-01_090000.db",
            at(5, 0),
        )
        .unwrap();
        let (running, minutes): (i64, i64) = conn
            .query_row(
                "SELECT (SELECT count(*) FROM time_entries WHERE ended_at IS NULL), actual_minutes FROM tasks",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!((running, minutes), (0, 30));
    }

    #[test]
    fn results_come_back_and_a_backup_from_before_them_still_fits() {
        let dir = Folder::new("results");
        let path = dir.0.join("envio.db");
        let mut conn = open(&path).unwrap();
        let copies = folder(&path);
        fs::create_dir_all(&copies).unwrap();
        // Of version 23, when jobs had no results: one ended, one cleared.
        let old = Connection::open(copies.join("daily_2026-12-01_090000.db")).unwrap();
        for sql in &MIGRATIONS[..23] {
            old.execute_batch(sql).unwrap();
        }
        old.execute_batch(
            "PRAGMA user_version = 23;
             INSERT INTO jobs (id, machine_kind, machine_name, pid, name, gpus, started_at,
                               last_seen_at, ended_at, dismissed)
             VALUES (1, 'ssh', 'lab', 7, 'a.py', '0', 0, 90000, 90000, 0),
                    (2, 'ssh', 'lab', 8, 'b.py', '1', 0, 90000, 90000, 1);",
        )
        .unwrap();
        drop(old);

        restore(&mut conn, &copies, "daily_2026-12-01_090000.db", at(1, 0)).unwrap();
        let runs = |conn: &Connection| -> Vec<String> {
            let runs = records::past(conn, &RunFilter::default(), 10).unwrap();
            runs.into_iter().map(|r| r.name + &r.result).collect()
        };
        assert_eq!(runs(&conn), ["b.py", "a.py"]);
        assert_eq!(records::ended(&conn).unwrap().len(), 1);

        records::change(&conn, 1, &JobChange::Result(" helps".into())).unwrap();
        save(&conn, &copies, BackupKind::Daily, at(2, 0)).unwrap();
        records::change(&conn, 1, &JobChange::Result("lost".into())).unwrap();
        restore(&mut conn, &copies, "daily_2026-12-03_090000.db", at(3, 0)).unwrap();
        assert_eq!(runs(&conn), ["b.py", "a.pyhelps"]);
    }

    #[test]
    fn the_copy_just_made_is_kept_after_the_clock_was_set_back() {
        let dir = Folder::new("clock");
        let path = dir.0.join("envio.db");
        drop(open(&path).unwrap());
        for day in 5..19 {
            daily(&path, at(day, 0)).unwrap();
        }
        daily(&path, at(0, 0)).unwrap();
        let kept = list(&folder(&path));
        assert_eq!(kept.len(), 14);
        assert!(kept.iter().any(|b| b.name == "daily_2026-12-01_090000.db"));
    }

    #[test]
    fn leftovers_of_a_crash_do_not_reach_the_next_restore() {
        let dir = Folder::new("leftover");
        let path = dir.0.join("envio.db");
        let mut conn = open(&path).unwrap();
        add_tag(&conn, "old");
        daily(&path, at(0, 0)).unwrap();
        // A copy that a crash left mid-write, with pages for its -wal.
        let backups = folder(&path);
        let side = backups.join("restoring.tmp");
        fs::copy(backups.join("daily_2026-12-01_090000.db"), &side).unwrap();
        let crashed = Connection::open(&side).unwrap();
        crashed.pragma_update(None, "journal_mode", "WAL").unwrap();
        add_tag(&crashed, "stale");
        let wal = backups.join("restoring.tmp-wal");
        let left = fs::read(&wal).unwrap();
        drop(crashed);
        fs::write(&wal, left).unwrap();
        restore(&mut conn, &backups, "daily_2026-12-01_090000.db", at(1, 0)).unwrap();
        assert_eq!(tags(&conn), "old");
        assert!(!wal.exists());
    }
}
