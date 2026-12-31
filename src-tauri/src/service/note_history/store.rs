//! Reading and writing the versions, on an open connection.

use std::collections::{HashMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension};

use super::file::{pack, unpack};
use super::recorder::{Found, Job, What};
use crate::domain::notes::compare::{summary, Summary};
use crate::domain::notes::expiry::expired;
use crate::domain::notes::is_within;
use crate::domain::notes::text::version;
use crate::entity::note_history::{DeletedNote, NoteVersion, VersionBy};

type Done<T> = rusqlite::Result<T>;

/// Most that all texts may take, bytes on the disk.
pub const MOST: i64 = 200_000_000;
/// A file that is gone and one that comes with the same text within this
/// time are one that was renamed by another program: a cloud drive can take
/// a while between the two.
const RENAMED_WITHIN: i64 = 600_000; // ms

/// Names a text. SQLite has no unsigned numbers.
fn hash(text: &str) -> i64 {
    version(text.as_bytes()).cast_signed()
}

fn by_name(by: VersionBy) -> &'static str {
    match by {
        VersionBy::First => "first",
        VersionBy::EnvForIO => "envforio",
        VersionBy::OtherProgram => "other",
        VersionBy::Both => "both",
        VersionBy::WhileClosed => "closed",
        VersionBy::WhileOff => "off",
        VersionBy::BeforeRestore => "before-restore",
    }
}

fn by_of(name: &str) -> VersionBy {
    match name {
        "envforio" => VersionBy::EnvForIO,
        "other" => VersionBy::OtherProgram,
        "both" => VersionBy::Both,
        "closed" => VersionBy::WhileClosed,
        "off" => VersionBy::WhileOff,
        "before-restore" => VersionBy::BeforeRestore,
        _ => VersionBy::First,
    }
}

struct Newest {
    id: i64,
    at: i64,
    hash: i64,
}

fn newest(conn: &Connection, note: i64) -> Done<Option<Newest>> {
    conn.prepare_cached(
        "SELECT id, at, hash FROM versions WHERE note = ?1 ORDER BY id DESC LIMIT 1",
    )?
    .query_row([note], |r| {
        Ok(Newest {
            id: r.get(0)?,
            at: r.get(1)?,
            hash: r.get(2)?,
        })
    })
    .optional()
}

/// The note at `path` now, if it has a history.
pub fn note_at(conn: &Connection, root: &str, path: &str) -> Done<Option<i64>> {
    conn.prepare_cached("SELECT id FROM notes WHERE root = ?1 AND path = ?2 AND gone_at IS NULL")?
        .query_row([root, path], |r| r.get(0))
        .optional()
}

/// Where a note is, if it is not gone.
pub fn path_of(conn: &Connection, root: &str, note: i64) -> Done<Option<String>> {
    conn.query_row(
        "SELECT path FROM notes WHERE id = ?1 AND root = ?2 AND gone_at IS NULL",
        params![note, root],
        |r| r.get(0),
    )
    .optional()
}

pub fn text(conn: &Connection, id: i64) -> Done<Option<String>> {
    let packed: Option<Vec<u8>> = conn
        .prepare_cached("SELECT text FROM versions WHERE id = ?1")?
        .query_row([id], |r| r.get(0))
        .optional()?;
    let unpacked = packed.map(|packed| unpack(&packed)).transpose();
    unpacked.map_err(|e| {
        rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Blob, Box::new(e))
    })
}

/// The version of the same note before this one.
pub fn before(conn: &Connection, id: i64) -> Done<Option<i64>> {
    conn.query_row(
        "SELECT max(o.id) FROM versions v JOIN versions o ON o.note = v.note AND o.id < v.id
          WHERE v.id = ?1",
        [id],
        |r| r.get(0),
    )
}

// ---------------------------------------------------------------------------
// Writing

/// Does the jobs in order, all or none of them. `has_limit`: old versions may
/// go when all together take too much.
pub fn apply(conn: &Connection, jobs: &[Job], has_limit: bool) -> Done<()> {
    let tx = conn.unchecked_transaction()?;
    for Job { root, what, adds } in jobs {
        match what {
            What::Version { path, body, .. } if !adds => {
                has_now(&tx, root, path, &body.text)?;
            }
            What::Version { path, body, at, by } => {
                add(&tx, root, path, &body.text, *at, *by)?;
                // What is kept before a restore comes from the window, which
                // knows no form.
                if *by != VersionBy::BeforeRestore {
                    set_form(&tx, root, path, &body.form)?;
                }
            }
            What::Saved { path, body, at } => {
                tx.prepare_cached("INSERT OR REPLACE INTO saved VALUES (?1, ?2, ?3, ?4)")?
                    .execute(params![root, path, hash(&body.text), at])?;
            }
            What::Moved { from, to } => moved(&tx, root, from, to)?,
            What::Gone { path, at } => gone(&tx, root, path, *at)?,
            What::Came {
                path,
                body,
                written,
                at,
                by,
            } => {
                let by = adds.then_some(*by);
                came(&tx, root, path, &body.text, (*written, *at), by)?;
                set_form(&tx, root, path, &body.form)?;
            }
            What::Opened { notes, at, by } => {
                opened(&tx, root, notes, *at, adds.then_some(*by))?;
            }
        }
    }
    if has_limit {
        make_room(&tx, MOST)?;
    }
    tx.commit()
}

