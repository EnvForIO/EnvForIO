//! The user's own CSS while EnvForIO runs: a thread looks whether the file was
//! saved and whether a page got lost in it (`service/style`), and tells every
//! window.

use std::thread;
use std::time::{Duration, Instant};

use chrono::Local;
use tauri::{AppHandle, Emitter, Manager};

use super::tray::AUTOSTART_ARG;
use crate::service::style::OwnStyle;

const CHANGED: &str = "own-css-changed";
const OFTEN: Duration = Duration::from_millis(500);

/// Whether Shift is held, which asks for a start without it.
///
/// NOTE: only Windows can be asked before there is a window. Elsewhere the
/// tray's menu is the way.
fn is_shift_held() -> bool {
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_SHIFT};
        // The highest bit: held now.
        unsafe { GetAsyncKeyState(i32::from(VK_SHIFT)) < 0 }
    }
    #[cfg(not(windows))]
    false
}

/// Before any window, which ask for it first of all.
pub fn start(app: &AppHandle) -> tauri::Result<()> {
    let app_data = app.path().app_data_dir()?;
    // At login a held key means something else.
    let is_login = std::env::args().any(|arg| arg == AUTOSTART_ARG);
    let asks_without = !is_login && is_shift_held();
    let now = Local::now().timestamp_millis();
    app.manage(OwnStyle::open(&app_data, asks_without, now));
    let app = app.clone();
    thread::spawn(move || loop {
        thread::sleep(OFTEN);
        let now = Local::now().timestamp_millis();
        if app.state::<OwnStyle>().look(Instant::now(), now) {
            tell(&app);
        }
    });
    Ok(())
}

pub fn tell(app: &AppHandle) {
    let _ = app.emit(CHANGED, ());
}

pub fn save_before_exit(app: &AppHandle) {
    if let Some(style) = app.try_state::<OwnStyle>() {
        style.end(Instant::now());
    }
}

/// Ends EnvForIO as Quit does and starts it again without the user's CSS.
pub fn restart_without(app: &AppHandle) {
    app.state::<OwnStyle>().skip_next();
    app.request_restart();
}
