//! The user's own CSS as a window gets it.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::errors::Said;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OwnCss {
    /// It is on, and nothing is wrong with it.
    pub is_on: bool,
    /// Whole, and without what would load something.
    pub css: Option<String>,
    /// Tells one sheet from another.
    pub stamp: Option<String>,
    /// The line of the first address that was left out.
    pub left_out: Option<u32>,
    #[specta(type = Option<f64>)]
    pub read_at: Option<i64>, // ms
    /// Why it is not used although it was turned on.
    pub trouble: Option<Said>,
    pub folder: String,
}

/// What cannot be seen or used any more with the user's CSS.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
pub enum Hidden {
    Bar,
    Notes,
    Page,
    Settings,
    Sidebar,
}

impl Hidden {
    pub fn key(self) -> &'static str {
        match self {
            Hidden::Bar => "look.css.hides.bar",
            Hidden::Notes => "look.css.hides.notes",
            Hidden::Page => "look.css.hides.page",
            Hidden::Settings => "look.css.hides.settings",
            Hidden::Sidebar => "look.css.hides.sidebar",
        }
    }
}
