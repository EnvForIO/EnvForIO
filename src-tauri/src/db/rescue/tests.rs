//! Rescue against really damaged files.

use super::*;
use crate::db::backup::{daily, tests::Folder, BackupKind};
use crate::db::{open, version, MIGRATIONS};
use chrono::{Days, TimeZone};
use rusqlite::Connection;

fn at(day: u64) -> DateTime<Local> {
    Local.with_ymd_and_hms(2026, 12, 1, 9, 0, 0).unwrap() + Days::new(day)
}

fn tags(conn: &Connection) -> i64 {
    conn.query_row("SELECT count(*) FROM tags", [], |r| r.get(0))
        .unwrap()
}

fn add_tags(conn: &Connection, n: usize, name: &str) {
    for i in 0..n {
        let name = format!("{name} {i} {}", "x".repeat(200));
        conn.execute("INSERT INTO tags (name) VALUES (?1)", [name])
            .unwrap();
    }
}

/// A closed database with 300 tags, and a backup of when it had 200.
fn used(test: &str) -> (Folder, PathBuf) {
    let dir = Folder::new(test);
    let path = dir.0.join("envio.db");
    let conn = open(&path).unwrap();
    add_tags(&conn, 200, "old");
    daily(&path, at(0)).unwrap();
    add_tags(&conn, 100, "new");
    drop(conn);
    (dir, path)
}

fn kind(path: &Path) -> Kind {
    open(path).unwrap_err().kind
}

fn overwrite(path: &Path, from: usize, len: usize) {
    let mut bytes = fs::read(path).unwrap();
    let mut x = 7u32;
    for b in &mut bytes[from..from + len] {
        x = x.wrapping_mul(1_103_515_245).wrapping_add(12_345);
        *b = (x >> 16) as u8;
    }
    fs::write(path, bytes).unwrap();
}

fn newest(path: &Path) -> Backup {
    match newest_usable(&backup::folder(path)) {
        Usable::Newest(backup) => backup,
        other => panic!("{other:?}"),
    }
}

#[test]
fn a_damaged_file_is_replaced_by_the_backup_and_kept() {
    type Damage = fn(&Path);
    let damages: [(&str, Damage); 5] = [
        ("cut", |p| {
            let bytes = fs::read(p).unwrap();
            fs::write(p, &bytes[..bytes.len() / 2]).unwrap();
        }),
        ("cut-odd", |p| {
            let bytes = fs::read(p).unwrap();
            fs::write(p, &bytes[..5000]).unwrap();
        }),
        ("header", |p| overwrite(p, 0, 100)),
        ("middle", |p| {
            let len = fs::metadata(p).unwrap().len() as usize;
            overwrite(p, len / 2 / 4096 * 4096, 12_288);
        }),
        ("empty", |p| fs::write(p, "").unwrap()),
    ];
    for (name, damage) in damages {
        let (_dir, path) = used(name);
        damage(&path);
        let bytes = fs::read(&path).unwrap();
        assert_eq!(kind(&path), Kind::Damaged, "{name}");
        assert_eq!(
            fs::read(&path).unwrap(),
            bytes,
            "{name}: opening wrote to it"
        );
        assert!(daily(&path, at(1)).is_err(), "{name}: backed up");

        let rescued = restore(&path, &newest(&path), at(2)).unwrap();
        assert_eq!(rescued.backup_of, Some(at(0).timestamp_millis()));
        let kept = PathBuf::from(rescued.kept.unwrap());
        assert!(kept.ends_with("envio_old_2026-12-03_090000.db"));
        assert_eq!(fs::read(&kept).unwrap(), bytes, "{name}");
        let conn = open(&path).unwrap();
        assert_eq!(tags(&conn), 200, "{name}");
        // Pruning leaves the kept file alone.
        for day in 3..25 {
            daily(&path, at(day)).unwrap();
        }
        assert!(kept.exists());
    }
}

#[test]
fn a_leftover_wal_of_another_file_goes_aside_too() {
    let (_dir, path) = used("wal");
    let (_other, other) = used("wal-other");
    let conn = open(&other).unwrap();
    add_tags(&conn, 400, "other");
    drop(conn);
    let conn = open(&other).unwrap(); // from here on a -wal of its own
    conn.execute_batch("DELETE FROM tags WHERE id % 3 = 0")
        .unwrap();
    let bytes = fs::read(&path).unwrap();
    fs::copy(part(&other, "-wal"), part(&path, "-wal")).unwrap();
    drop(conn);
    assert_eq!(kind(&path), Kind::Damaged);
    assert_eq!(
        fs::read(&path).unwrap(),
        bytes,
        "the -wal was written into it"
    );
    let kept = restore(&path, &newest(&path), at(2)).unwrap().kept.unwrap();
    assert!(part(Path::new(&kept), "-wal").exists());
    assert_eq!(tags(&open(&path).unwrap()), 200);
}

#[test]
fn a_wal_that_breaks_the_file_is_not_written_into_it() {
    let (_dir, path) = used("own-wal");
    let conn = open(&path).unwrap();
    conn.pragma_update(None, "wal_autocheckpoint", 0).unwrap();
    // A page of the wal that is whole as far as the wal goes, but wrong.
    conn.execute_batch(
        "PRAGMA writable_schema = ON;
         UPDATE sqlite_master SET rootpage = 99999 WHERE name = 'tags';",
    )
    .unwrap();
    let wal = fs::read(part(&path, "-wal")).unwrap();
    let main = fs::read(&path).unwrap();
    drop(conn);
    fs::write(&path, &main).unwrap();
    fs::write(part(&path, "-wal"), &wal).unwrap();
    let _ = fs::remove_file(part(&path, "-shm"));

    assert!(open(&path).unwrap_err().is_lost());
    assert_eq!(fs::read(&path).unwrap(), main);
    let kept = restore(&path, &newest(&path), at(2)).unwrap().kept.unwrap();
    assert_eq!(fs::read(part(Path::new(&kept), "-wal")).unwrap(), wal);
    assert_eq!(tags(&open(&path).unwrap()), 200);
}

