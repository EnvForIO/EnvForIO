//! Undo, for changes that have a line of a note in them too. The line goes
//! first, without the database: it is the part that another program can have
//! changed since. Then all the rest goes back, or nothing does.

use std::sync::{Mutex, PoisonError};

use chrono::NaiveDate;

use crate::config::AppState;
use crate::errors::AppResult;
use crate::service::notes::Notes;
use crate::service::undo::Undone;

/// One after the other: two at once would take the same change.
static ONE: Mutex<()> = Mutex::new(());

/// Undoes the change `id`, or the last one. None when there is none.
pub fn undo(
    state: &AppState,
    notes: Option<&Notes>,
    id: Option<i64>,
    today: NaiveDate,
) -> AppResult<Option<Undone>> {
    let _one = ONE.lock().unwrap_or_else(PoisonError::into_inner);
    let is_last = id.is_none();
    let (id, line) = {
        let mut stack = state.undo_stack();
        let Some(id) = id.or_else(|| stack.next()) else {
            return Ok(None);
        };
        (id, stack.line_of(id))
    };
    // The next Ctrl+Z goes on with the change before it.
    let pass_over = || {
        if is_last {
            state.undo_stack().failed(id);
        }
    };
    let back = match (&line, notes) {
        (Some(line), Some(notes)) => match notes.put_back(line, today) {
            Ok(back) => Some(back),
            Err(e) => {
                pass_over();
                return Err(e);
            }
        },
        _ => None,
    };
    let result = {
        let mut db = state.db();
        let mut stack = state.undo_stack();
        stack.undo_with_line(&mut db, id, back.clone())
    };
    if result.is_err() {
        pass_over();
    }
    if let (Err(_), Some(back), Some(notes)) = (&result, back, notes) {
        if let Err(e) = notes.put_back(&back, today) {
            log::error!("a line went back without its task: {e}");
        }
    }
    result.map(Some)
}
