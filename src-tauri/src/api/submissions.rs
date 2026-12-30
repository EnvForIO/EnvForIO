//! Submission commands; the work is in `service::submissions`. Nothing here
//! contacts a submission site.

use chrono::{Local, NaiveDate};
use rusqlite::Connection;
use tauri::State;

use crate::config::AppState;
use crate::domain::day::day_of_ms;
use crate::domain::submission::reading;
use crate::entity::submission::{
    FoundReview, NewPoint, NewSubmission, NextVenue, Noted, NotedSubmission, PlannedNext,
    PointChange, Review, ReviewChange, ReviewDraft, ReviewPoint, Reviews, Step, Submission,
    SubmissionChange, SubmissionDate, SubmissionDateInput, SubmissionEvent, SubmissionNews,
    VenueGuess, VenueKind,
};
use crate::errors::{AppError, AppResult};
use crate::service::submissions::{
    again, aside, history, mutation, news, noting, own_dates, planning, points, projects, query,
    reminders, reviews, tasks, texts, venues,
};

/// EnvForIO's day, and Unix ms.
fn now() -> (NaiveDate, i64) {
    let now = Local::now().timestamp_millis();
    (day_of_ms(now), now)
}

/// A change to a submission or anything of it, and its id for undo.
fn changing_with_undo<T>(
    state: &AppState,
    label: &str,
    submission: i64,
    change: impl FnOnce(&Connection) -> AppResult<T>,
) -> AppResult<(T, Option<i64>)> {
    let touched = query::touched(&state.db(), submission)?;
    state.changing_rows(label, &touched.tasks, &touched.rows, |db| change(db))
}

fn changing<T>(
    state: &AppState,
    label: &str,
    submission: i64,
    change: impl FnOnce(&Connection) -> AppResult<T>,
) -> AppResult<T> {
    changing_with_undo(state, label, submission, change).map(|(done, _)| done)
}

/// Texts that nothing holds any more go at the next start. It never fails a
/// change that is made already.
pub(super) fn forget_unused(state: &AppState, db: &Connection) {
    let marked = texts::used(db).and_then(|used| state.reviews.after_change(&used));
    if let Err(e) = marked {
        log::warn!("the texts of reviews were not looked through: {e}");
    }
}

/// All of them, those that no longer count too; the last sent first.
#[tauri::command]
#[specta::specta]
pub fn list_submissions(state: State<'_, AppState>) -> AppResult<Vec<Submission>> {
    query::list(&state.db())
}

#[tauri::command]
#[specta::specta]
pub fn get_submission(state: State<'_, AppState>, id: i64) -> AppResult<Submission> {
    query::get(&state.db(), id)
}

#[tauri::command]
#[specta::specta]
pub fn add_submission(state: State<'_, AppState>, sent: NewSubmission) -> AppResult<Submission> {
    let (today, now) = now();
    // The one before it changes too: its reply is no longer due.
    let touched = match sent.previous_id {
        Some(previous) => query::touched(&state.db(), previous)?,
        None => query::Touched::default(),
    };
    let add = |db: &mut Connection| {
        let id = mutation::add(db, &state.reviews, &sent, today, now)?;
        query::get(db, id)
    };
    let (sent, _) = state.changing_rows("Add submission", &touched.tasks, &touched.rows, add)?;
    Ok(sent)
}

#[tauri::command]
#[specta::specta]
pub fn change_submission(
    state: State<'_, AppState>,
    id: i64,
    change: SubmissionChange,
) -> AppResult<Submission> {
    let (today, now) = now();
    changing(&state, "Edit submission", id, |db| {
        reminders::while_changing(db, id, today, now, || {
            mutation::change(db, id, &change, today)
        })?;
        query::get(db, id)
    })
}

/// What Undo calls a step: "Undone: Mark rebuttal as sent (...)", as its
/// button is called.
fn step_label(step: &Step, venue: VenueKind) -> &'static str {
    let is_journal = venue == VenueKind::Journal;
    match step {
        Step::NoChange => "Note no change",
        Step::WithEditor => "Note that the editor has it",
        Step::InReview => "Note that it is in review",
        Step::ReviewsOut { .. } => "Note that reviews are out",
        Step::ReplySent if is_journal => "Mark reply as sent",
        Step::ReplySent => "Mark rebuttal as sent",
        Step::RevisionAsked { .. } => "Note that a revision is asked for",
        Step::RevisionSent if is_journal => "Mark response letter as sent",
        Step::RevisionSent => "Mark revision as sent",
        Step::Accepted { .. } => "Note the acceptance",
        Step::FinalSent if is_journal => "Mark final files as sent",
        Step::FinalSent => "Mark camera-ready as sent",
        Step::Rejected { .. } => "Note the rejection",
        Step::Withdrawn => "Note the withdrawal",
        Step::LetRest => "Let it rest",
        Step::Planned { .. } => "Plan for another venue",
        Step::WroteToEditor => "Note that I wrote to the editor",
        Step::Coauthor { has_it: true } => "Leave it to a coauthor",
        Step::Coauthor { has_it: false } => "Take it back from a coauthor",
    }
}

