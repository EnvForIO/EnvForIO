//! The notification that a job has ended. A click on it brings the main
//! window back at that job (`open-job`).
//!
//! NOTE: Windows reports the click only while the notification is on
//! screen. Once it is in the notification centre, a click there tells
//! EnvForIO nothing.

use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;

use super::duo;

/// The main window shows this job (its id).
pub const OPEN_JOB: &str = "open-job";
/// Where the notification carries the job's id.
const JOB: &str = "job";

pub fn show(
    app: &AppHandle,
    id: i64,
    title: String,
    body: String,
) -> tauri_plugin_notification::Result<()> {
    let notice = app.notification().builder().title(title).body(body);
    notice.extra(JOB, id).show()
}

pub fn listen(app: &AppHandle) {
    let handle = app.clone();
    let listening = app.notification().on_action(move |performed| {
        let job = performed.notification().and_then(|n| n.extra().get(JOB));
        if let Some(id) = job.and_then(|id| id.as_i64()) {
            duo::leave_mini_mode(&handle);
            let _ = handle.emit_to("main", OPEN_JOB, id);
        }
    });
    if let Err(e) = listening {
        log::warn!("clicks on notifications will do nothing: {e}");
    }
}
