//! Where a day's note is: `Daily/2026-12-27.md`, or where Obsidian puts it
//! in a vault that has its daily notes set up.

use chrono::NaiveDate;
use serde::Deserialize;

use super::join;

/// Obsidian's settings for daily notes, from the top of the vault.
pub const OBSIDIAN_SETTINGS: &str = ".obsidian/daily-notes.json";

#[derive(Default, Deserialize)]
struct Settings {
    folder: Option<String>,
    format: Option<String>, // in moment.js's letters
}

pub fn path(settings: Option<&str>, day: NaiveDate) -> String {
    let found: Option<Settings> = settings.and_then(|json| serde_json::from_str(json).ok());
    let (folder, format) = match found {
        Some(s) => (s.folder.unwrap_or_default(), s.format.unwrap_or_default()),
        None => ("Daily".into(), String::new()),
    };
    let name = written(&format, day).unwrap_or_else(|| day.to_string());
    format!("{}.md", join(folder.trim_matches('/'), &name))
}

/// None for a format with anything but year, month and day numbers in it.
fn written(format: &str, day: NaiveDate) -> Option<String> {
    let chrono_format = format
        .replace("YYYY", "%Y")
        .replace("MM", "%m")
        .replace("DD", "%d");
    let other = chrono_format
        .replace("%Y", "")
        .replace("%m", "")
        .replace("%d", "");
    let plain = |c: char| c.is_ascii_digit() || matches!(c, '-' | '_' | '/' | ' ');
    // Must name one day, or all days would share a note.
    let whole = ["%Y", "%m", "%d"].iter().all(|p| chrono_format.contains(p));
    (whole && other.chars().all(plain)).then(|| day.format(&chrono_format).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn follows_the_vault_when_it_can() {
        let day = NaiveDate::from_ymd_opt(2026, 12, 7).unwrap();
        let at = |settings: Option<&str>| path(settings, day);
        assert_eq!(at(None), "Daily/2026-12-07.md");
        assert_eq!(at(Some("not json")), "Daily/2026-12-07.md");
        assert_eq!(at(Some("{}")), "2026-12-07.md"); // Obsidian's own default
        assert_eq!(
            at(Some(r#"{"folder":"Log/","format":"YYYY/MM/YYYY-MM-DD"}"#)),
            "Log/2026/12/2026-12-07.md"
        );
        assert_eq!(
            at(Some(r#"{"folder":"Log","format":"dddd DD"}"#)),
            "Log/2026-12-07.md"
        );
    }
}
