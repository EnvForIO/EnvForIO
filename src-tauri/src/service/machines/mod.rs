//! The machines on the monitor's overview: listed in the order they were
//! added, added and removed by hand. A machine is a `MonitorTarget`,
//! stored as its kind and name.

pub mod alerts;
pub mod card_request;
pub mod earlier;
pub mod jobs;
pub mod me;
pub mod records;

use rusqlite::{params, Connection};

use crate::entity::monitor::MonitorTarget;
use crate::errors::AppResult;

fn row(target: &MonitorTarget) -> (&'static str, &str) {
    match target {
        MonitorTarget::Local => ("local", ""),
        MonitorTarget::Wsl { distro } => ("wsl", distro),
        MonitorTarget::Ssh { host } => ("ssh", host),
    }
}

/// How the user calls it; "" for this PC.
pub fn name(target: &MonitorTarget) -> &str {
    row(target).1
}

fn target(kind: &str, name: String) -> Option<MonitorTarget> {
    match kind {
        "local" => Some(MonitorTarget::Local),
        "wsl" => Some(MonitorTarget::Wsl { distro: name }),
        "ssh" => Some(MonitorTarget::Ssh { host: name }),
        _ => None,
    }
}

pub fn list(conn: &Connection) -> AppResult<Vec<MonitorTarget>> {
    machines_where(conn, "true")
}

fn machines_where(conn: &Connection, condition: &str) -> AppResult<Vec<MonitorTarget>> {
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT kind, name FROM machines WHERE {condition} ORDER BY sort_order, id"
    ))?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    let mut machines = Vec::new();
    for row in rows {
        let (kind, name) = row?;
        machines.extend(target(&kind, name));
    }
    Ok(machines)
}

/// Add at the end; adding one already there changes nothing.
pub fn add(conn: &Connection, machine: &MonitorTarget) -> AppResult<Vec<MonitorTarget>> {
    let (kind, name) = row(machine);
    conn.execute(
        "INSERT INTO machines (kind, name, sort_order)
         VALUES (?1, ?2, (SELECT coalesce(max(sort_order), 0) + 1 FROM machines))
         ON CONFLICT (kind, name) DO NOTHING",
        params![kind, name.trim()],
    )?;
    list(conn)
}

pub fn remove(conn: &Connection, machine: &MonitorTarget) -> AppResult<Vec<MonitorTarget>> {
    let (kind, name) = row(machine);
    conn.execute(
        "DELETE FROM machines WHERE kind = ?1 AND name = ?2",
        params![kind, name],
    )?;
    jobs::forget(conn, machine)?;
    card_request::forget(conn, machine)?;
    list(conn)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    #[test]
    fn this_pc_comes_first_then_machines_in_the_order_added() {
        let conn = open_in_memory();
        assert_eq!(list(&conn).unwrap(), vec![MonitorTarget::Local]);

        let gpu1 = MonitorTarget::Ssh {
            host: "gpu1".into(),
        };
        let wsl = MonitorTarget::Wsl {
            distro: "Ubuntu-24.04".into(),
        };
        add(&conn, &gpu1).unwrap();
        add(&conn, &wsl).unwrap();
        let again = add(&conn, &gpu1).unwrap();
        assert_eq!(again, vec![MonitorTarget::Local, gpu1.clone(), wsl.clone()]);

        assert_eq!(
            remove(&conn, &MonitorTarget::Local).unwrap(),
            vec![gpu1, wsl]
        );
    }
}
