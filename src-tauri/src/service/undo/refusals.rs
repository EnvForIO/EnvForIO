//! Why a change cannot be undone now, in words the user can act on. What the
//! database would only call a broken rule is found here before it is tried.

use rusqlite::types::Value;
use rusqlite::{params, Connection, OptionalExtension};

use super::edited::{Edited, Lost};
use super::removed::Removed;
use super::rows::{noun, read, Reference};
use super::{Change, Did, UndoStack};
use crate::errors::{AppError, AppResult, Said};
use crate::language;
use crate::service::submissions::projects::venue_by_id;

/// Puts the name of a change into the text: "Delete task". It is a text of
/// its own, "undo.what.Delete task".
pub(super) fn naming(said: Said, value: &str, label: &str) -> Said {
    let key = format!("undo.what.{label}");
    match language::has(&key) {
        true => said.with_words(value, key.as_str()),
        false => said.with(value, label),
    }
}

fn first(label: &str) -> AppError {
    naming(Said::new("error.undo.first"), "change", label).into()
}

/// It cannot go back to something deleted that will not come back either.
pub(super) fn without_its(what: Said, table: &str) -> AppError {
    AppError::refused("error.undo.withoutIts")
        .with_words("what", what)
        .with_words("parent", noun(table))
}

/// `what` is not there to be taken away.
pub(super) fn gone(what: Said) -> AppError {
    AppError::refused("error.undo.gone").with_words("what", what)
}

/// A step that planned a paper comes back, but the idea that went with it was
/// moved again since. Undo leaves it where the user put it, so the paper would
/// have the step and no plan.
pub(super) fn check_plan(tx: &Connection, change: &Change) -> AppResult<()> {
    let project = change.did.iter().find_map(|did| match did {
        Did::Removed(removed) => {
            let step = removed
                .rows
                .first()
                .filter(|row| row.idea_of_step().is_some());
            step.and_then(|step| step.get("project_id"))
        }
        _ => None,
    });
    let Some(Value::Integer(planned)) = project else {
        return Ok(());
    };
    for did in &change.did {
        let Did::Edited(edited) = did else { continue };
        if let Some((idea, now)) = edited.moved_again(tx)? {
            let error = match now {
                Some(id) => {
                    AppError::refused("error.undo.ideaMoved").with_words("place", name(tx, id)?)
                }
                None => AppError::refused("error.undo.ideaOut"),
            };
            return Err(error
                .with_words("idea", idea)
                .with_words("planned", name(tx, *planned)?));
        }
    }
    Ok(())
}

fn name(tx: &Connection, project: i64) -> AppResult<Said> {
    let row = read(tx, "projects", project)?;
    Ok(row.map_or("error.undo.deletedProject".into(), |row| row.called()))
}

impl UndoStack {
    /// Not before a later deletion of something it is connected to.
    pub(super) fn check_order(&self, change: &Change, removed: &Removed) -> AppResult<()> {
        // One that failed may never come back: do without it.
        for later in self
            .changes
            .iter()
            .filter(|c| c.id > change.id && !c.failed)
        {
            let needs = |did: &Did| matches!(did, Did::Removed(other) if removed.needs(other));
            if later.did.iter().any(needs) {
                return Err(first(&later.label));
            }
        }
        Ok(())
    }

    /// An edit cannot point to a row again that was deleted after it.
    pub(super) fn check_there(
        &self,
        tx: &Connection,
        edited: &mut Edited,
        references: &[Reference],
    ) -> AppResult<()> {
        let Some(Lost { of, table, id }) = edited.lost(tx, references)? else {
            return Ok(());
        };
        let has_it = |did: &Did| matches!(did, Did::Removed(removed) if removed.has(&table, id));
        let deletion = self.changes.iter().rev().find(|c| c.did.iter().any(has_it));
        if let Some(deletion) = deletion.filter(|c| !c.failed) {
            return Err(first(&deletion.label));
        }
        edited.forget(&table, id);
        match (of, edited.lost(tx, references)?) {
            (Some(of), Some(_)) => Err(without_its(of, &table)),
            _ => Ok(()),
        }
    }

    /// A conference has one project. It may have been planned again since its
    /// project was deleted.
    pub(super) fn check_conference(&self, tx: &Connection, removed: &Removed) -> AppResult<()> {
        for row in &removed.rows {
            if row.table != "conference_projects" {
                continue;
            }
            let now: Option<(i64, String)> = tx
                .query_row(
                    "SELECT p.id, p.name FROM conference_projects c
                       JOIN projects p ON p.id = c.project_id WHERE c.edition_id = ?1",
                    params![row.get("edition_id")],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let Some((project, name)) = now else {
                continue;
            };
            let venue = venue_by_id(tx, project)?;
            for later in self.changes.iter().rev() {
                if later.only_made(tx, project)? {
                    let said = Said::new("error.undo.plannedAgain").with("venue", venue);
                    return Err(naming(said, "change", &later.label).into());
                }
            }
            return Err(AppError::refused("error.undo.otherProject")
                .with("venue", venue)
                .with("name", name));
        }
        Ok(())
    }
}

impl Change {
    /// Did it make this project, and would undoing it take it away again?
    fn only_made(&self, tx: &Connection, project: i64) -> AppResult<bool> {
        for did in &self.did {
            let is_it = match did {
                Did::Edited(edited) => edited.made_unused(tx, "projects", project)?,
                Did::Restored(roots, _) => roots
                    .iter()
                    .any(|key| key.table == "projects" && key.id == project),
                Did::Removed(_) => false,
            };
            if is_it {
                return Ok(true);
            }
        }
        Ok(false)
    }
}
