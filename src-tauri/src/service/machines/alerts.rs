//! The machines whose jobs are followed to their end. Off until the user
//! switches one on.

use rusqlite::{params, Connection};

use super::{jobs, machines_where, row};
use crate::entity::monitor::MonitorTarget;
use crate::errors::AppResult;

pub fn list(conn: &Connection) -> AppResult<Vec<MonitorTarget>> {
    machines_where(conn, "alerts = 1")
}

pub fn set(conn: &Connection, machine: &MonitorTarget, on: bool) -> AppResult<Vec<MonitorTarget>> {
    let (kind, name) = row(machine);
    conn.execute(
        "UPDATE machines SET alerts = ?3 WHERE kind = ?1 AND name = ?2",
        params![kind, name, on],
    )?;
    if !on {
        jobs::drop_wordless(conn, machine)?;
    }
    list(conn)
}

/// Those with a job still running as far as known: worth reading while no
/// window shows them.
pub fn busy(conn: &Connection) -> AppResult<Vec<MonitorTarget>> {
    machines_where(
        conn,
        "alerts = 1 AND EXISTS (SELECT 1 FROM jobs
           WHERE machine_kind = kind AND machine_name = machines.name AND ended_at IS NULL
             AND followed = 1)",
    )
}
