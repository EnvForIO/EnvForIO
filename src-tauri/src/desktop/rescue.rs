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
use crate::language;

/// What a button does; its text depends on the language.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Do {
    Quit,
    TryAgain,
    OpenFolder,
    StartEmpty,
    Back,
    Restore,
}

type Button = (Do, String);

/// The texts of the dialog, "rescue.*" in `locales/`.
struct Words {
    language: String,
}

impl Words {
    fn with(&self, key: &str, values: &[(&str, &str)]) -> String {
        let values = values.iter().map(|(k, v)| (k.to_string(), v.to_string()));
        language::text(&self.language, key, &values.collect())
    }

    fn say(&self, key: &str) -> String {
        self.with(key, &[])
    }

    fn button(&self, what: Do) -> Button {
        let key = match what {
            Do::Quit => "rescue.quit",
            Do::TryAgain => "rescue.tryAgain",
            Do::OpenFolder => "rescue.openFolder",
            Do::StartEmpty => "rescue.startEmpty",
            Do::Back => "rescue.back",
            Do::Restore => "rescue.restore",
        };
        (what, self.say(key))
    }

    /// When the backup was made, on its button and in the text: "yesterday,
    /// 09:15". Other languages get the plain date, which all of them read.
    fn date(&self, backup: &Backup) -> String {
        let made = DateTime::from_timestamp_millis(backup.made_at).unwrap_or_default();
        let made = made.with_timezone(&Local);
        match self.language.as_str() {
            "en" => day::written(made, Local::now()),
            _ => made.format("%Y-%m-%d %H:%M").to_string(),
        }
    }

    fn restore_button(&self, backup: &Backup) -> Button {
        let text = self.with("rescue.restore", &[("when", &self.date(backup))]);
        (Do::Restore, text)
    }
}

/// What the dialog says, and its buttons; the last one is Quit.
fn question(words: &Words, trouble: &Trouble, usable: &Usable) -> (String, Vec<Button>) {
    let what = words.say(match trouble.kind {
        Kind::Damaged => "rescue.what.damaged",
        Kind::Missing => "rescue.what.missing",
        Kind::Failed => "rescue.what.failed",
        Kind::Newer => "rescue.what.newer",
        Kind::Locked => "rescue.what.locked",
        Kind::NotAllowed => "rescue.what.notAllowed",
        Kind::Full => "rescue.what.full",
        Kind::Unreadable => "rescue.what.unreadable",
    });
    let again = Some(words.button(Do::TryAgain));
    let (todo, choice) = match (trouble.kind, usable) {
        (Kind::Newer, _) => (words.say("rescue.todo.newer"), None),
        (Kind::Locked, _) => (words.say("rescue.todo.locked"), again),
        (Kind::NotAllowed, _) => (words.say("rescue.todo.notAllowed"), again),
        (Kind::Full, _) => (words.say("rescue.todo.full"), again),
        (Kind::Unreadable, _) => (words.say("rescue.todo.unreadable"), again),
        (kind, Usable::Newest(backup)) => {
            let key = match kind {
                Kind::Missing => "rescue.todo.restoreMissing",
                _ => "rescue.todo.restore",
            };
            (
                words.with(key, &[("when", &words.date(backup))]),
                Some(words.restore_button(backup)),
            )
        }
        (_, Usable::Unknown(why)) => (words.with("rescue.todo.unchecked", &[("why", why)]), again),
        (_, Usable::None) => (
            words.say("rescue.todo.noBackup"),
            Some(words.button(Do::StartEmpty)),
        ),
    };
    let safe = words.say(match trouble.kind {
        Kind::Missing => "rescue.safe.missing",
        _ => "rescue.safe.other",
    });
    let details = words.with("rescue.details", &[("why", &trouble.why)]);
    let text = format!("{what}\n\n{safe} {todo}\n\n{details}");
    let buttons = choice
        .into_iter()
        .chain([words.button(Do::OpenFolder), words.button(Do::Quit)])
        .collect();
    (text, buttons)
}

/// Shows the dialog; gives the button pressed, Quit if it was closed.
fn ask(app: &AppHandle, text: String, buttons: Vec<Button>) -> Do {
    let mut texts = buttons.iter().map(|(_, text)| text.clone());
    let mut next = || texts.next().unwrap_or_default();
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
    let MessageDialogResult::Custom(pressed) = result else {
        return Do::Quit;
    };
    let button = buttons.into_iter().find(|(_, text)| *text == pressed);
    button.map_or(Do::Quit, |(what, _)| what)
}

fn start_empty(app: &AppHandle, words: &Words, path: &Path) -> Option<Result<Rescued, String>> {
    let buttons = [Do::StartEmpty, Do::Back].map(|what| words.button(what));
    let answer = ask(app, words.say("rescue.sureEmpty"), buttons.into());
    let now = Local::now();
    (answer == Do::StartEmpty)
        .then(|| rescue::start_empty(path, now).map_err(|e| Trouble::from(e).why))
}

/// Helps the user out of `trouble`; None when they quit.
pub fn run(app: &AppHandle, mut trouble: Trouble) -> Option<AppState> {
    let words = Words {
        language: language::current(app),
    };
    let path = match database_path(app) {
        Ok(path) => path,
        Err(t) => {
            log::error!("no place for the database: {}", t.why);
            ask(
                app,
                question(&words, &t, &Usable::None).0,
                vec![words.button(Do::Quit)],
            );
            return None;
        }
    };
    let folder = backup::folder(&path);
    let mut rescued = None;
    let mut problem: Option<String> = None; // of the last choice
    loop {
        log::error!("the database did not open: {trouble:?}");
        let usable = if trouble.is_lost() {
            rescue::newest_usable(&folder)
        } else {
            Usable::None
        };
        let (mut text, buttons) = question(&words, &trouble, &usable);
        if let Some(why) = problem.take() {
            let failed = words.with("rescue.didNotWork", &[("why", &why)]);
            text = format!("{failed}\n\n{text}");
        }
        let done = match (ask(app, text, buttons), &usable) {
            (Do::OpenFolder, _) => {
                let folder = path.parent().unwrap_or(&path).to_string_lossy();
                if let Err(e) = app.opener().open_path(folder, None::<&str>) {
                    problem = Some(e.to_string());
                }
                continue;
            }
            (Do::TryAgain, _) => None,
            (Do::StartEmpty, _) => match start_empty(app, &words, &path) {
                Some(done) => Some(done),
                None => continue,
            },
            (Do::Restore, Usable::Newest(backup)) => {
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
        let words = Words {
            language: "en".into(),
        };
        let first = |kind, usable: &Usable| {
            let (text, buttons) = question(&words, &Trouble::new(kind, "why"), usable);
            assert!(text.contains("delete"));
            assert_eq!(buttons.last().unwrap().0, Do::Quit);
            buttons[0].0
        };
        let (_, buttons) = question(&words, &Trouble::new(Kind::Damaged, "why"), &backup);
        assert!(buttons[0].1.starts_with("Restore the backup of "));
        for kind in [Kind::Damaged, Kind::Missing, Kind::Failed] {
            assert_eq!(first(kind, &backup), Do::Restore);
            assert_eq!(first(kind, &Usable::None), Do::StartEmpty);
            assert_eq!(first(kind, &Usable::Unknown("full".into())), Do::TryAgain);
        }
        for kind in [Kind::Locked, Kind::NotAllowed, Kind::Full, Kind::Unreadable] {
            assert_eq!(first(kind, &backup), Do::TryAgain);
        }
        assert_eq!(first(Kind::Newer, &backup), Do::OpenFolder);
    }
}