/// The note has a text that no version has, and none will.
fn has_now(conn: &Connection, root: &str, path: &str, text: &str) -> Done<()> {
    conn.prepare_cached(
        "UPDATE notes SET now = ?3 WHERE root = ?1 AND path = ?2 AND gone_at IS NULL",
    )?
    .execute(params![root, path, hash(text)])?;
    Ok(())
}

/// Adds a version, unless the newest one has the same text. Returns the note.
pub fn add(
    conn: &Connection,
    root: &str,
    path: &str,
    text: &str,
    at: i64,
    by: VersionBy,
) -> Done<Option<i64>> {
    conn.prepare_cached("DELETE FROM saved WHERE root = ?1 AND path = ?2")?
        .execute([root, path])?;
    let known = note_at(conn, root, path)?;
    conn.prepare_cached("UPDATE notes SET now = NULL WHERE id = ?1 AND now IS NOT NULL")?
        .execute([known])?;
    let last = match known {
        Some(note) => newest(conn, note)?,
        None => None,
    };
    let hash = hash(text);
    // Nothing is lost with an empty note that was never more.
    if last
        .as_ref()
        .map_or(text.trim().is_empty(), |last| last.hash == hash)
    {
        return Ok(known);
    }
    let note = match known {
        Some(note) => note,
        None => {
            conn.prepare_cached("INSERT INTO notes (root, path) VALUES (?1, ?2)")?
                .execute([root, path])?;
            conn.last_insert_rowid()
        }
    };
    let changes = match &last {
        Some(last) => summary_of(conn, last.id, text)?,
        None => None,
    };
    let packed = pack(text);
    conn.prepare_cached(
        "INSERT INTO versions (note, at, by, hash, size, text, before, summary)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
    )?
    .execute(params![
        note,
        last.as_ref().map_or(at, |last| at.max(last.at)),
        by_name(by),
        hash,
        packed.len() as i64,
        packed,
        last.map(|last| last.id),
        changes,
    ])?;
    Ok(Some(note))
}

/// Of the note at `path`, if it has a history.
fn set_form(conn: &Connection, root: &str, path: &str, form: &str) -> Done<()> {
    conn.prepare_cached(
        "UPDATE notes SET form = ?3
          WHERE root = ?1 AND path = ?2 AND gone_at IS NULL AND form <> ?3",
    )?
    .execute([root, path, form])?;
    Ok(())
}

/// What `now` changes in the version `old`, as JSON.
fn summary_of(conn: &Connection, old: i64, now: &str) -> Done<Option<String>> {
    let Some(old) = text(conn, old)? else {
        return Ok(None);
    };
    Ok(serde_json::to_string(&summary(&old, now)).ok())
}

