//! The user's own CSS: one file, `css/style.css` in the app data folder, that
//! every window puts on top of the app's look (`src/lib/own-css`).
//!
//! It must never keep the user out of EnvForIO:
//! - a sheet with a mistake is not used, see `check.rs`;
//! - nothing in it can load anything, see `tokens.rs`;
//! - a new sheet is on trial until the main window says that its page can be
//!   used. If that does not come, because the page hangs or the app was ended
//!   by force, the sheet is off, at the next start too;
//! - EnvForIO can start without it once: Shift held, or the tray's menu.
//!
//! Whether it is on is kept here and not in the preferences: a window saves
//! those as a whole, and could turn on again what was just turned off.

mod check;
mod tokens;

use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime};

use serde::{Deserialize, Serialize};

use self::check::check;
use crate::entity::style::{Hidden, OwnCss};
use crate::errors::{AppError, AppResult, Said};

const FILE: &str = "style.css";
const EXAMPLE: &str = include_str!("example.css");
const LARGEST: u64 = 1024 * 1024; // bytes
/// As long as a window has to start, see index.html.
const TRIAL: Duration = Duration::from_secs(15);
/// The user may well quit before a page has said that it works.
const QUICK_EXIT: Duration = Duration::from_secs(8);

/// A sheet that was found to be of no use, by its stamp.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Bad {
    stamp: String,
    why: Said,
}

/// `own-css.json` in the app data folder.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    is_on: bool,
    /// Asked for in the tray's menu; counts for one start.
    skips_next: bool,
    /// The stamp of the sheet that a window has and has not yet spoken well of.
    trying: Option<String>,
    bad: Option<Bad>,
}

/// The file as last read.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Sheet {
    stamp: String,
    css: Result<check::Checked, Said>,
}

/// When and how long the file is: a change shows in it.
type Seen = Option<(SystemTime, u64)>;

struct Inner {
    kept: Kept,
    is_without: bool, // this once
    sheet: Option<Sheet>,
    read_at: Option<i64>, // ms
    seen: Seen,
    settling: Option<Seen>, // a change that may not be written to its end
    trial: Option<Instant>,
    works: Option<String>, // the stamp of a sheet that passed
}

pub struct OwnStyle {
    folder: PathBuf,
    kept_in: PathBuf,
    inner: Mutex<Inner>,
}

/// The same in every start with the same EnvForIO. Another one may count
/// differently, and only tries the sheet anew.
fn stamp_of(css: &str) -> String {
    let mut hasher = DefaultHasher::new();
    css.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

fn seen(path: &Path) -> Seen {
    let about = fs::metadata(path).ok()?;
    Some((about.modified().ok()?, about.len()))
}

/// None while another program holds the file, or there is none.
fn read(path: &Path) -> Option<Sheet> {
    let trouble = |key: &str| Sheet {
        stamp: String::new(),
        css: Err(Said::new(key)),
    };
    let about = match fs::metadata(path) {
        Ok(about) => about,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Some(trouble("look.css.missing"));
        }
        Err(_) => return None,
    };
    if about.len() > LARGEST {
        return Some(trouble("look.css.tooLarge"));
    }
    let bytes = fs::read(path).ok()?;
    // Also what Notepad calls "Unicode": the mark at its start says which.
    let (text, ..) = encoding_rs::UTF_8.decode(&bytes);
    Some(Sheet {
        stamp: stamp_of(&text),
        css: check(&text),
    })
}

impl Inner {
    /// What keeps the sheet from being used.
    fn trouble(&self) -> Option<Said> {
        if !self.kept.is_on {
            return None;
        }
        if self.is_without {
            return Some(Said::new("look.css.without"));
        }
        let sheet = self.sheet.as_ref()?;
        if let Err(why) = &sheet.css {
            return Some(why.clone());
        }
        let bad = self.kept.bad.as_ref();
        bad.filter(|bad| bad.stamp == sheet.stamp)
            .map(|bad| bad.why.clone())
    }

    fn end_trial(&mut self) {
        self.trial = None;
        self.kept.trying = None;
    }

    fn turn_off(&mut self, why: Said) {
        if let Some(sheet) = &self.sheet {
            let stamp = sheet.stamp.clone();
            self.kept.bad = Some(Bad { stamp, why });
        }
        self.end_trial();
    }
}

