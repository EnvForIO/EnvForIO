//! A paper sent to a venue: where it is, what the user has to do next, its
//! reviews and the points to answer. Everything is noted by the user. Days
//! are 'YYYY-MM-DD', times Unix milliseconds.

use rusqlite::types::{FromSql, FromSqlError, FromSqlResult, ToSql, ToSqlOutput, ValueRef};
use serde::{Deserialize, Serialize};
use specta::Type;

use super::job::JobIdea;
use crate::entity::conference::RoundRef;
use crate::service::projects::mutation::{PhaseInput, ProjectInput};

/// An enum without data that is stored by its name.
macro_rules! named {
    ($(#[$meta:meta])* $name:ident { $($variant:ident),+ $(,)? }) => {
        $(#[$meta])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
        pub enum $name { $($variant),+ }

        impl $name {
            pub fn as_str(self) -> &'static str {
                match self { $(Self::$variant => stringify!($variant)),+ }
            }
        }

        impl ToSql for $name {
            fn to_sql(&self) -> rusqlite::Result<ToSqlOutput<'_>> {
                Ok(ToSqlOutput::from(self.as_str()))
            }
        }

        impl FromSql for $name {
            fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
                match value.as_str()? {
                    $(stringify!($variant) => Ok(Self::$variant),)+
                    other => Err(FromSqlError::Other(
                        format!("unknown {}: {other}", stringify!($name)).into(),
                    )),
                }
            }
        }
    };
}

named!(VenueKind {
    Conference,
    Journal
});

named!(
    /// Where the user's name stands. Corresponding is told apart from it.
    AuthorPlace {
        First,
        Second,
        Middle,
        Last,
    }
);

named!(SubmissionStage {
    Submitted,
    WithEditor,
    InReview,
    ReviewsOut,
    ReplySent,
    Revision, // asked for
    RevisionSent,
    Decided,
});

named!(VenueOutcome {
    Accepted,
    Rejected,
    Withdrawn,
});

named!(
    /// What the user has to do next.
    Need {
        Reply,
        Revise,
        SendFinal,
        ChooseNext, // rejected: another venue, or let it rest
    }
);

named!(PointState { ToDo, Done, WontDo });

named!(
    /// What a date of the user's is for: something the venue will ask for (a
    /// `Need`), known before it does, or anything else.
    SubmissionDateKind {
        Reply,
        Revise,
        SendFinal,
        Other,
    }
);

/// One paper at one venue, as the list and its page show it.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Submission {
    pub id: i64,
    pub title: String,
    pub venue: String,
    pub kind: VenueKind,
    pub publisher: String, // "" = none said
    pub number: String,
    pub site: String,
    pub idea: Option<JobIdea>,
    pub project_id: Option<i64>,
    /// The one before it, at the venue that turned it down.
    pub previous: Option<OtherSubmission>,
    /// The one after it. Then this one no longer counts.
    pub next: Option<OtherSubmission>,
    pub author: AuthorPlace,
    pub is_corresponding: bool,
    pub submitted_on: String,
    pub stage: SubmissionStage,
    pub stage_since: String,
    pub round: u32,
    pub outcome: Option<VenueOutcome>,
    pub decision: String, // the last one in the venue's words: "Major revision"
    pub dates: Vec<SubmissionDate>, // the user's own, by day
    pub needs: Option<Need>, // also while a coauthor does it
    pub due_at: Option<i64>,
    /// The day to finish on: that of `due_at`, or the one before when it
    /// ends at night.
    pub finish_on: Option<String>,
    pub with_coauthor: bool,
    /// It is the user's turn: something is needed and no coauthor does it.
    pub is_my_turn: bool,
    /// In the totals. Not turned down, withdrawn or sent on.
    pub counts: bool,
    pub noted_at: i64,
    pub look_on: Option<String>,
    pub wrote_editor_on: Option<String>,
    pub reviews_on: Option<String>,
    pub decision_from: Option<String>,
    pub decision_to: Option<String>, // None: one day
    pub reviews_in: Option<u32>,
    pub reviews_of: Option<u32>,
    pub scores: Vec<Score>, // of the last round, one for each review that has one
    pub average: Option<f64>,
    pub score_max: Option<f64>,
    pub overall: Option<f64>,
    pub overall_max: Option<f64>,
    pub note: String,
    pub task_id: Option<i64>,
    /// Turned down, and its idea is in the project of another conference now:
    /// that one, "BETA 2027".
    pub planned_for: Option<String>,
    pub points: u32,
    pub points_done: u32, // answered, or not to be
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OtherSubmission {
    pub id: i64,
    pub venue: String,
    pub outcome: Option<VenueOutcome>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Score {
    pub reviewer: String,
    pub score: f64,
    pub before: Option<f64>,
}

/// A new submission. Only the first four have to be given.
#[derive(Debug, Clone, PartialEq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewSubmission {
    pub title: String,
    pub venue: String,
    pub kind: VenueKind,
    pub submitted_on: String,
    pub publisher: String,
    pub number: String,
    pub site: String,
    pub idea_id: Option<i64>,
    pub project_id: Option<i64>,
    pub previous_id: Option<i64>,
    pub author: AuthorPlace,
    pub is_corresponding: bool,
    pub round: u32, // the version the venue has: 1 is R1
    pub decision_on: (Option<String>, Option<String>), // as `DecisionOn`
    pub dates: Vec<SubmissionDateInput>,
    /// The venue has asked for a revision, which the user is writing: until the
    /// open Revise date in `dates`, if there is one.
    pub to_revise: bool,
}

