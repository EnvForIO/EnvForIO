//! The request to be told when cards are free: at most one, kept in
//! `settings` as JSON so that it survives a restart. How it ended stays
//! there for a day, for a user who missed the notification.

use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::free_cards::CardWatch;
use crate::entity::card_request::{CardRequest, CardWish, FoundCards};
use crate::entity::monitor::{MachineSample, MonitorTarget};
use crate::errors::{AppError, AppResult};

const KEY: &str = "monitor_card_request";
const DAY_MS: i64 = 24 * 60 * 60 * 1000;
const MOST_CARDS: u32 = 64;
const MOST_MEMORY: u32 = 1024; // GB

fn load(conn: &Connection) -> AppResult<Option<CardRequest>> {
    let saved: Option<String> = conn
        .prepare_cached("SELECT value FROM settings WHERE key = ?1")?
        .query_row(params![KEY], |r| r.get(0))
        .optional()?;
    // One that another version wrote differently is not worth an error.
    Ok(saved.and_then(|json| serde_json::from_str(&json).ok()))
}

fn save(conn: &Connection, request: &CardRequest) -> AppResult<()> {
    let json = serde_json::to_string(request)
        .map_err(|e| AppError::invalid(format!("The request could not be kept: {e}")))?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        params![KEY, json],
    )?;
    Ok(())
}

/// The request, or how it ended within the last day.
pub fn get(conn: &Connection, now: i64) -> AppResult<Option<CardRequest>> {
    Ok(load(conn)?.filter(|request| {
        let over_at = match &request.found {
            Some(found) => found.at,
            None => request.until,
        };
        now - over_at < DAY_MS
    }))
}

/// Waits for `wish` from now on, in the place of any request before. With
/// `already`, cards the user can see to be free, it is over at once.
pub fn ask(
    conn: &Connection,
    wish: CardWish,
    already: Option<FoundCards>,
    now: i64,
) -> AppResult<CardRequest> {
    if !(1..=MOST_CARDS).contains(&wish.count) {
        return Err(AppError::invalid("Ask for 1 to 64 GPUs."));
    }
    if wish
        .memory_gb
        .is_some_and(|gb| !(1..=MOST_MEMORY).contains(&gb))
    {
        return Err(AppError::invalid(
            "Ask for 1 to 1024 GB of memory, or leave it empty.",
        ));
    }
    let request = CardRequest {
        wish,
        until: now + DAY_MS,
        found: already,
        expired: false,
    };
    save(conn, &request)?;
    Ok(request)
}

/// Cancels the request, or puts away how it ended.
pub fn end(conn: &Connection) -> AppResult<()> {
    conn.execute("DELETE FROM settings WHERE key = ?1", params![KEY])?;
    Ok(())
}

/// The servers to look at now; none once nobody waits. Only SSH machines:
/// this PC's own card is not what one waits for.
pub fn servers(conn: &Connection) -> AppResult<Vec<MonitorTarget>> {
    let Some(request) = load(conn)?.filter(CardRequest::is_waiting) else {
        return Ok(Vec::new());
    };
    let mut servers = super::list(conn)?;
    servers.retain(|s| {
        let chosen = &request.wish.servers;
        matches!(s, MonitorTarget::Ssh { .. }) && (chosen.is_empty() || chosen.contains(s))
    });
    Ok(servers)
}

/// A machine was taken off the overview: without a server left, nothing can
/// come of the request.
pub(super) fn forget(conn: &Connection, machine: &MonitorTarget) -> AppResult<()> {
    let Some(mut request) = load(conn)?.filter(CardRequest::is_waiting) else {
        return Ok(());
    };
    if servers(conn)?.is_empty() {
        return end(conn);
    }
    request.wish.servers.retain(|s| s != machine);
    save(conn, &request)
}

