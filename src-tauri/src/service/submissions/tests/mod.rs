//! Submissions against the real schema, each change made and undone as the
//! commands do it.

mod deleting;
mod halfway;
mod moving;
mod old_dates;
mod planning;
mod plans;
mod reminders;
mod replies;
mod reviewed;
mod rounds;
mod sending;
mod steps;
mod walk;

use chrono::{Local, NaiveDate, NaiveDateTime, TimeZone};
use rusqlite::Connection;

use super::reminders::while_changing;
use super::texts::Texts;
use super::{
    again, history, mutation, noting, own_dates, planning as plan, points, query, reviews, tasks,
};
use crate::db::open_in_memory;
use crate::entity::submission::*;
use crate::errors::AppResult;
use crate::service::undo::{UndoStack, Undone};

/// Unix ms of a local time, "2026-12-28 10:00".
fn ms(time: &str) -> i64 {
    let time = NaiveDateTime::parse_from_str(time, "%Y-%m-%d %H:%M").unwrap();
    let local = Local.from_local_datetime(&time).earliest().unwrap();
    local.timestamp_millis()
}

/// The app's state, on a day of its own.
struct App {
    db: Connection,
    undo: UndoStack,
    texts: Texts,
    now: i64,
}

impl App {
    fn at(time: &str) -> Self {
        Self {
            db: open_in_memory(),
            undo: UndoStack::default(),
            texts: Texts::in_memory(),
            now: ms(time),
        }
    }

    fn today(&self) -> NaiveDate {
        super::local(self.now).unwrap().date()
    }

    fn changing<T>(
        &mut self,
        of: i64,
        change: impl FnOnce(&Connection, &Texts) -> AppResult<T>,
    ) -> AppResult<T> {
        let touched = query::touched(&self.db, of)?;
        let texts = &self.texts;
        self.undo.change_rows(
            &mut self.db,
            "Change",
            &touched.tasks,
            &touched.rows,
            |db| change(db, texts),
        )
    }

    fn send(&mut self, sent: &NewSubmission) -> AppResult<Submission> {
        let (today, now, texts) = (self.today(), self.now, &self.texts);
        let touched = match sent.previous_id {
            Some(previous) => query::touched(&self.db, previous)?,
            None => query::Touched::default(),
        };
        let add = |db: &mut Connection| {
            let id = mutation::add(db, texts, sent, today, now)?;
            query::get(db, id)
        };
        self.undo
            .change_rows(&mut self.db, "Add", &touched.tasks, &touched.rows, add)
    }

    fn add(&mut self, title: &str, venue: &str, on: &str) -> i64 {
        self.send(&sent(title, venue, on)).unwrap().id
    }

    fn note(&mut self, id: i64, step: Step) -> AppResult<Submission> {
        let (today, now) = (self.today(), self.now);
        let noted = Noted {
            step,
            since: None,
            look_on: None,
        };
        self.changing(id, |db, _| {
            while_changing(db, id, today, now, || {
                noting::note(db, id, &noted, today, now)
            })?;
            query::get(db, id)
        })
    }

    fn change(&mut self, id: i64, change: SubmissionChange) -> AppResult<Submission> {
        let (today, now) = (self.today(), self.now);
        self.changing(id, |db, _| {
            while_changing(db, id, today, now, || {
                mutation::change(db, id, &change, today)
            })?;
            query::get(db, id)
        })
    }

    fn date(&mut self, id: i64, date: SubmissionDateInput) -> AppResult<i64> {
        let (today, now) = (self.today(), self.now);
        self.changing(id, |db, _| {
            while_changing(db, id, today, now, || own_dates::add(db, id, &date, today))
        })
    }

    fn change_date(&mut self, id: i64, date: SubmissionDateInput) -> AppResult<()> {
        let (today, now) = (self.today(), self.now);
        let of = own_dates::get(&self.db, id)?.submission_id;
        self.changing(of, |db, _| {
            while_changing(db, of, today, now, || {
                own_dates::change(db, id, &date, today)
            })
        })
    }

    fn change_event(&mut self, id: i64, date: &str, decision: &str) -> AppResult<()> {
        let sql = "SELECT due_at FROM submission_events WHERE id = ?1 AND what <> 'DueAt'";
        let due = self.db.query_row(sql, [id], |r| r.get(0)).unwrap_or(None);
        self.change_step(id, date, decision, due)
    }

    fn change_step(
        &mut self,
        id: i64,
        date: &str,
        decision: &str,
        due_at: Option<i64>,
    ) -> AppResult<()> {
        let (today, now) = (self.today(), self.now);
        let of = history::submission_of_event(&self.db, id)?;
        self.changing(of, |db, _| {
            while_changing(db, of, today, now, || {
                history::change_event(db, id, date, decision, due_at, today)
            })
        })
    }

