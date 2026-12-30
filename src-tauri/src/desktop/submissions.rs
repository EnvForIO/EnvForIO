//! Reminders of submissions, looked for every minute. What there is to say
//! and what was said already is in `service::submissions::reminders`.

use std::thread;
use std::time::Duration;

use chrono::Local;
use tauri::{AppHandle, Manager};

use super::notices::{self, Subject};
use crate::config::AppState;
use crate::domain::day::day_of_ms;
use crate::errors::AppResult;
use crate::language;
use crate::service::submissions::reminders::{self, Reminder};

const EVERY: Duration = Duration::from_secs(60);

fn take(app: &AppHandle) -> AppResult<Option<Reminder>> {
    let now = Local::now().timestamp_millis();
    let language = language::current(app);
    reminders::take(
        &app.state::<AppState>().db(),
        day_of_ms(now),
        now,
        &language,
    )
}

pub fn start(app: &AppHandle) {
    let app = app.clone();
    thread::spawn(move || loop {
        // First a wait: at login the desktop is not ready for it at once.
        thread::sleep(EVERY);
        match take(&app) {
            Ok(Some(r)) => {
                let shown = notices::show(&app, Subject::Submission(r.id), r.title, r.body);
                if let Err(e) = shown {
                    log::warn!("a reminder of a submission was not shown: {e}");
                }
            }
            Ok(None) => {}
            Err(e) => log::warn!("reminders of submissions: {e}"),
        }
    });
}