fn paths(conn: &Connection, root: &str) -> Done<Vec<(i64, String)>> {
    conn.prepare_cached("SELECT id, path FROM notes WHERE root = ?1 AND gone_at IS NULL")?
        .query_map([root], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect()
}

fn moved(conn: &Connection, root: &str, from: &str, to: &str) -> Done<()> {
    let moving: Vec<_> = paths(conn, root)?
        .into_iter()
        .filter(|(_, path)| is_within(path, from))
        .collect();
    let mut stmt = conn.prepare_cached("UPDATE notes SET path = ?2 WHERE id = ?1")?;
    // First out of the way: in a change of case, or of a/a to a, one can go
    // where another still is.
    for (id, path) in &moving {
        stmt.execute(params![id, format!("/{path}")])?;
    }
    for (id, path) in &moving {
        stmt.execute(params![id, format!("{to}{}", &path[from.len()..])])?;
    }
    let saved: Vec<String> = conn
        .prepare_cached("SELECT path FROM saved WHERE root = ?1")?
        .query_map([root], |r| r.get(0))?
        .collect::<Done<_>>()?;
    for path in saved.iter().filter(|path| is_within(path, from)) {
        let now = format!("{to}{}", &path[from.len()..]);
        conn.execute(
            "UPDATE OR REPLACE saved SET path = ?3 WHERE root = ?1 AND path = ?2",
            [root, path, &now],
        )?;
    }
    Ok(())
}

fn gone(conn: &Connection, root: &str, path: &str, at: i64) -> Done<()> {
    conn.prepare_cached(
        "UPDATE notes SET gone_at = ?3 WHERE root = ?1 AND path = ?2 AND gone_at IS NULL",
    )?
    .execute(params![root, path, at])?;
    conn.execute(
        "DELETE FROM saved WHERE root = ?1 AND path = ?2",
        [root, path],
    )?;
    Ok(())
}

/// When EnvForIO wrote `text` to a note, if it was the last to write there and
/// was ended before that became a version.
fn saved_at(conn: &Connection, root: &str, path: &str, text: &str) -> Done<Option<i64>> {
    conn.prepare_cached("SELECT at FROM saved WHERE root = ?1 AND path = ?2 AND hash = ?3")?
        .query_row(params![root, path, hash(text)], |r| r.get(0))
        .optional()
}

/// A note that was not there before. If one is gone that had this text, or
/// this path, it is that one: a rename by another program, or a file that
/// Git took away and brought back. Two times: when it was written, and now.
/// Without `by` it is only found again, and its text is not kept.
fn came(
    conn: &Connection,
    root: &str,
    path: &str,
    text: &str,
    (written, now): (i64, i64),
    by: Option<VersionBy>,
) -> Done<()> {
    if text.trim().is_empty() || note_at(conn, root, path)?.is_some() {
        return Ok(());
    }
    let it: Option<i64> = conn
        .prepare_cached(
            "SELECT n.id, n.path = ?2 AS is_here,
                    coalesce(n.now, (SELECT v.hash FROM versions v WHERE v.note = n.id
                      ORDER BY v.id DESC LIMIT 1)) = ?3 AS is_same
               FROM notes n
              WHERE n.root = ?1 AND n.gone_at IS NOT NULL
                AND (is_here OR (is_same AND n.gone_at >= ?4))
              ORDER BY is_same DESC, is_here DESC, n.gone_at DESC LIMIT 1",
        )?
        .query_row(params![root, path, hash(text), now - RENAMED_WITHIN], |r| {
            r.get(0)
        })
        .optional()?;
    if let Some(note) = it {
        conn.execute(
            "UPDATE notes SET path = ?2, gone_at = NULL WHERE id = ?1",
            params![note, path],
        )?;
        match by {
            Some(by) => {
                add(conn, root, path, text, written, by)?;
            }
            None => has_now(conn, root, path, text)?,
        }
    }
    Ok(())
}

/// All notes of a folder, after a time nobody watched: finds out which are
/// gone or have another name, and keeps what has changed as `by`, if any.
fn opened(
    conn: &Connection,
    root: &str,
    notes: &[Found],
    now: i64,
    by: Option<VersionBy>,
) -> Done<()> {
    let there: HashSet<&str> = notes.iter().map(|note| note.path.as_str()).collect();
    let known = paths(conn, root)?;
    for (_, path) in &known {
        if !there.contains(path.as_str()) {
            gone(conn, root, path, now)?;
        }
    }
    let known: HashSet<&str> = known.iter().map(|(_, path)| path.as_str()).collect();
    let any_gone: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM notes WHERE root = ?1 AND gone_at IS NOT NULL)",
        [root],
        |r| r.get(0),
    )?;
    for Found {
        path,
        body,
        modified: written,
    } in notes
    {
        let Some(body) = body else { continue };
        if known.contains(path.as_str()) {
            let Some(by) = by else {
                has_now(conn, root, path, &body.text)?;
                continue;
            };
            let (at, by) = match saved_at(conn, root, path, &body.text)? {
                Some(at) => (at, VersionBy::EnvForIO),
                None => (*written, by),
            };
            add(conn, root, path, &body.text, at, by)?;
        } else if any_gone {
            came(conn, root, path, &body.text, (*written, now), by)?;
        }
        set_form(conn, root, path, &body.form)?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// What to keep

/// When a note was deleted, if it was, and its versions: id and time.
type Dated = (Option<i64>, Vec<(i64, i64)>);

/// The versions that `tidy` deletes.
pub fn too_old(conn: &Connection, now: i64) -> Done<Vec<i64>> {
    let mut all: HashMap<i64, Dated> = HashMap::new();
    let mut stmt = conn.prepare(
        "SELECT v.note, n.gone_at, v.id, v.at FROM versions v JOIN notes n ON n.id = v.note
          ORDER BY v.id",
    )?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let (_, versions) = all.entry(row.get(0)?).or_insert((row.get(1)?, Vec::new()));
        versions.push((row.get(2)?, row.get(3)?));
    }
    let old = all.values();
    Ok(old
        .flat_map(|(gone, versions)| expired(versions, *gone, now))
        .collect())
}