/// One edit of a submission's facts; one field at a time, so that a text
/// saved late cannot undo a choice made meanwhile.
#[derive(Debug, Clone, PartialEq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SubmissionChange {
    Round(u32),
    /// The last one, also in its line of the history.
    Decision(String),
    Title(String),
    Venue(String),
    Kind(VenueKind),
    Publisher(String),
    Number(String),
    Site(String),
    Idea(Option<i64>),
    Author(AuthorPlace),
    Corresponding(bool),
    SubmittedOn(String),
    DueAt(Option<i64>),
    ReviewsOn(Option<String>),
    /// From one day to another; the second None: one day.
    DecisionOn(Option<String>, Option<String>),
    ReviewCount(Option<u32>, Option<u32>), // in, of
    ScoreMax(Option<f64>),
    Overall(Option<f64>, Option<f64>), // score, out of
    Note(String),
}

/// What the user says the site says now, or what they did. Each is kept
/// with its day.
#[derive(Debug, Clone, PartialEq, Deserialize, Type)]
#[serde(tag = "type")]
pub enum Step {
    NoChange,
    WithEditor,
    InReview,
    /// `reply`: the authors may answer, until `due_at` if it is known.
    ReviewsOut {
        reply: bool,
        #[serde(rename = "dueAt")]
        due_at: Option<i64>,
    },
    ReplySent,
    RevisionAsked {
        #[serde(rename = "dueAt")]
        due_at: Option<i64>,
        decision: String, // in the venue's words; "" = none said
    },
    RevisionSent,
    Accepted {
        #[serde(rename = "dueAt")]
        due_at: Option<i64>, // of the final version
        decision: String,
    },
    FinalSent,
    Rejected {
        decision: String,
    },
    Withdrawn,
    LetRest,
    /// Planned for another venue: noted with the plan (`planning.rs`), never by itself.
    #[serde(skip)]
    Planned {
        project_id: i64,
    },
    WroteToEditor,
    Coauthor {
        #[serde(rename = "hasIt")]
        has_it: bool,
    },
}

/// `since`: the day it changed, today unless said. `look_on`: when to look
/// again.
#[derive(Debug, Clone, PartialEq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Noted {
    pub step: Step,
    pub since: Option<String>,
    pub look_on: Option<String>,
}

/// Where a paper that was turned down goes next: a project for the idea.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NextVenue {
    pub idea_id: i64,
    /// One that is there already; else a new one, by what follows.
    pub project_id: Option<i64>,
    pub input: ProjectInput,
    pub template: String,
    pub phases: Vec<PhaseInput>,
    pub round: Option<RoundRef>, // of a conference
}

/// A plan that was made.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PlannedNext {
    pub project_id: i64,
    pub venue: String,
    /// The change's id, for Undo; None when nothing changed.
    pub undo: Option<i64>,
}

/// A submission after a step.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NotedSubmission {
    pub submission: Submission,
    /// The change's id, for Undo; None when nothing changed.
    pub undo: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SubmissionEvent {
    pub id: i64,
    pub date: String,
    pub what: String, // a step's name, or "Submitted", "DueAt", "ScoreChanged"
    pub detail: String,
    /// What the venue decided, in its words: "Major revision"; "" = none said.
    pub decision: String,
}

