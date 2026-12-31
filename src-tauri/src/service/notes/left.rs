//! Where the user stopped writing: the note changed last, by EnvForIO or by
//! another program, and the last words written. For a change of another
//! program those are the end of the note, as nothing tells the place.

use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::NaiveDate;

use super::{Notes, State};
use crate::domain::notes::templates::is_template;
use crate::domain::notes::{daily, last_words};
use crate::domain::use_times::WEEK;
use crate::entity::note::LastNote;

fn ms(time: SystemTime) -> i64 {
    let since = time.duration_since(UNIX_EPOCH).unwrap_or_default();
    i64::try_from(since.as_millis()).unwrap_or(0)
}

impl State {
    /// Writes down where the typing stopped and what the user was not told
    /// yet, for the next start.
    pub(super) fn remember(&mut self, app_data: &Path) {
        if let Some(folder) = &self.folder {
            self.config.keep_notices(&folder.notices, app_data);
        }
        let written = self.folder.as_mut().and_then(|f| f.written.take());
        if let Some(written) = written {
            self.config.note_written(written, app_data);
        }
    }
}

impl Notes {
    /// The note changed last, if that was in the week before `began`. None
    /// when one was changed since: the user has gone on already. The note of
    /// `today` does not count for that: opening it makes it. A template is
    /// for notes to come, never where one stopped.
    pub fn left(&self, began: i64, today: NaiveDate) -> Option<LastNote> {
        let state = self.state();
        let folder = state.folder.as_ref()?;
        let settings = std::fs::read_to_string(folder.root.join(daily::OBSIDIAN_SETTINGS)).ok();
        let daily = daily::path(settings.as_deref(), today);
        let (path, entry) = folder
            .notes
            .iter()
            .filter(|(path, _)| **path != daily && !is_template(path))
            .max_by_key(|(_, entry)| entry.stat.modified)?;
        let at = ms(entry.stat.modified?);
        if at >= began || at < began - WEEK {
            return None;
        }
        let written = state.config.folders.first()?.written.as_ref();
        let mark = written.filter(|w| w.path == *path).map_or("", |w| &w.mark);
        let left = last_words::left(&entry.body.as_ref()?.text, mark)?;
        Some(LastNote {
            path: path.clone(),
            at,
            words: left.words,
            mark: left.mark,
        })
    }
}
