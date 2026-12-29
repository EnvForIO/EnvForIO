//! What is remembered of the four cards over a restart: which have a window of
//! their own, where it stands and whether it stays on top. In a file of its
//! own, `cards.json` in the app data folder: it is about this PC's screens, so
//! it is no part of the database and its backups.
//!
//! A file that cannot be read, or a card in it that this version does not
//! know, counts as never taken out. The user then finds the card in mini mode.

use std::path::Path;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::domain::card_place::Place;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum DeskCard {
    Todo,
    Month,
    Papers,
    Gpus,
}

impl DeskCard {
    pub const ALL: [Self; 4] = [Self::Todo, Self::Month, Self::Papers, Self::Gpus];

    /// The label of its window; `main.tsx` knows the card by it.
    pub fn label(self) -> &'static str {
        match self {
            Self::Todo => "card-todo",
            Self::Month => "card-month",
            Self::Papers => "card-papers",
            Self::Gpus => "card-gpus",
        }
    }

    /// Its window's title, seen only in Alt+Tab. English as the tray's.
    pub fn title(self) -> &'static str {
        match self {
            Self::Todo => "Tasks - EnvForIO",
            Self::Month => "Month - EnvForIO",
            Self::Papers => "Submissions - EnvForIO",
            Self::Gpus => "GPUs - EnvForIO",
        }
    }

    /// Width and height at first, in logical pixels: as wide as mini mode.
    pub fn size(self) -> (f64, f64) {
        match self {
            Self::Todo => (320.0, 360.0),
            Self::Papers => (320.0, 430.0), // its five papers, two lines each
            Self::Month => (320.0, 440.0),  // six weeks and the day under them
            Self::Gpus => (320.0, 400.0),   // three servers and two runs
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Kept {
    pub card: DeskCard,
    #[serde(default)]
    pub is_out: bool,
    #[serde(default)]
    pub is_pinned: bool,
    #[serde(default)]
    pub place: Option<Place>, // also of one put back: the next time it goes there
}

/// All four cards, whatever the file says.
pub fn read(file: &Path) -> Vec<Kept> {
    let text = std::fs::read_to_string(file).unwrap_or_default();
    let rows: Vec<serde_json::Value> = serde_json::from_str(&text).unwrap_or_default();
    let known: Vec<Kept> = rows
        .into_iter()
        .filter_map(|row| serde_json::from_value(row).ok())
        .collect();
    DeskCard::ALL
        .into_iter()
        .map(|card| {
            let kept = known.iter().find(|k| k.card == card).cloned();
            kept.unwrap_or(Kept {
                card,
                is_out: false,
                is_pinned: false,
                place: None,
            })
        })
        .collect()
}

/// Whole or not at all: a file beside it takes its name.
pub fn write(file: &Path, cards: &[Kept]) -> std::io::Result<()> {
    let part = file.with_extension("json.tmp");
    std::fs::write(&part, serde_json::to_vec_pretty(cards)?)?;
    std::fs::rename(&part, file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cards_come_back_as_they_were_left() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("cards.json");
        let mut cards = read(&file);
        assert!(cards.iter().all(|c| !c.is_out && c.place.is_none()));
        cards[3] = Kept {
            card: DeskCard::Gpus,
            is_out: true,
            is_pinned: true,
            place: Some(Place {
                x: -400,
                y: 20,
                width: 320.5,
                height: 300.0,
            }),
        };
        write(&file, &cards).unwrap();
        assert_eq!(read(&file), cards);
    }

    #[test]
    fn a_damaged_file_or_an_unknown_card_takes_nothing_else_along() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("cards.json");
        for damaged in ["", "{", "{}", "null", "[1]"] {
            std::fs::write(&file, damaged).unwrap();
            assert!(read(&file).iter().all(|c| !c.is_out), "{damaged}");
        }
        let newer = r#"[{"card":"weather","isOut":true},{"card":"todo","isOut":true}]"#;
        std::fs::write(&file, newer).unwrap();
        let out: Vec<_> = read(&file).into_iter().filter(|c| c.is_out).collect();
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].card, DeskCard::Todo);
    }
}
