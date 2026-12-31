//! Shared types and validation functions for the Tauri application.

use regex::Regex;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::sync::LazyLock;

/// Default shortcut for the quick pane
pub const DEFAULT_QUICK_PANE_SHORTCUT: &str = "CommandOrControl+Shift+.";

/// Maximum size for recovery data files (10MB)
pub const MAX_RECOVERY_DATA_BYTES: u32 = 10_485_760;

/// Pre-compiled regex pattern for filename validation.
/// Only allows alphanumeric characters, dashes, underscores, and a single extension.
pub static FILENAME_PATTERN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9]+)?$")
        .expect("Failed to compile filename regex pattern")
});

// ============================================================================
// Preferences
// ============================================================================

/// Application preferences that persist to disk.
/// Only contains settings that should be saved between sessions.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
pub struct AppPreferences {
    pub theme: String,
    /// Global shortcut for quick pane (e.g., "CommandOrControl+Shift+.")
    /// If None, uses the default shortcut
    pub quick_pane_shortcut: Option<String>,
    /// User's preferred language (e.g., "en", "es", "de")
    /// If None, uses system locale detection
    pub language: Option<String>,
    /// Look of the Todo Duo widgets. Missing in files saved before it existed.
    #[serde(default)]
    pub duo_style: DuoStyle,
    /// Ask GitHub for a newer release at startup. Off unless the user turns it on:
    /// EnvForIO makes no network request on its own account by default.
    #[serde(default)]
    pub check_for_updates: bool,
    /// The page the main window opens on. Missing in files saved before it existed.
    #[serde(default)]
    pub start_page: StartPage,
    /// How large all text is, in every window. Missing in files saved before it existed.
    #[serde(default)]
    pub text_size: TextSize,
    /// A few tools at text selected with the mouse, in notes. On, also for files saved
    /// before it existed.
    #[serde(default = "on")]
    pub select_tools: bool,
    /// The colours of every window. Missing in files saved before it existed.
    #[serde(default)]
    pub palette: Palette,
    /// The colours in dark. None, as in files saved before it existed: `palette`, which is
    /// for light alone once this is set.
    #[serde(default)]
    pub dark_palette: Option<Palette>,
    /// The look of the text of notes. Missing in files saved before it existed.
    #[serde(default)]
    pub note_text: NoteText,
}

fn on() -> bool {
    true
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum TextSize {
    Small,
    #[default]
    Default,
    Large,
}

/// The palettes of `src/palettes.css`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum Palette {
    #[default]
    Petrol,
    Cobalt,
    Linen,
    Plum,
    Cocoa,
    Graphite,
    OneDark, // for dark only
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(default)]
pub struct NoteText {
    /// The name of a font of `src/lib/note-text`; None: the app's own.
    pub font: Option<String>,
    pub size: u8, // px, at the default text size
    pub line: NoteLine,
    pub width: NoteWidth,
}

impl Default for NoteText {
    fn default() -> Self {
        Self {
            font: None,
            size: 17,
            line: NoteLine::Normal,
            width: NoteWidth::Normal,
        }
    }
}

/// How high its lines are.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum NoteLine {
    Close,
    #[default]
    Normal,
    Open,
}

/// How long its lines are.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum NoteWidth {
    Narrow,
    #[default]
    Normal,
    Wide,
    Full,
}

/// The sidebar's pages, any of which EnvForIO can open on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum StartPage {
    #[default]
    MyDay,
    Important,
    Tasks,
    Calendar,
    Research,
    Notes,
    Reader,
    Monitor,
    Stats,
}