impl OwnStyle {
    /// `asks_without`: Shift was held.
    pub fn open(app_data: &Path, asks_without: bool, now: i64) -> Self {
        let kept_in = app_data.join("own-css.json");
        let kept = fs::read_to_string(&kept_in).unwrap_or_default();
        let mut kept: Kept = serde_json::from_str(&kept).unwrap_or_default();
        let is_without = asks_without || kept.skips_next;
        // The last start did not get to a page that could be used.
        if let Some(stamp) = kept.trying.take().filter(|_| !is_without) {
            let why = Said::new("look.css.notReached");
            kept.bad = Some(Bad { stamp, why });
        }
        kept.skips_next = false;
        let style = Self {
            folder: app_data.join("css"),
            kept_in,
            inner: Mutex::new(Inner {
                kept,
                is_without,
                sheet: None,
                read_at: None,
                seen: None,
                settling: None,
                trial: None,
                works: None,
            }),
        };
        let mut inner = style.lock();
        if inner.kept.is_on || is_without {
            style.keep(&inner.kept);
        }
        if inner.kept.is_on {
            style.read_again(&mut inner, now);
        }
        drop(inner);
        style
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn file(&self) -> PathBuf {
        self.folder.join(FILE)
    }

    fn keep(&self, kept: &Kept) {
        let json = serde_json::to_string_pretty(kept).expect("plain data");
        let beside = self.kept_in.with_extension("tmp");
        let saved = fs::write(&beside, json).and_then(|()| fs::rename(&beside, &self.kept_in));
        if let Err(e) = saved {
            log::error!("own CSS: its state was not saved: {e}");
        }
    }

    /// Whether what a window has to show is another thing now.
    fn read_again(&self, inner: &mut Inner, now: i64) -> bool {
        let at = seen(&self.file());
        let Some(sheet) = read(&self.file()) else {
            return false; // held by another program: the next look
        };
        inner.seen = at;
        if inner.sheet.as_ref() == Some(&sheet) {
            return false;
        }
        inner.end_trial();
        inner.sheet = Some(sheet);
        inner.read_at = Some(now);
        true
    }

    /// For Settings, and for a window that is to look like it.
    pub fn state(&self) -> OwnCss {
        let inner = self.lock();
        let trouble = inner.trouble();
        let is_on = inner.kept.is_on && trouble.is_none();
        let sheet = inner.sheet.as_ref().filter(|_| is_on);
        let checked = sheet.and_then(|sheet| sheet.css.as_ref().ok());
        OwnCss {
            is_on,
            css: checked.map(|checked| checked.css.clone()),
            stamp: sheet.map(|sheet| sheet.stamp.clone()),
            left_out: checked.and_then(|checked| checked.left_out),
            read_at: inner.read_at.filter(|_| is_on),
            trouble,
            folder: self.folder.to_string_lossy().into_owned(),
        }
    }

    /// The main window is given the sheet: it is on trial, unless it is known
    /// to work.
    pub fn begin_trial(&self, now: Instant) {
        let mut inner = self.lock();
        if inner.trial.is_some() || inner.trouble().is_some() || !inner.kept.is_on {
            return;
        }
        let stamp = inner.sheet.as_ref().map(|sheet| sheet.stamp.clone());
        let Some(stamp) = stamp.filter(|stamp| inner.works.as_ref() != Some(stamp)) else {
            return;
        };
        inner.trial = Some(now);
        inner.kept.trying = Some(stamp);
        self.keep(&inner.kept);
    }

    /// The page can be used with the sheet `stamp`.
    pub fn works(&self, stamp: &str) {
        let mut inner = self.lock();
        if inner.kept.trying.as_deref() == Some(stamp) {
            inner.end_trial();
            inner.works = Some(stamp.into());
            self.keep(&inner.kept);
        }
    }

    /// The page cannot be used with it: "It hides the sidebar."
    pub fn fails(&self, stamp: &str, hidden: Hidden) -> bool {
        let mut inner = self.lock();
        let is_shown = inner.sheet.as_ref().is_some_and(|s| s.stamp == stamp);
        if !is_shown || inner.trouble().is_some() {
            return false;
        }
        inner.turn_off(Said::new(hidden.key()));
        self.keep(&inner.kept);
        true
    }

    /// Looks whether the file was saved, and whether a trial takes too long.
    /// Gives whether the windows have to be told.
    pub fn look(&self, now: Instant, ms: i64) -> bool {
        let mut inner = self.lock();
        if !inner.kept.is_on || inner.is_without {
            return false;
        }
        if inner.trial.is_some_and(|since| now - since > TRIAL) {
            inner.turn_off(Said::new("look.css.notReached"));
            self.keep(&inner.kept);
            return true;
        }
        let at = seen(&self.file());
        if at == inner.seen {
            inner.settling = None;
            return false;
        }
        // Twice the same: it is written to its end.
        if inner.settling != Some(at) {
            inner.settling = Some(at);
            return false;
        }
        self.read_again(&mut inner, ms)
    }

    pub fn is_without(&self) -> bool {
        self.lock().is_without
    }

    /// On, or tried again; or off.
    pub fn turn(&self, is_on: bool, now: i64) -> AppResult<()> {
        if is_on {
            self.make_file()?;
        }
        let mut inner = self.lock();
        inner.kept.is_on = is_on;
        inner.kept.bad = None;
        inner.is_without = false;
        inner.end_trial();
        if is_on {
            self.read_again(&mut inner, now);
        }
        self.keep(&inner.kept);
        Ok(())
    }

    /// The folder, with an example in it if it has no file yet.
    pub fn make_file(&self) -> AppResult<PathBuf> {
        let failed = |e: std::io::Error| AppError::refused("error.css.folder").with("why", e);
        fs::create_dir_all(&self.folder).map_err(failed)?;
        let mut new = fs::OpenOptions::new();
        match new.write(true).create_new(true).open(self.file()) {
            Ok(mut file) => std::io::Write::write_all(&mut file, EXAMPLE.as_bytes()),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Ok(()),
            Err(e) => Err(e),
        }
        .map_err(failed)?;
        Ok(self.folder.clone())
    }

    /// The next start is without it, once.
    pub fn skip_next(&self) {
        let mut inner = self.lock();
        inner.kept.skips_next = true;
        inner.end_trial();
        self.keep(&inner.kept);
    }

    /// EnvForIO ends as it should. A page that has not spoken for long hangs;
    /// one that is only new has done nothing wrong.
    pub fn end(&self, now: Instant) {
        let mut inner = self.lock();
        if inner.trial.is_some_and(|since| now - since < QUICK_EXIT) {
            inner.end_trial();
            self.keep(&inner.kept);
        }
    }
}

#[cfg(test)]
mod tests;
