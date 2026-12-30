//! The thread that keeps the versions of the notes. It listens to `Notes` and
//! never holds it up.

use std::thread;

use tauri::{AppHandle, Emitter, Manager};

use crate::config::AppState;
use crate::service::note_history::{beside, News, NoteHistory};
use crate::service::notes::Notes;

pub const VERSIONS_CHANGED: &str = "note-versions-changed";
pub const HISTORY_TROUBLE: &str = "note-history-trouble";

/// After `desktop::notes::start`.
pub fn start(app: &AppHandle) {
    let path = beside(&app.state::<AppState>().database);
    let heard = app.state::<Notes>().heard.clone();
    let window = app.clone();
    let tell = move |news| {
        let event = match news {
            News::Changed => VERSIONS_CHANGED,
            News::Trouble => HISTORY_TROUBLE,
        };
        let _ = window.emit_to("main", event, ());
    };
    app.manage(NoteHistory::new(path, heard, tell));
    let app = app.clone();
    thread::spawn(move || loop {
        app.state::<NoteHistory>().work();
    });
}