    fn delete_step(&mut self, id: i64) -> AppResult<()> {
        let (today, now) = (self.today(), self.now);
        let of = history::submission_of_event(&self.db, id)?;
        let touched = plan::touched_by_step(&self.db, of, id)?;
        let delete = |db: &mut Connection| {
            while_changing(db, of, today, now, || again::delete(db, id, today))
        };
        self.undo
            .change_rows(&mut self.db, "Step", &touched.tasks, &touched.rows, delete)
    }

    fn review(&mut self, id: i64, reviewer: &str, score: f64, text: &str) -> i64 {
        let draft = ReviewDraft {
            reviewer: reviewer.into(),
            is_meta: false,
            recommendation: String::new(),
            score: Some(score),
            score_max: Some(10.0),
            confidence: None,
            confidence_max: None,
            text: text.into(),
        };
        let now = self.now;
        self.changing(id, |db, texts| reviews::add(db, texts, id, &[draft], now))
            .unwrap();
        self.reviews(id).reviews.last().unwrap().id
    }

    fn change_review(&mut self, of: i64, id: i64, change: ReviewChange) -> Review {
        let today = self.today();
        self.changing(of, |db, texts| {
            reviews::change(db, texts, id, &change, today)?;
            reviews::get(db, texts, id)
        })
        .unwrap()
    }

    fn point(&mut self, of: i64, review: Option<i64>, title: &str, quote: &str) -> i64 {
        let new = NewPoint {
            submission_id: of,
            review_id: review,
            title: title.into(),
            quote: quote.into(),
        };
        self.changing(of, |db, texts| points::add(db, texts, &new))
            .unwrap()
    }

    fn change_point(&mut self, id: i64, change: PointChange) -> AppResult<ReviewPoint> {
        if change == PointChange::AsTask(false) {
            if let Some(task) = tasks::to_take(&self.db, id)? {
                self.undo
                    .remove_all(&mut self.db, "Take off", "tasks", &[task], |db| {
                        crate::service::tasks::mutation::delete(db, task)
                    })?;
            }
            return points::get(&self.db, &self.texts, id);
        }
        let of = points::submission_of(&self.db, id)?;
        self.changing(of, |db, texts| {
            points::change(db, Some(texts), id, &change)?;
            points::get(db, texts, id)
        })
    }

    fn delete(&mut self, id: i64) -> i64 {
        let task = tasks::of_deleted(&self.db, id).unwrap();
        let parts: [(&str, &[i64]); 2] = [("submissions", &[id]), ("tasks", task.as_slice())];
        let moved = plan::touched_by_deleting(&self.db, id).unwrap();
        let moved = (&moved.tasks[..], &moved.rows[..]);
        self.undo
            .remove_moving(&mut self.db, "Delete", &parts, moved, |db| {
                mutation::delete(db, id, task)
            })
            .unwrap()
    }

    fn get(&self, id: i64) -> Submission {
        query::get(&self.db, id).unwrap()
    }

    fn reviews(&self, id: i64) -> Reviews {
        reviews::list(&self.db, &self.texts, id).unwrap()
    }

    fn undo(&mut self) -> Undone {
        self.undo.undo(&mut self.db).unwrap().unwrap()
    }

    fn redo(&mut self, undone: &Undone) -> Undone {
        self.undo.undo_one(&mut self.db, undone.back).unwrap()
    }

    /// Every row that submissions have, and the tasks.
    fn everything(&self) -> String {
        let tables = [
            "submissions",
            "submission_events",
            "submission_dates",
            "submission_reviews",
            "review_points",
            "tasks",
        ];
        let mut all = String::new();
        for table in tables {
            let sql = format!("SELECT * FROM {table} ORDER BY id");
            let mut stmt = self.db.prepare(&sql).unwrap();
            let names: Vec<String> = stmt.column_names().map(|c| c.to_string()).collect();
            let mut rows = stmt.query([]).unwrap();
            while let Some(row) = rows.next().unwrap() {
                for (i, name) in names.iter().enumerate() {
                    // Undo leaves the time of the last write.
                    if name != "updated_at" {
                        let value: rusqlite::types::Value = row.get(i).unwrap();
                        all.push_str(&format!("{table}.{name}={value:?} "));
                    }
                }
                all.push('\n');
            }
        }
        all
    }
}

fn sent(title: &str, venue: &str, on: &str) -> NewSubmission {
    NewSubmission {
        title: title.into(),
        venue: venue.into(),
        kind: VenueKind::Conference,
        submitted_on: on.into(),
        publisher: String::new(),
        number: String::new(),
        site: String::new(),
        idea_id: None,
        project_id: None,
        previous_id: None,
        author: AuthorPlace::First,
        is_corresponding: false,
        round: 0,
        decision_on: (None, None),
        dates: Vec::new(),
        to_revise: false,
    }
}

fn out(due: Option<&str>) -> Step {
    Step::ReviewsOut {
        reply: true,
        due_at: due.map(ms),
    }
}

/// A date of the user's own, for the whole day.
fn own(name: &str, day: &str) -> SubmissionDateInput {
    SubmissionDateInput {
        kind: SubmissionDateKind::Other,
        name: name.into(),
        day: day.into(),
        due_at: None,
        done_on: None,
    }
}