/// A date the user added.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SubmissionDate {
    pub id: i64,
    pub submission_id: i64,
    pub kind: SubmissionDateKind,
    pub name: String, // "" = as its kind is called; Other has one
    pub day: String,
    pub due_at: Option<i64>, // on that day; None: the hour is not known
    /// The day to finish on: `day`, or the one before when it ends at night.
    pub finish_on: String,
    pub done_on: Option<String>, // done, or it happened then
    /// The step in the history that sent it, though the venue had not asked:
    /// the two are one thing. None: the user ticked it, or it is open.
    pub sent_by: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SubmissionDateInput {
    pub kind: SubmissionDateKind,
    pub name: String,
    pub day: String,
    pub due_at: Option<i64>,
    pub done_on: Option<String>,
}

/// What can be told from a venue's name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct VenueGuess {
    pub kind: Option<VenueKind>,
    pub publisher: String, // "" = not known
    pub site: String,      // as last used for the same publisher or venue
}

// ---------------------------------------------------------------------------
// Reviews

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Review {
    pub id: i64,
    pub round: u32,
    pub reviewer: String,
    pub recommendation: String, // in their words: "Weak accept"
    /// Of an area chair or an editor: its score is the submission's `overall`
    /// and not in the average.
    pub is_meta: bool,
    pub score: Option<f64>,
    pub score_before: Option<f64>,
    pub confidence: Option<f64>,
    pub confidence_max: Option<f64>,
    /// None: deleted, or a restored backup is older than the texts.
    pub text: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReviewPoint {
    pub id: i64,
    pub review_id: Option<i64>,
    pub title: String,
    pub quote: Option<String>, // the passage it is about
    pub state: PointState,
    pub reply: String,
    pub same_as: Option<i64>,
    /// The venue it was taken along from, if any.
    pub from: Option<String>,
    pub run: Option<PointRun>,
    pub task_id: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PointRun {
    pub id: i64,
    pub title: String, // what it tested, else its script
    pub result: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Reviews {
    pub reviews: Vec<Review>,
    pub points: Vec<ReviewPoint>,
}

/// One review as read from a pasted text, to be checked before it is kept.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReviewDraft {
    pub reviewer: String,
    pub recommendation: String, // in their words: "Weak accept"
    /// Not a reviewer's: a meta review, an editor's words, the letter itself.
    pub is_meta: bool,
    pub score: Option<f64>,
    pub score_max: Option<f64>,
    pub confidence: Option<f64>,
    pub confidence_max: Option<f64>,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ReviewChange {
    Reviewer(String),
    Recommendation(String),
    /// The old score is kept beside the new one.
    Score(Option<f64>),
    Confidence(Option<f64>, Option<f64>), // out of
    Text(String),
}

/// What a pasted text says of a review that is there already.
#[derive(Debug, Clone, PartialEq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundReview {
    pub review: i64,
    pub changes: Vec<ReviewChange>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewPoint {
    pub submission_id: i64,
    pub review_id: Option<i64>,
    pub title: String,
    pub quote: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PointChange {
    Title(String),
    /// The passage it is about; "" = none.
    Quote(String),
    State(PointState),
    Reply(String),
    SameAs(Option<i64>),
    Run(Option<i64>),
    /// Makes a subtask of the reply's task, or takes it away again.
    AsTask(bool),
}

// ---------------------------------------------------------------------------
// Reminders

/// What My Day has to say about submissions.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SubmissionNews {
    /// To look at today: the day asked for has come, or the venue's own.
    pub to_look: Vec<i64>,
    /// Projects whose paper deadline has gone by without a submission.
    pub to_ask: Vec<SentProject>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SentProject {
    pub project_id: i64,
    pub name: String,
    pub venue: String, // "MICCAI 2027"
    pub kind: VenueKind,
    pub deadline: String, // the day, of a journal the user's target
    /// One entry for each idea of the project that has no submission yet.
    pub idea: Option<JobIdea>,
    /// Where the idea's paper was turned down last. The new submission goes on
    /// from it, with the same place among the authors.
    pub previous: Option<OtherSubmission>,
    pub author: AuthorPlace, // First without a previous one
    pub is_corresponding: bool,
}