/// Notes what the site says now, or what the user did.
#[tauri::command]
#[specta::specta]
pub fn note_submission(
    state: State<'_, AppState>,
    id: i64,
    noted: Noted,
) -> AppResult<NotedSubmission> {
    let (today, now) = now();
    if matches!(noted.step, Step::Planned { .. }) {
        return Err(AppError::invalid("a plan is made with its project")); // `plan_next_venue`
    }
    let label = step_label(&noted.step, query::get(&state.db(), id)?.kind);
    let (submission, undo) = changing_with_undo(&state, label, id, |db| {
        reminders::while_changing(db, id, today, now, || {
            noting::note(db, id, &noted, today, now)
        })?;
        query::get(db, id)
    })?;
    Ok(NotedSubmission { submission, undo })
}

/// Saves a date of the user's own, a new one or the one with `id`, and notes
/// the step that sent what it was for: one change, with one Undo.
#[tauri::command]
#[specta::specta]
pub fn send_submission_date(
    state: State<'_, AppState>,
    submission_id: i64,
    id: Option<i64>,
    date: SubmissionDateInput,
    noted: Noted,
) -> AppResult<NotedSubmission> {
    let (today, now) = now();
    let label = step_label(&noted.step, query::get(&state.db(), submission_id)?.kind);
    let (submission, undo) = changing_with_undo(&state, label, submission_id, |db| {
        reminders::while_changing(db, submission_id, today, now, || {
            noting::send_date(db, submission_id, id, &date, &noted, today, now)
        })?;
        query::get(db, submission_id)
    })?;
    Ok(NotedSubmission { submission, undo })
}

/// Plans a paper that was turned down for its next venue: the project, the
/// idea and the history in one change.
#[tauri::command]
#[specta::specta]
pub fn plan_next_venue(
    state: State<'_, AppState>,
    id: i64,
    next: NextVenue,
) -> AppResult<PlannedNext> {
    let (today, now) = now();
    let touched = planning::touched_by_plan(&state.db(), id, &next)?;
    let label = match next.template.as_str() {
        "journal" => "Plan for a journal",
        "conference" => "Plan for a conference",
        _ => "Plan for another venue",
    };
    let ((project_id, venue), undo) =
        state.changing_rows(label, &touched.tasks, &touched.rows, |db| {
            let project = planning::plan(db, id, &next, today, now)?;
            Ok((project, projects::venue_by_id(db, project)?))
        })?;
    Ok(PlannedNext {
        project_id,
        venue,
        undo,
    })
}

/// Returns the change's id, for Undo.
#[tauri::command]
#[specta::specta]
pub fn delete_submission(state: State<'_, AppState>, id: i64) -> AppResult<i64> {
    let task = tasks::of_deleted(&state.db(), id)?;
    let parts: [(&str, &[i64]); 2] = [("submissions", &[id]), ("tasks", task.as_slice())];
    let moved = planning::touched_by_deleting(&state.db(), id)?;
    let moved = (&moved.tasks[..], &moved.rows[..]);
    let change = state.removing_and_moving("Delete submission", &parts, moved, |db| {
        mutation::delete(db, id, task)
    })?;
    forget_unused(&state, &state.db());
    Ok(change)
}

#[tauri::command]
#[specta::specta]
pub fn list_submission_events(
    state: State<'_, AppState>,
    id: i64,
) -> AppResult<Vec<SubmissionEvent>> {
    query::events(&state.db(), id)
}

#[tauri::command]
#[specta::specta]
pub fn guess_venue(state: State<'_, AppState>, venue: String) -> AppResult<VenueGuess> {
    venues::guess(&state.db(), &venue)
}

// ---------------------------------------------------------------------------
// Dates and the history

#[tauri::command]
#[specta::specta]
pub fn add_submission_date(
    state: State<'_, AppState>,
    submission_id: i64,
    date: SubmissionDateInput,
) -> AppResult<SubmissionDate> {
    let (today, now) = now();
    changing(&state, "Add date", submission_id, |db| {
        let id = reminders::while_changing(db, submission_id, today, now, || {
            own_dates::add(db, submission_id, &date, today)
        })?;
        own_dates::get(db, id)
    })
}