#[test]
fn a_newer_locked_or_read_only_file_is_not_called_damaged() {
    let (_dir, path) = used("states");
    let conn = open(&path).unwrap();
    conn.execute_batch("BEGIN EXCLUSIVE").unwrap();
    assert_eq!(kind(&path), Kind::Locked);
    conn.execute_batch("ROLLBACK").unwrap();
    let newer = MIGRATIONS.len() as i64 + 1;
    conn.pragma_update(None, "user_version", newer).unwrap();
    drop(conn);
    assert_eq!(kind(&path), Kind::Newer);
    let conn = Connection::open(&path).unwrap();
    assert_eq!(version(&conn).unwrap(), MIGRATIONS.len() + 1); // left as it was
    conn.pragma_update(None, "user_version", newer - 1).unwrap();
    drop(conn);

    let mut access = fs::metadata(&path).unwrap().permissions();
    access.set_readonly(true);
    fs::set_permissions(&path, access.clone()).unwrap();
    assert_eq!(kind(&path), Kind::NotAllowed);
    #[allow(clippy::permissions_set_readonly_false)] // a file of this test's own
    access.set_readonly(false);
    fs::set_permissions(&path, access).unwrap();
    assert_eq!(tags(&open(&path).unwrap()), 300);
}

#[test]
fn a_failed_update_is_a_case_for_the_backup() {
    let (_dir, path) = used("migration");
    let conn = open(&path).unwrap();
    conn.pragma_update(None, "user_version", 0).unwrap(); // its tables are there already
    drop(conn);
    assert_eq!(kind(&path), Kind::Failed);
    restore(&path, &newest(&path), at(2)).unwrap();
    assert_eq!(tags(&open(&path).unwrap()), 200);
}

#[test]
fn bad_backups_are_passed_over_and_none_is_not_made_up() {
    let (_dir, path) = used("backups");
    let folder = backup::folder(&path);
    let conn = open(&path).unwrap();
    backup::save(&conn, &folder, BackupKind::Restore, at(1)).unwrap();
    drop(conn);
    overwrite(&folder.join("restore_2026-12-02_090000.db"), 0, 8192);
    fs::write(folder.join("daily_2026-12-03_090000.db"), "").unwrap();
    assert_eq!(newest(&path).name, "daily_2026-12-01_090000.db");
    fs::write(folder.join("daily_2026-12-01_090000.db"), "x").unwrap();
    assert_eq!(newest_usable(&folder), Usable::None);

    // Then only an empty one is left, and the old file stays.
    fs::write(&path, "damaged").unwrap();
    assert_eq!(kind(&path), Kind::Damaged);
    let rescued = start_empty(&path, at(2)).unwrap();
    assert_eq!(rescued.backup_of, None);
    assert_eq!(fs::read(rescued.kept.unwrap()).unwrap(), b"damaged");
    assert_eq!(tags(&open(&path).unwrap()), 0);
}

#[test]
fn a_missing_file_with_backups_is_not_replaced_silently() {
    let (_dir, path) = used("missing");
    fs::remove_file(&path).unwrap();
    assert_eq!(kind(&path), Kind::Missing);
    assert!(!path.exists());
    let rescued = restore(&path, &newest(&path), at(2)).unwrap();
    assert_eq!(rescued.kept, None);
    assert_eq!(tags(&open(&path).unwrap()), 200);
}

#[test]
fn nothing_moves_when_a_step_fails() {
    let (_dir, path) = used("undo");
    let backup = newest(&path);
    fs::write(&path, "damaged").unwrap();
    fs::write(part(&path, "-wal"), "wal").unwrap();
    // The name for the old file is taken: it gets another.
    let taken = path.with_file_name("envio_old_2026-12-03_090000.db");
    fs::write(&taken, "earlier").unwrap();
    let kept = restore(&path, &backup, at(2)).unwrap().kept.unwrap();
    assert!(kept.ends_with("envio_old_2026-12-03_090000_2.db"));
    assert_eq!(fs::read(&taken).unwrap(), b"earlier");

    fs::write(&path, "damaged").unwrap();
    fs::remove_file(backup::folder(&path).join(&backup.name)).unwrap();
    assert!(restore(&path, &backup, at(3)).is_err());
    assert_eq!(fs::read(&path).unwrap(), b"damaged");
    let moved = set_aside(&path, at(4)).unwrap();
    assert!(!path.exists());
    moved.undo();
    assert_eq!(fs::read(&path).unwrap(), b"damaged");
}

#[test]
fn a_file_that_lost_its_wal_is_not_filled_with_an_empty_database() {
    let (_dir, path) = used("lost-wal");
    fs::remove_file(&path).unwrap();
    // Until SQLite moves the -wal into it, the file is one page of nothing.
    let conn = Connection::open(&path).unwrap();
    conn.pragma_update(None, "journal_mode", "WAL").unwrap();
    drop(conn);
    assert!(fs::metadata(&path).unwrap().len() > 0);
    assert_eq!(kind(&path), Kind::Damaged);
    // Without backups it is a first start that was cut short.
    fs::remove_dir_all(backup::folder(&path)).unwrap();
    assert_eq!(tags(&open(&path).unwrap()), 0);
}
