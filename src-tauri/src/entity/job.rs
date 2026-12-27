//! A GPU job of the user's that has ended.

use serde::Serialize;
use specta::Type;

use super::monitor::MonitorTarget;

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EndedJob {
    pub id: i64,
    pub target: MonitorTarget,
    pub name: String,
    pub gpus: Vec<u32>,
    pub started_at: i64, // Unix milliseconds, as the others
    /// It ended after this and before `ended_at`: far apart when nothing
    /// could read the machine in between (EnvForIO closed, no network).
    pub last_seen_at: i64,
    pub ended_at: i64,
}
