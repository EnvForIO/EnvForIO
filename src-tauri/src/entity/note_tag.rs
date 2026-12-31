//! The tags and properties in use in the notes.

use serde::Serialize;
use specta::Type;

use crate::domain::notes::properties::PropertyKind;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct TagUse {
    /// Without the `#`, as it is written most.
    pub name: String,
    pub count: u32, // notes with it or one below it
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct PropertyUse {
    pub name: String,
    /// None while none has a value.
    pub kind: Option<PropertyKind>,
    pub values: Vec<String>,
}