#[tauri::command]
#[specta::specta]
pub fn change_submission_date(
    state: State<'_, AppState>,
    id: i64,
    date: SubmissionDateInput,
) -> AppResult<SubmissionDate> {
    let (today, now) = now();
    let submission = own_dates::get(&state.db(), id)?.submission_id;
    changing(&state, "Edit date", submission, |db| {
        reminders::while_changing(db, submission, today, now, || {
            own_dates::change(db, id, &date, today)
        })?;
        own_dates::get(db, id)
    })
}

/// Returns the change's id, for Undo.
#[tauri::command]
#[specta::specta]
pub fn delete_submission_date(state: State<'_, AppState>, id: i64) -> AppResult<i64> {
    state.removing("Delete date", "submission_dates", id, |db| {
        own_dates::delete(db, id)
    })
}

/// Another day for a step that was noted, other words for its decision, and
/// another date for what it asked: None is no date.
#[tauri::command]
#[specta::specta]
pub fn change_submission_event(
    state: State<'_, AppState>,
    id: i64,
    date: String,
    decision: String,
    due_at: Option<i64>,
) -> AppResult<SubmissionEvent> {
    let (today, now) = now();
    let submission = history::submission_of_event(&state.db(), id)?;
    changing(&state, "Edit history", submission, |db| {
        reminders::while_changing(db, submission, today, now, || {
            history::change_event(db, id, &date, &decision, due_at, today)
        })?;
        let changed = query::events(db, submission)?.into_iter();
        let mut changed = changed.filter(|event| event.id == id);
        changed
            .next()
            .ok_or_else(|| AppError::not_found("step", id))
    })
}

/// Deletes a step noted by mistake: the paper is as if it had never been
/// noted. Returns the change's id, for Undo.
#[tauri::command]
#[specta::specta]
pub fn delete_submission_event(state: State<'_, AppState>, id: i64) -> AppResult<i64> {
    let (today, now) = now();
    let submission = history::submission_of_event(&state.db(), id)?;
    let touched = planning::touched_by_step(&state.db(), submission, id)?;
    let delete = |db: &mut Connection| {
        reminders::while_changing(db, submission, today, now, || again::delete(db, id, today))
    };
    let (_, undo) = state.changing_rows("Delete step", &touched.tasks, &touched.rows, delete)?;
    undo.ok_or_else(|| {
        AppError::invalid("this step was deleted already, so there is nothing left to do")
    })
}

// ---------------------------------------------------------------------------
// Reviews

/// Reads reviewers and scores out of a pasted text; keeps nothing.
#[tauri::command]
#[specta::specta]
pub fn read_reviews(_state: State<'_, AppState>, text: String) -> AppResult<Vec<ReviewDraft>> {
    Ok(reading::read(&text))
}

#[tauri::command]
#[specta::specta]
pub fn get_reviews(state: State<'_, AppState>, submission_id: i64) -> AppResult<Reviews> {
    reviews::list(&state.db(), &state.reviews, submission_id)
}

#[tauri::command]
#[specta::specta]
pub fn add_reviews(
    state: State<'_, AppState>,
    submission_id: i64,
    reviews: Vec<ReviewDraft>,
) -> AppResult<Reviews> {
    let (_, now) = now();
    changing(&state, "Add reviews", submission_id, |db| {
        reviews::add(db, &state.reviews, submission_id, &reviews, now)?;
        reviews::list(db, &state.reviews, submission_id)
    })
}

/// Keeps pasted reviews: `added` are new, `found` are there already. One undo
/// step; returns the change's id for it, None when nothing changed.
#[tauri::command]
#[specta::specta]
pub fn keep_reviews(
    state: State<'_, AppState>,
    submission_id: i64,
    added: Vec<ReviewDraft>,
    found: Vec<FoundReview>,
) -> AppResult<Option<i64>> {
    let (today, now) = now();
    let kept = changing_with_undo(&state, "Add reviews", submission_id, |db| {
        let texts = &state.reviews;
        reviews::keep(db, texts, submission_id, &added, &found, today, now)
    });
    // The words of an earlier version, or of what was not kept after all.
    forget_unused(&state, &state.db());
    kept.map(|(_, undo)| undo)
}

