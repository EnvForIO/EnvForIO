//! What EnvForIO does as a desktop app, outside its commands: the tray and
//! its menu window, the Todo Duo windows (mini mode) and its cards in windows
//! of their own, the machine monitor's
//! sampling thread and its notifications, saving and watching notes, and the
//! background refresh of subscribed calendars and RSS feeds, and the user's own CSS. `rescue` helps
//! when the database will not open.

pub mod cards;
pub mod diagram_frame;
pub mod duo;
pub mod monitor;
pub mod note_history;
pub mod notes;
pub mod notices;
pub mod refresh;
pub mod rescue;
pub mod style;
pub mod submissions;
pub mod titles;
pub mod tray;
#[cfg(not(target_os = "linux"))]
pub mod tray_menu;
