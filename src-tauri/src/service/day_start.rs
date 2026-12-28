//! The start of My Day: since when there is news, and what it is. When
//! EnvForIO was used is in the `settings` table; the rule for "since" is in
//! `domain::use_times`.
//!
//! News are the runs that ended without an answer and the deadlines that
//! moved. Clearing one here only takes it off My Day.

use chrono::{Local, NaiveDate, TimeZone};
use rusqlite::{params, Connection};
use serde::Serialize;
use specta::Type;

use super::conferences::moved::{self, MovedDeadline};
use super::settings::{get, put};
use crate::domain::day;
use crate::domain::use_times::{used, UseTimes, WEEK};
use crate::errors::AppResult;

const LAST: &str = "last_use";
const BEGAN: &str = "work_began";
const BEFORE: &str = "last_use_before";

/// Times are Unix milliseconds.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DayNews {
    /// The last use before today's work; None: there was none.
    pub since: Option<i64>,
    pub began: i64, // today's work
    /// The runs to answer, the last one first.
    pub run_ids: Vec<i64>,
    pub deadlines: Vec<MovedDeadline>,
}

fn day_of(ms: i64) -> NaiveDate {
    match Local.timestamp_millis_opt(ms).single() {
        Some(at) => day::day_of(at.naive_local(), day::day_start()),
        None => NaiveDate::MIN,
    }
}

fn load(conn: &Connection) -> AppResult<Option<UseTimes>> {
    let time = |key| -> AppResult<Option<i64>> { Ok(get(conn, key)?.and_then(|v| v.parse().ok())) };
    Ok(match (time(LAST)?, time(BEGAN)?) {
        (Some(last), Some(began)) => Some(UseTimes {
            last,
            began,
            before: time(BEFORE)?,
        }),
        _ => None,
    })
}

/// The user did something in the main window.
pub fn note_use(conn: &Connection, now: i64) -> AppResult<()> {
    let times = used(load(conn)?, now, day_of);
    put(conn, LAST, &times.last.to_string())?;
    put(conn, BEGAN, &times.began.to_string())?;
    if let Some(before) = times.before {
        put(conn, BEFORE, &before.to_string())?;
    }
    Ok(())
}

fn times(conn: &Connection, now: i64) -> AppResult<UseTimes> {
    Ok(used(load(conn)?, now, day_of))
}

/// When today's work began: now, if nothing was touched yet.
pub fn began(conn: &Connection) -> AppResult<i64> {
    Ok(times(conn, Local::now().timestamp_millis())?.began)
}

pub fn news(conn: &Connection, now: i64) -> AppResult<DayNews> {
    let times = times(conn, now)?;
    let mut news = DayNews {
        since: times.before,
        began: times.began,
        run_ids: Vec::new(),
        deadlines: Vec::new(),
    };
    let Some(before) = times.before else {
        return Ok(news);
    };
    let from = before.max(now - WEEK);
    let mut stmt = conn.prepare(
        "SELECT id FROM jobs WHERE ended_at >= ?1 AND dismissed = 0 AND off_my_day = 0
          ORDER BY ended_at DESC, id DESC",
    )?;
    let ids = stmt.query_map([from], |r| r.get(0))?;
    news.run_ids = ids.collect::<Result<_, _>>()?;
    news.deadlines = moved::since(conn, from)?;
    Ok(news)
}

/// Takes these off My Day. The runs still wait for an answer in Monitor.
pub fn clear(conn: &mut Connection, run_ids: &[i64], project_ids: &[i64]) -> AppResult<()> {
    let tx = conn.transaction()?;
    for id in run_ids {
        tx.execute("UPDATE jobs SET off_my_day = 1 WHERE id = ?1", params![id])?;
    }
    for id in project_ids {
        moved::dismiss(&tx, *id)?;
    }
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::service::machines::records;

    const HOUR: i64 = 3_600_000;

    fn run(conn: &Connection, id: i64, ended_at: i64) {
        conn.execute(
            "INSERT INTO jobs (id, machine_kind, machine_name, pid, name, gpus, started_at,
                               last_seen_at, ended_at)
             VALUES (?1, 'ssh', 'lab', 1, 'train.py', '0', 0, ?2, ?2)",
            params![id, ended_at],
        )
        .unwrap();
    }

    #[test]
    fn tells_what_ended_since_the_last_use_and_nothing_of_the_first_day() {
        let mut conn = open_in_memory();
        let now = Local::now().timestamp_millis();
        let evening = now - 40 * HOUR; // always another day than now
        run(&conn, 1, evening - HOUR);
        run(&conn, 2, evening + HOUR);
        run(&conn, 3, evening + 2 * HOUR);
        assert_eq!(news(&conn, now).unwrap().since, None);
        assert!(news(&conn, now).unwrap().run_ids.is_empty());

        note_use(&conn, evening).unwrap();
        // Before the first click and after it the same.
        for _ in 0..2 {
            let found = news(&conn, now).unwrap();
            assert_eq!((found.since, found.began), (Some(evening), now));
            assert_eq!(found.run_ids, [3, 2]);
            note_use(&conn, now).unwrap();
        }

        clear(&mut conn, &[3], &[]).unwrap();
        assert_eq!(news(&conn, now).unwrap().run_ids, [2]);
        assert_eq!(records::ended(&conn).unwrap().len(), 3); // all still in Monitor
    }

    #[test]
    fn after_a_long_time_away_only_the_last_week() {
        let conn = open_in_memory();
        let now = Local::now().timestamp_millis();
        note_use(&conn, now - 4 * WEEK).unwrap();
        run(&conn, 1, now - WEEK - HOUR);
        run(&conn, 2, now - WEEK + HOUR);
        assert_eq!(news(&conn, now).unwrap().run_ids, [2]);
    }
}