#[tauri::command]
#[specta::specta]
pub fn change_review(
    state: State<'_, AppState>,
    id: i64,
    change: ReviewChange,
) -> AppResult<Review> {
    let submission = reviews::submission_of(&state.db(), id)?;
    let (today, _) = now();
    let review = changing(&state, "Edit review", submission, |db| {
        reviews::change(db, &state.reviews, id, &change, today)?;
        reviews::get(db, &state.reviews, id)
    })?;
    if matches!(change, ReviewChange::Text(_)) {
        forget_unused(&state, &state.db());
    }
    Ok(review)
}

#[tauri::command]
#[specta::specta]
pub fn delete_review(state: State<'_, AppState>, id: i64) -> AppResult<i64> {
    let change = state.removing("Delete review", "submission_reviews", id, |db| {
        reviews::delete(db, id)
    })?;
    forget_unused(&state, &state.db());
    Ok(change)
}

/// The words of the reviews and the passages; scores, points and replies stay.
#[tauri::command]
#[specta::specta]
pub fn delete_review_texts(state: State<'_, AppState>, submission_id: i64) -> AppResult<Reviews> {
    let left = changing(&state, "Delete the review texts", submission_id, |db| {
        reviews::delete_texts(db, submission_id)?;
        reviews::list(db, &state.reviews, submission_id)
    })?;
    forget_unused(&state, &state.db());
    Ok(left)
}

/// The file with the words of reviews was damaged and is kept here now. Only
/// the first time this is asked.
#[tauri::command]
#[specta::specta]
pub fn take_lost_reviews(state: State<'_, AppState>) -> AppResult<Option<String>> {
    aside::take_untold(&state.db(), &texts::beside(&state.database))
}

// ---------------------------------------------------------------------------
// Points

#[tauri::command]
#[specta::specta]
pub fn add_point(state: State<'_, AppState>, point: NewPoint) -> AppResult<ReviewPoint> {
    changing(&state, "Add point", point.submission_id, |db| {
        let id = points::add(db, &state.reviews, &point)?;
        points::get(db, &state.reviews, id)
    })
}

#[tauri::command]
#[specta::specta]
pub fn change_point(
    state: State<'_, AppState>,
    id: i64,
    change: PointChange,
) -> AppResult<ReviewPoint> {
    if change == PointChange::AsTask(false) {
        remove_task(&state, id)?;
        return points::get(&state.db(), &state.reviews, id);
    }
    let submission = points::submission_of(&state.db(), id)?;
    let point = changing(&state, "Edit point", submission, |db| {
        points::change(db, Some(&state.reviews), id, &change)?;
        points::get(db, &state.reviews, id)
    })?;
    if matches!(change, PointChange::Quote(_)) {
        forget_unused(&state, &state.db());
    }
    Ok(point)
}

/// Returns the change's id, for Undo; none if there was no task.
#[tauri::command]
#[specta::specta]
pub fn delete_task_of_point(state: State<'_, AppState>, id: i64) -> AppResult<Option<i64>> {
    remove_task(&state, id)
}

fn remove_task(state: &AppState, point: i64) -> AppResult<Option<i64>> {
    // First the task, then the change: each takes the database's lock.
    let task = tasks::to_take(&state.db(), point)?;
    let Some(task) = task else {
        return Ok(None);
    };
    let change = state.removing_tasks("Delete task of point", &[task], |db| {
        crate::service::tasks::mutation::delete(db, task)
    })?;
    Ok(Some(change))
}

#[tauri::command]
#[specta::specta]
pub fn delete_point(state: State<'_, AppState>, id: i64) -> AppResult<i64> {
    let task = tasks::to_take(&state.db(), id)?;
    let parts: [(&str, &[i64]); 2] = [("review_points", &[id]), ("tasks", task.as_slice())];
    let change = state.removing_parts("Delete point", &parts, |db| points::delete(db, id, task))?;
    forget_unused(&state, &state.db());
    Ok(change)
}

#[tauri::command]
#[specta::specta]
pub fn move_points(state: State<'_, AppState>, submission_id: i64, ids: Vec<i64>) -> AppResult<()> {
    changing(&state, "Reorder points", submission_id, |db| {
        points::reorder(db, submission_id, &ids)
    })
}

// ---------------------------------------------------------------------------
// My Day

#[tauri::command]
#[specta::specta]
pub fn get_submission_news(state: State<'_, AppState>) -> AppResult<SubmissionNews> {
    let (today, now) = now();
    news::news(&state.db(), today, now)
}

/// The user does not want to be asked about this project again, or about this
/// idea in it.
#[tauri::command]
#[specta::specta]
pub fn decline_submission(
    state: State<'_, AppState>,
    project_id: i64,
    idea_id: Option<i64>,
) -> AppResult<()> {
    projects::decline(&state.db(), project_id, idea_id)
}

#[cfg(test)]
mod tests;
