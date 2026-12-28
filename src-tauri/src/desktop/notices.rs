//! The monitor's notifications: a job has ended, cards are free. A click on
//! one brings the main window back at that job (`open-job`) or those cards
//! (`open-cards`).
//!
//! NOTE: Windows reports the click only while the notification is on
//! screen. Once it is in the notification centre, a click there tells
//! EnvForIO nothing.

use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;

use super::duo;

/// The main window shows this job (its id).
pub const OPEN_JOB: &str = "open-job";
/// The main window shows the cards found.
pub const OPEN_CARDS: &str = "open-cards";
/// Where the notification carries what it is about.
const JOB: &str = "job";
const CARDS: &str = "cards";

pub enum Subject {
    Job(i64),
    Cards,
}

pub fn show(
    app: &AppHandle,
    about: Subject,
    title: String,
    body: String,
) -> tauri_plugin_notification::Result<()> {
    let notice = app.notification().builder().title(title).body(body);
    match about {
        Subject::Job(id) => notice.extra(JOB, id),
        Subject::Cards => notice.extra(CARDS, true),
    }
    .show()
}

pub fn listen(app: &AppHandle) {
    let handle = app.clone();
    let listening = app.notification().on_action(move |performed| {
        let Some(extra) = performed.notification().map(|n| n.extra()) else {
            return;
        };
        if let Some(id) = extra.get(JOB).and_then(|id| id.as_i64()) {
            duo::leave_mini_mode(&handle);
            let _ = handle.emit_to("main", OPEN_JOB, id);
        } else if extra.contains_key(CARDS) {
            duo::leave_mini_mode(&handle);
            let _ = handle.emit_to("main", OPEN_CARDS, ());
        }
    });
    if let Err(e) = listening {
        log::warn!("clicks on notifications will do nothing: {e}");
    }
}
