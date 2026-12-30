//! Notes in the background: the thread that saves what was typed and notices
//! changes made by other programs, the one that writes drafts, and the `note-image` address the window
//! loads a note's images from.

use std::sync::mpsc;
use std::thread;
use std::time::Duration;

use tauri::http::{header, Request, Response, StatusCode};
use tauri::{AppHandle, Emitter, Manager, UriSchemeContext, UriSchemeResponder, Wry};

use crate::service::note_history::NoteHistory;
use crate::service::notes::{self, News, NoteImage, Notes};

pub const IMAGE_SCHEME: &str = "note-image";
pub const NOTES_CHANGED: &str = "notes-changed";
pub const NOTE_SAVED: &str = "note-saved";

pub fn start(app: &AppHandle) -> tauri::Result<()> {
    let window = app.clone();
    let tell = move |news| {
        let event = match news {
            News::Changed => NOTES_CHANGED,
            News::Saved => NOTE_SAVED,
        };
        let _ = window.emit_to("main", event, ());
    };
    let app_data = app.path().app_data_dir()?;
    app.manage(Notes::new(app_data, notes::recycle, tell));

    // On its own, so that drafts are written also while the other one waits
    // for a drive that hangs.
    let drafts = app.clone();
    thread::spawn(move || loop {
        drafts.state::<Notes>().desk.work();
    });
    let app = app.clone();
    thread::spawn(move || loop {
        let window = app.get_webview_window("main");
        let visible = window.is_some_and(|w| w.is_visible().unwrap_or(false));
        app.state::<Notes>().work(visible);
    });
    Ok(())
}

/// Saves what was typed before EnvForIO ends, but does not wait forever for
/// a drive that hangs: the drafts are safe by then.
pub fn save_before_exit(app: &AppHandle) {
    let Some(notes) = app.try_state::<Notes>() else {
        return;
    };
    notes.save_drafts_now();
    let (done, wait) = mpsc::channel();
    let app = app.clone();
    thread::spawn(move || {
        app.state::<Notes>().save_now();
        if let Some(history) = app.try_state::<NoteHistory>() {
            history.finish();
        }
        let _ = done.send(());
    });
    if wait.recv_timeout(Duration::from_secs(4)).is_err() {
        log::warn!("the notes drive does not answer; the text is in drafts");
    }
}

/// Answers `note-image://localhost/<path as written>?from=<the note's path>`
/// (`http://note-image.localhost/...` on Windows). Gives out images in the
/// notes folder and nothing else, to the main window only.
pub fn image(
    ctx: UriSchemeContext<'_, Wry>,
    request: Request<Vec<u8>>,
    answer: UriSchemeResponder,
) {
    let app = ctx.app_handle().clone();
    let allowed = ctx.webview_label() == "main";
    thread::spawn(move || {
        let found = allowed.then(|| find(&app, &request)).flatten();
        let response = match found {
            Some(image) => Response::builder()
                .header(header::CONTENT_TYPE, image.mime)
                // The file can be replaced under the same name.
                .header(header::CACHE_CONTROL, "no-cache")
                .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
                .body(image.bytes),
            None => Response::builder()
                .status(StatusCode::NOT_FOUND)
                .body(Vec::new()),
        };
        answer.respond(response.expect("a valid response"));
    });
}

fn find(app: &AppHandle, request: &Request<Vec<u8>>) -> Option<NoteImage> {
    let url = url::Url::parse(&request.uri().to_string()).ok()?;
    let path = percent_encoding::percent_decode_str(url.path().strip_prefix('/')?);
    let path = path.decode_utf8().ok()?;
    let (_, from) = url.query_pairs().find(|(key, _)| key == "from")?;
    // None before `start`, which is before any window can ask.
    app.try_state::<Notes>()?.image(&from, &path).ok()
}
