//! The text of `preferences.json`: reading one that another version wrote, or
//! a hand, and writing over it.
//!
//! Notable rules:
//! - a value that is not understood costs only itself: it reads as the default
//! - what is not understood stays in the file, for the version that knows it,
//!   until the user chooses something else there

use serde_json::Value;

use crate::types::{validate_theme, AppPreferences};

pub struct Saved {
    pub preferences: AppPreferences,
    /// Where values were not understood: "/duo_style/font".
    pub unknown: Vec<String>,
}

fn parse(all: &Value) -> Option<AppPreferences> {
    let preferences: AppPreferences = serde_json::from_value(all.clone()).ok()?;
    validate_theme(&preferences.theme).ok()?;
    Some(preferences)
}

/// Puts `saved` at its place in `all`: whole if that can be read, or else
/// piece by piece. `all` can be read before and after.
fn take(all: &mut Value, at: &str, saved: &Value, unknown: &mut Vec<String>) {
    let Some(place) = all.pointer_mut(at) else {
        return; // a setting of another version
    };
    let default = std::mem::replace(place, saved.clone());
    if parse(all).is_some() {
        return;
    }
    let pieces = default.is_object().then(|| saved.as_object()).flatten();
    if let Some(place) = all.pointer_mut(at) {
        *place = default;
    }
    match pieces {
        Some(pieces) => {
            for (name, value) in pieces {
                take(all, &format!("{at}/{name}"), value, unknown);
            }
        }
        None => unknown.push(at.into()),
    }
}

fn defaults() -> Value {
    serde_json::to_value(AppPreferences::default()).unwrap_or_default()
}

/// None for a damaged file: no JSON, or no object.
pub fn read(text: &str) -> Option<Saved> {
    // Notepad may put a mark of its own at the start.
    let saved: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    saved.is_object().then_some(())?;
    let (mut all, mut unknown) = (defaults(), Vec::new());
    take(&mut all, "", &saved, &mut unknown);
    let preferences = parse(&all)?;
    Some(Saved {
        preferences,
        unknown,
    })
}

/// What only `old` has comes into `new`.
fn keep(new: &mut Value, old: &Value) {
    let (Some(new), Some(old)) = (new.as_object_mut(), old.as_object()) else {
        return;
    };
    for (name, value) in old {
        match new.get_mut(name) {
            Some(there) => keep(there, value),
            None => drop(new.insert(name.clone(), value.clone())),
        }
    }
}

/// The new text of a file. None if `old` is damaged: nothing can be kept of it.
pub fn write_over(old: &str, preferences: &AppPreferences) -> Option<Value> {
    let Saved { unknown, .. } = read(old)?;
    let old: Value = serde_json::from_str(old.trim_start_matches('\u{feff}')).ok()?;
    let mut new = serde_json::to_value(preferences).ok()?;
    let defaults = defaults();
    for at in unknown {
        // Another value than the default was chosen since.
        if new.pointer(&at) != defaults.pointer(&at) {
            continue;
        }
        if let (Some(place), Some(value)) = (new.pointer_mut(&at), old.pointer(&at)) {
            *place = value.clone();
        }
    }
    keep(&mut new, &old);
    Some(new)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::{DuoFont, DuoTextSize, NoteLine, Palette, StartPage, TextSize};

    const NEWER: &str = r#"{
        "theme": "dark", "language": "ja", "text_size": "large", "start_page": "notes",
        "palette": "of a newer version", "dark_palette": "plum", "font_of_dreams": 7,
        "duo_style": {"material": "solid", "font": "brush", "text_size": "large"},
        "note_text": {"size": 900, "line": "open", "colour": "ink"}
    }"#;

    #[test]
    fn a_value_not_known_costs_only_itself() {
        let Saved {
            preferences: p,
            unknown,
        } = read(NEWER).unwrap();
        assert_eq!(
            (p.theme.as_str(), p.language.as_deref()),
            ("dark", Some("ja"))
        );
        assert_eq!(
            (p.text_size, p.start_page),
            (TextSize::Large, StartPage::Notes)
        );
        assert_eq!(
            (p.palette, p.dark_palette),
            (Palette::Petrol, Some(Palette::Plum))
        );
        assert_eq!(
            (p.duo_style.font, p.duo_style.text_size),
            (DuoFont::System, DuoTextSize::Large)
        );
        assert_eq!((p.note_text.size, p.note_text.line), (17, NoteLine::Open));
        assert_eq!(unknown, ["/duo_style/font", "/note_text/size", "/palette"]);
    }

    /// Whatever stands at one setting, all the others are as they were saved.
    #[test]
    fn no_setting_can_take_the_others_with_it() {
        let mut saved = serde_json::to_value(read(NEWER).unwrap().preferences).unwrap();
        saved["quick_pane_shortcut"] = "Ctrl+J".into();
        let names: Vec<String> = saved.as_object().unwrap().keys().cloned().collect();
        for name in names {
            for wrong in [Value::from("?"), 1e9.into(), Value::Null, vec![1].into()] {
                let mut file = saved.clone();
                file[&name] = wrong;
                let found = serde_json::to_value(read(&file.to_string()).unwrap().preferences);
                let mut found = found.unwrap();
                found[&name] = saved[&name].clone();
                assert_eq!(found, saved, "{name}");
            }
            let mut file = saved.clone();
            file.as_object_mut().unwrap().remove(&name);
            let mut found =
                serde_json::to_value(read(&file.to_string()).unwrap().preferences).unwrap();
            found[&name] = saved[&name].clone();
            assert_eq!(found, saved, "without {name}");
        }
    }

    #[test]
    fn a_change_keeps_what_is_not_known_here() {
        let mut preferences = read(NEWER).unwrap().preferences;
        preferences.text_size = TextSize::Small;
        let file = write_over(NEWER, &preferences).unwrap();
        assert_eq!(file["text_size"], "small");
        assert_eq!(file["palette"], "of a newer version");
        assert_eq!(file["font_of_dreams"], 7);
        assert_eq!(file["duo_style"]["font"], "brush");
        assert_eq!(file["note_text"]["size"], 900);
        assert_eq!(file["note_text"]["colour"], "ink");

        preferences.palette = Palette::Linen;
        let file = write_over(NEWER, &preferences).unwrap();
        assert_eq!(file["palette"], "linen");
    }

    #[test]
    fn a_damaged_file_is_told_from_one_with_a_mark_at_its_start() {
        for text in ["", "{\"theme\": \"dark\"", "\0\0\0\0", "[]", "null"] {
            assert!(read(text).is_none(), "{text}");
            assert!(write_over(text, &AppPreferences::default()).is_none());
        }
        assert_eq!(
            read("\u{feff}{\"theme\":\"dark\"}")
                .unwrap()
                .preferences
                .theme,
            "dark"
        );
        assert!(write_over("\u{feff}{}", &AppPreferences::default()).is_some());
    }
}