// ============================================================================
// Todo Duo widget style (applied to both widget windows)
// ============================================================================

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum DuoMaterial {
    #[default]
    Translucent, // tinted see-through panel, no system blur
    Acrylic, // Windows acrylic blur behind the window
    Mica,    // Windows 11 Mica (tinted by the wallpaper)
    Solid,   // opaque panel
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum DuoFont {
    #[default]
    System,
    Serif,
    Mono,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum DuoTextSize {
    Small,
    #[default]
    Medium,
    Large,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
pub struct DuoStyle {
    pub material: DuoMaterial,
    pub font: DuoFont,
    pub text_size: DuoTextSize,
}

impl Default for AppPreferences {
    fn default() -> Self {
        Self {
            theme: "system".to_string(),
            quick_pane_shortcut: None, // None means use default
            language: None,            // None means use system locale
            duo_style: DuoStyle::default(),
            check_for_updates: false,
            start_page: StartPage::default(),
            text_size: TextSize::default(),
            select_tools: true,
            palette: Palette::default(),
            dark_palette: None,
            note_text: NoteText::default(),
        }
    }
}

// ============================================================================
// Recovery Errors
// ============================================================================

/// Error types for recovery operations (typed for frontend matching)
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(tag = "type")]
pub enum RecoveryError {
    /// File does not exist (expected case, not a failure)
    FileNotFound,
    /// Filename validation failed
    ValidationError { message: String },
    /// Data exceeds size limit
    DataTooLarge { max_bytes: u32 },
    /// File system read/write error
    IoError { message: String },
    /// JSON serialization/deserialization error
    ParseError { message: String },
}

impl std::fmt::Display for RecoveryError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            RecoveryError::FileNotFound => write!(f, "File not found"),
            RecoveryError::ValidationError { message } => write!(f, "Validation error: {message}"),
            RecoveryError::DataTooLarge { max_bytes } => {
                write!(f, "Data too large (max {max_bytes} bytes)")
            }
            RecoveryError::IoError { message } => write!(f, "IO error: {message}"),
            RecoveryError::ParseError { message } => write!(f, "Parse error: {message}"),
        }
    }
}

// ============================================================================
// Validation Functions
// ============================================================================

/// Validates a filename for safe file system operations.
/// Only allows alphanumeric characters, dashes, underscores, and a single extension.
pub fn validate_filename(filename: &str) -> Result<(), String> {
    if filename.is_empty() {
        return Err("Filename cannot be empty".to_string());
    }

    if filename.chars().count() > 100 {
        return Err("Filename too long (max 100 characters)".to_string());
    }

    if !FILENAME_PATTERN.is_match(filename) {
        return Err(
            "Invalid filename: only alphanumeric characters, dashes, underscores, and dots allowed"
                .to_string(),
        );
    }

    Ok(())
}

/// Validates theme value.
pub fn validate_theme(theme: &str) -> Result<(), String> {
    match theme {
        "light" | "dark" | "system" => Ok(()),
        _ => Err("Invalid theme: must be 'light', 'dark', or 'system'".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preferences_saved_before_a_field_existed_still_load() {
        let old = r#"{"theme":"dark","quick_pane_shortcut":null,"language":"en"}"#;
        let prefs: AppPreferences = serde_json::from_str(old).unwrap();
        assert_eq!(prefs.theme, "dark");
        assert_eq!(prefs.start_page, StartPage::MyDay);
        assert_eq!(prefs.text_size, TextSize::Default);
        assert!(prefs.select_tools);
        assert_eq!((prefs.palette, prefs.dark_palette), (Palette::Petrol, None));
        assert_eq!(prefs.note_text, NoteText::default());
    }

    #[test]
    fn one_palette_for_both_loads_as_it_was_and_two_are_kept() {
        let one = r#"{"theme":"dark","palette":"plum"}"#;
        let mut prefs: AppPreferences = serde_json::from_str(one).unwrap();
        assert_eq!((prefs.palette, prefs.dark_palette), (Palette::Plum, None));
        prefs.dark_palette = Some(Palette::OneDark);
        let json = serde_json::to_string(&prefs).unwrap();
        assert!(json.contains(r#""palette":"plum","dark_palette":"onedark""#));
        let again: AppPreferences = serde_json::from_str(&json).unwrap();
        assert_eq!(again.dark_palette, Some(Palette::OneDark));
    }

    #[test]
    fn a_look_of_notes_with_only_a_part_of_it_loads() {
        let look: NoteText = serde_json::from_str(r#"{"size":19}"#).unwrap();
        assert_eq!((look.size, look.line), (19, NoteLine::Normal));
    }

    #[test]
    fn the_start_page_is_kept_as_the_name_the_frontend_uses() {
        let prefs = AppPreferences {
            start_page: StartPage::MyDay,
            ..Default::default()
        };
        let json = serde_json::to_value(&prefs).unwrap();
        assert_eq!(json["start_page"], "myDay");
    }
}
