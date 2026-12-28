//! The one request to be told when cards are free: what is wished for, and
//! what came of it.

use serde::{Deserialize, Serialize};
use specta::Type;

use super::monitor::MonitorTarget;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CardWish {
    pub count: u32,                  // together on one server
    pub memory_gb: Option<u32>,      // free on each; None: any
    pub servers: Vec<MonitorTarget>, // SSH machines; empty: any, also ones added later
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FreeCard {
    pub index: u32,
    pub name: String,
    pub memory_free: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundCards {
    pub server: MonitorTarget,
    pub cards: Vec<FreeCard>, // every one that fits, at least as many as wished for
    pub at: i64,              // Unix ms
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CardRequest {
    pub wish: CardWish,
    pub until: i64, // Unix ms; not looked at after that
    /// The request is over with it.
    pub found: Option<FoundCards>,
    /// Over without: `until` has passed.
    pub expired: bool,
}

impl CardRequest {
    pub fn is_waiting(&self) -> bool {
        self.found.is_none() && !self.expired
    }
}
