//! When the database will not open at start: a native dialog says what
//! happened and what can be done, before there is any window.
//!
//! It loops until EnvForIO can start or the user quits, and runs on a thread
//! of its own (the dialogs must not block the main one). What a choice does
//! to the files is in `db::rescue`.

use std::path::Path;

use chrono::{DateTime, Local};
use tauri::AppHandle;
use tauri_plugin_dialog::{
    DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};
use tauri_plugin_opener::OpenerExt;

use crate::config::{database_path, AppState};
use crate::db::backup::{self, Backup};
use crate::db::rescue::{self, Rescued, Usable};
use crate::db::trouble::{Kind, Trouble};
use crate::domain::day;

const QUIT: &str = "Quit";
const TRY_AGAIN: &str = "Try again";
const OPEN_FOLDER: &str = "Open the data folder";
const START_EMPTY: &str = "Start with an empty database";
const BACK: &str = "Back";
const RESTORE: &str = "Restore the backup of";

/// The backup, as a button and in the text: "yesterday, 09:15".
fn date(backup: &Backup) -> String {
    let made = DateTime::from_timestamp_millis(backup.made_at).unwrap_or_default();
    day::written(made.with_timezone(&Local), Local::now())
}

fn restore_button(backup: &Backup) -> String {
    format!("{RESTORE} {}", date(backup))
}

/// What the dialog says, and its buttons; the last one is Quit.
fn question(trouble: &Trouble, usable: &Usable) -> (String, Vec<String>) {
    let what = match trouble.kind {
        Kind::Damaged => "EnvForIO cannot read its database: the file is damaged.",
        Kind::Missing => "EnvForIO's database file is no longer in its folder.",
        Kind::Failed => "EnvForIO could not bring its database up to date.",
        Kind::Newer => "Your data was last used with a newer version of EnvForIO, and this version cannot read it.",
        Kind::Locked => "Another program is using EnvForIO's database. It may be a sync or backup program, or an EnvForIO that is still closing.",
        Kind::NotAllowed => "EnvForIO may not open its database for writing. The file or its folder may be read-only, or belong to another account.",
        Kind::Full => "The disk is full, so EnvForIO cannot open its database.",
        Kind::Unreadable => "The disk with EnvForIO's database could not be read or written.",
    };
    let (todo, choice) = match (trouble.kind, usable) {
        (Kind::Newer, _) => ("Install the newest EnvForIO to go on. Your data will be there.".into(), None),
        (Kind::Locked, _) => ("Close that program, then try again.".into(), Some(TRY_AGAIN.into())),
        (Kind::NotAllowed, _) => ("Allow writing to it, then try again.".into(), Some(TRY_AGAIN.into())),
        (Kind::Full, _) => ("Make some room, then try again.".into(), Some(TRY_AGAIN.into())),
        (Kind::Unreadable, _) => ("Check that the disk is connected, then try again.".into(), Some(TRY_AGAIN.into())),
        (Kind::Missing, Usable::Newest(backup)) => (
            format!(
                "The newest backup that works is of {}. What you changed after that is not in it.",
                date(backup)
            ),
            Some(restore_button(backup)),
        ),
        (_, Usable::Newest(backup)) => (
            format!(
                "The newest backup that works is of {}. What you changed after that is not in it. If you restore it, the old file is kept in the same folder under another name.",
                date(backup)
            ),
            Some(restore_button(backup)),
        ),
        (_, Usable::Unknown(why)) => (
            format!("The backups could not be checked: {why}"),
            Some(TRY_AGAIN.into()),
        ),
        (_, Usable::None) => (
            "There is no backup that works. You can start with an empty database. The old file is then kept in the same folder under another name, so that it can still be repaired.".into(),
            Some(START_EMPTY.into()),
        ),
    };
    let safe = match trouble.kind {
        Kind::Missing => "EnvForIO did not delete it.",
        _ => "Nothing has been deleted.",
    };
    let text = format!("{what}\n\n{safe} {todo}\n\nDetails: {}", trouble.why);
    let buttons = choice
        .into_iter()
        .chain([OPEN_FOLDER.into(), QUIT.into()])
        .collect();
    (text, buttons)
}