/// Takes new readings in. Some when the request is over: found, or expired.
pub fn follow(
    conn: &Connection,
    watch: &mut CardWatch,
    batch: &[MachineSample],
    now: i64,
) -> AppResult<Option<CardRequest>> {
    let Some(mut request) = load(conn)?.filter(CardRequest::is_waiting) else {
        watch.clear();
        return Ok(None);
    };
    let servers = servers(conn)?;
    if now >= request.until {
        request.expired = true;
    } else {
        // Every server's reading is taken in, also after the first that fits.
        for MachineSample { target, sample } in batch {
            if !servers.contains(target) {
                continue;
            }
            let cards = watch.read(target, sample, &request.wish, now);
            if let (Some(cards), None) = (cards, &request.found) {
                request.found = Some(FoundCards {
                    server: target.clone(),
                    cards,
                    at: now,
                });
            }
        }
    }
    if request.is_waiting() {
        return Ok(None);
    }
    watch.clear();
    save(conn, &request)?;
    Ok(Some(request))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::entity::monitor::{GpuSample, Sample};
    use crate::service::machines;

    const MINUTE: i64 = 60_000;

    fn ssh(host: &str) -> MonitorTarget {
        MonitorTarget::Ssh { host: host.into() }
    }

    fn wish(servers: &[&str]) -> CardWish {
        CardWish {
            count: 1,
            memory_gb: None,
            servers: servers.iter().map(|s| ssh(s)).collect(),
        }
    }

    fn free(host: &str, at: i64) -> MachineSample {
        MachineSample {
            target: ssh(host),
            sample: Sample {
                at_ms: at as u64,
                gpus: vec![GpuSample::default()],
                ..Sample::default()
            },
        }
    }

    fn lab() -> Connection {
        let conn = open_in_memory();
        machines::add(&conn, &ssh("a")).unwrap();
        machines::add(&conn, &ssh("b")).unwrap();
        conn
    }

    #[test]
    fn it_tells_once_and_is_over() {
        let conn = lab();
        let mut watch = CardWatch::default();
        ask(&conn, wish(&["b"]), None, 0).unwrap();
        assert_eq!(servers(&conn).unwrap(), [ssh("b")]);

        let mut told = Vec::new();
        for minute in 1..6 {
            let at = minute * MINUTE;
            let batch = [free("a", at), free("b", at)];
            told.extend(follow(&conn, &mut watch, &batch, at).unwrap());
        }
        assert_eq!(told.len(), 1);
        let found = told[0].found.as_ref().unwrap();
        assert_eq!((&found.server, found.at), (&ssh("b"), 3 * MINUTE));
        assert!(servers(&conn).unwrap().is_empty());
        // Kept for who missed it, for a day.
        assert_eq!(get(&conn, 9 * MINUTE).unwrap().as_ref(), Some(&told[0]));
        assert_eq!(get(&conn, 3 * MINUTE + DAY_MS).unwrap(), None);
    }

    #[test]
    fn it_ends_by_itself_after_a_day() {
        let conn = lab();
        let mut watch = CardWatch::default();
        ask(&conn, wish(&[]), None, 0).unwrap();
        assert_eq!(servers(&conn).unwrap(), [ssh("a"), ssh("b")]);
        assert_eq!(follow(&conn, &mut watch, &[], DAY_MS - 1).unwrap(), None);
        let over = follow(&conn, &mut watch, &[], DAY_MS).unwrap().unwrap();
        assert!(over.expired && over.found.is_none());
        assert!(servers(&conn).unwrap().is_empty());
        assert_eq!(follow(&conn, &mut watch, &[], DAY_MS + 1).unwrap(), None);
    }

    #[test]
    fn a_new_wish_takes_the_place_of_the_last() {
        let conn = lab();
        ask(&conn, wish(&["a"]), None, 0).unwrap();
        ask(&conn, wish(&["b"]), None, MINUTE).unwrap();
        let now = get(&conn, MINUTE).unwrap().unwrap();
        assert_eq!((now.wish, now.until), (wish(&["b"]), MINUTE + DAY_MS));
        end(&conn).unwrap();
        assert_eq!(get(&conn, MINUTE).unwrap(), None);
        let none = CardWish {
            count: 0,
            ..wish(&[])
        };
        assert!(ask(&conn, none, None, 0).is_err());
    }

    #[test]
    fn cards_free_already_need_no_wait() {
        let conn = lab();
        let already = FoundCards {
            server: ssh("a"),
            cards: vec![],
            at: 5,
        };
        let request = ask(&conn, wish(&[]), Some(already), 5).unwrap();
        assert!(!request.is_waiting());
        assert!(servers(&conn).unwrap().is_empty());
    }

    #[test]
    fn it_goes_with_its_last_server() {
        let conn = lab();
        ask(&conn, wish(&["a", "b"]), None, 0).unwrap();
        machines::remove(&conn, &ssh("a")).unwrap();
        assert_eq!(get(&conn, 1).unwrap().unwrap().wish, wish(&["b"]));
        machines::remove(&conn, &ssh("b")).unwrap();
        assert_eq!(get(&conn, 1).unwrap(), None);
    }
}
