//! What Rust writes on windows and the tray in the interface's language.
//! Titles are seen only in Alt+Tab; every other text is the windows' own.

use tauri::{AppHandle, Manager, Runtime};

use super::cards::DeskCard;
use crate::language::{self, Values};

const QUICK_PANE: &str = "quick-pane";

fn text<R: Runtime>(app: &AppHandle<R>, key: &str) -> String {
    language::text(&language::current(app), key, &Values::new())
}

pub fn of_card<R: Runtime>(app: &AppHandle<R>, card: DeskCard) -> String {
    format!("{} - EnvForIO", text(app, card.name_key()))
}

pub fn of_quick_pane<R: Runtime>(app: &AppHandle<R>) -> String {
    text(app, "trayMenu.quickAdd")
}

/// Again in all windows there are, after the language may have changed.
pub fn show(app: &AppHandle) {
    let set = |label: &str, title: String| {
        if let Some(window) = app.get_webview_window(label) {
            let _ = window.set_title(&title);
        }
    };
    set(QUICK_PANE, of_quick_pane(app));
    for card in DeskCard::ALL {
        set(card.label(), of_card(app, card));
    }
    #[cfg(target_os = "linux")]
    super::tray::reword(app);
}