/// Deletes what is too old, and notes that have nothing left.
pub fn tidy(conn: &Connection, now: i64) -> Done<()> {
    let tx = conn.unchecked_transaction()?;
    for id in too_old(&tx, now)? {
        tx.execute("DELETE FROM versions WHERE id = ?1", [id])?;
    }
    tx.execute(
        "DELETE FROM notes WHERE id NOT IN (SELECT note FROM versions)",
        [],
    )?;
    make_room(&tx, MOST)?;
    tx.commit()
}

/// While all take more than `most`, the note that takes the most loses its
/// oldest version, so one large note cannot push out all the others. The
/// newest of a note stays as long as there is anything else.
pub fn make_room(conn: &Connection, most: i64) -> Done<()> {
    let total = |conn: &Connection| -> Done<i64> {
        conn.query_row("SELECT coalesce(sum(size), 0) FROM versions", [], |r| {
            r.get(0)
        })
    };
    let mut over = total(conn)? - most;
    while over > 0 {
        let largest: Option<i64> = conn
            .query_row(
                "SELECT note FROM versions GROUP BY note
                  ORDER BY count(*) > 1 DESC, sum(size) DESC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .optional()?;
        let Some(note) = largest else { break };
        over -= conn.query_row(
            "DELETE FROM versions WHERE id = (SELECT min(id) FROM versions WHERE note = ?1)
             RETURNING size",
            [note],
            |r| r.get::<_, i64>(0),
        )?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Reading

/// The newest first. A summary that compares with a version deleted since is
/// made anew.
pub fn list(conn: &Connection, note: i64) -> Done<Vec<NoteVersion>> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, at, by, before, summary, lag(id) OVER (ORDER BY id) FROM versions
          WHERE note = ?1 ORDER BY id DESC",
    )?;
    let rows: Vec<(NoteVersion, Option<i64>, Option<i64>)> = stmt
        .query_map([note], |r| {
            let summary: Option<String> = r.get(4)?;
            let version = NoteVersion {
                id: r.get(0)?,
                at: r.get(1)?,
                by: by_of(&r.get::<_, String>(2)?),
                summary: summary.and_then(|json| serde_json::from_str(&json).ok()),
            };
            Ok((version, r.get(3)?, r.get(5)?))
        })?
        .collect::<Done<_>>()?;
    let mut versions = Vec::with_capacity(rows.len());
    for (mut version, compared, before) in rows {
        if compared != before {
            let changes = match (before, text(conn, version.id)?) {
                (Some(before), Some(now)) => summary_of(conn, before, &now)?,
                _ => None,
            };
            conn.execute(
                "UPDATE versions SET before = ?2, summary = ?3 WHERE id = ?1",
                params![version.id, before, changes],
            )?;
            version.summary = changes.and_then(|json| serde_json::from_str(&json).ok());
        }
        versions.push(version);
    }
    Ok(versions)
}

/// What `now` changes in the newest version, and the newest one that has
/// just this text.
pub fn compare_now(conn: &Connection, note: i64, now: &str) -> Done<(Summary, Option<i64>)> {
    let same: Option<i64> = conn.query_row(
        "SELECT max(id) FROM versions WHERE note = ?1 AND hash = ?2",
        params![note, hash(now)],
        |r| r.get(0),
    )?;
    let Some(last) = newest(conn, note)? else {
        return Ok((Summary::default(), None));
    };
    if last.hash == hash(now) {
        return Ok((Summary::default(), same));
    }
    let last = text(conn, last.id)?.unwrap_or_default();
    Ok((summary(&last, now), same))
}

/// Those that can be brought back, the last deleted first.
pub fn deleted(conn: &Connection, root: &str) -> Done<Vec<DeletedNote>> {
    conn.prepare(
        "SELECT id, path, gone_at FROM notes WHERE root = ?1 AND gone_at IS NOT NULL
            AND EXISTS (SELECT 1 FROM versions WHERE note = notes.id)
          ORDER BY gone_at DESC, path",
    )?
    .query_map([root], |r| {
        Ok(DeletedNote {
            id: r.get(0)?,
            path: r.get(1)?,
            deleted_at: r.get(2)?,
        })
    })?
    .collect()
}

/// What it takes to make a deleted note again.
pub struct Last {
    pub path: String,
    pub text: String,
    pub form: String, // see `text::form`
}

pub fn last(conn: &Connection, root: &str, note: i64) -> Done<Option<Last>> {
    let known: Option<(String, String)> = conn
        .query_row(
            "SELECT path, form FROM notes WHERE id = ?1 AND root = ?2 AND gone_at IS NOT NULL",
            params![note, root],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let last = newest(conn, note)?;
    let last = last.map(|last| text(conn, last.id)).transpose()?;
    Ok(known
        .zip(last.flatten())
        .map(|((path, form), text)| Last { path, text, form }))
}

/// How many versions, of how many notes.
pub fn count(conn: &Connection) -> Done<(u32, u32)> {
    conn.query_row(
        "SELECT count(*), count(DISTINCT note) FROM versions",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
}