/// Shows the dialog; gives the button pressed, Quit if it was closed.
fn ask(app: &AppHandle, text: String, buttons: Vec<String>) -> String {
    let mut buttons = buttons.into_iter();
    let mut next = || buttons.next().unwrap_or_default();
    let shown = match (next(), next(), next()) {
        (a, b, _) if b.is_empty() => MessageDialogButtons::OkCustom(a),
        (a, b, c) if c.is_empty() => MessageDialogButtons::OkCancelCustom(a, b),
        (a, b, c) => MessageDialogButtons::YesNoCancelCustom(a, b, c),
    };
    let result = app
        .dialog()
        .message(text)
        .title("EnvForIO")
        .kind(MessageDialogKind::Warning)
        .buttons(shown)
        .blocking_show_with_result();
    match result {
        MessageDialogResult::Custom(button) => button,
        _ => QUIT.into(),
    }
}

fn start_empty(app: &AppHandle, path: &Path) -> Option<Result<Rescued, String>> {
    let sure = "Start with an empty database?\n\nEnvForIO will show no tasks, projects, ideas or papers. The old file is kept.";
    let answer = ask(app, sure.into(), vec![START_EMPTY.into(), BACK.into()]);
    let now = Local::now();
    (answer == START_EMPTY)
        .then(|| rescue::start_empty(path, now).map_err(|e| Trouble::from(e).why))
}

/// Helps the user out of `trouble`; None when they quit.
pub fn run(app: &AppHandle, mut trouble: Trouble) -> Option<AppState> {
    let path = match database_path(app) {
        Ok(path) => path,
        Err(t) => {
            log::error!("no place for the database: {}", t.why);
            ask(app, question(&t, &Usable::None).0, vec![QUIT.into()]);
            return None;
        }
    };
    let folder = backup::folder(&path);
    let mut rescued = None;
    let mut problem = None; // of the last choice
    loop {
        log::error!("the database did not open: {trouble:?}");
        let usable = if trouble.is_lost() {
            rescue::newest_usable(&folder)
        } else {
            Usable::None
        };
        let (mut text, buttons) = question(&trouble, &usable);
        if let Some(why) = problem.take() {
            text = format!("That did not work: {why}\n\n{text}");
        }
        let done = match (ask(app, text, buttons).as_str(), &usable) {
            (OPEN_FOLDER, _) => {
                let folder = path.parent().unwrap_or(&path).to_string_lossy();
                if let Err(e) = app.opener().open_path(folder, None::<&str>) {
                    problem = Some(e.to_string());
                }
                continue;
            }
            (TRY_AGAIN, _) => None,
            (START_EMPTY, _) => match start_empty(app, &path) {
                Some(done) => Some(done),
                None => continue,
            },
            // Not the whole text: its "today" may have become "yesterday".
            (button, Usable::Newest(backup)) if button.starts_with(RESTORE) => {
                Some(rescue::restore(&path, backup, Local::now()).map_err(|e| Trouble::from(e).why))
            }
            _ => return None,
        };
        match done {
            Some(Ok(done)) => {
                log::warn!("started again: {done:?}");
                rescued = Some(done);
            }
            Some(Err(why)) => {
                problem = Some(why);
                continue;
            }
            None => {}
        }
        match AppState::open(app) {
            Ok(state) => {
                *state.rescued.lock().unwrap() = rescued;
                return Some(state);
            }
            Err(t) => trouble = t,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::backup::BackupKind;

    #[test]
    fn each_case_offers_what_helps() {
        let backup = Usable::Newest(Backup {
            name: "daily_2026-12-27_091500.db".into(),
            kind: BackupKind::Daily,
            made_at: 0,
            size: 1,
        });
        let first = |kind, usable: &Usable| {
            let (text, buttons) = question(&Trouble::new(kind, "why"), usable);
            assert!(text.contains("delete"));
            assert_eq!(buttons.last().unwrap(), QUIT);
            buttons[0].clone()
        };
        for kind in [Kind::Damaged, Kind::Missing, Kind::Failed] {
            assert!(first(kind, &backup).starts_with("Restore the backup of "));
            assert_eq!(first(kind, &Usable::None), START_EMPTY);
            assert_eq!(first(kind, &Usable::Unknown("full".into())), TRY_AGAIN);
        }
        for kind in [Kind::Locked, Kind::NotAllowed, Kind::Full, Kind::Unreadable] {
            assert_eq!(first(kind, &backup), TRY_AGAIN);
        }
        assert_eq!(first(Kind::Newer, &backup), OPEN_FOLDER);
    }
}
