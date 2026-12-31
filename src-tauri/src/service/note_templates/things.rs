//! What a run, a paper or an idea has to say in a note about it, read from
//! the database. The commit's message is not known here and never will be.

use chrono::{DateTime, Local, NaiveDateTime};
use rusqlite::Connection;

use crate::domain::day::month_day;
use crate::domain::notes::templates::fields::{blank, Value, Values};
use crate::domain::notes::templates::link_label;
use crate::entity::job::JobRecord;
use crate::entity::note::LinkTarget;
use crate::entity::note_template::{TemplateChoice, TemplateKind};
use crate::errors::{AppError, AppResult};
use crate::service::citations::Library;
use crate::service::machines::{self, records};
use crate::service::notes::{refs, run_refs};
use crate::service::week_note::ran;

const MOST_AUTHORS: usize = 10; // a collaboration can have hundreds
const COMMIT: usize = 7; // letters, as in Monitor
const MOST_CHOICES: usize = 30;

pub struct Thing {
    pub kind: TemplateKind,
    /// What a note about it is called.
    pub title: String,
    /// What goes between the brackets of a link to it.
    pub insert: String,
    pub values: Values,
    /// What a run showed; "" when nobody said.
    pub said: String,
    pub leads: Box<dyn Fn(&str) -> bool + Send>,
}

impl Thing {
    /// What the link goes by.
    pub fn reference(&self) -> &str {
        self.insert.split('|').next().unwrap_or(&self.insert)
    }

    /// The word before its link where a template has none.
    pub fn word(&self) -> &'static str {
        match self.kind {
            TemplateKind::Run => "Run",
            TemplateKind::Paper => "Paper",
            TemplateKind::Idea => "Idea",
        }
    }
}

/// A link that stays one whatever the title has in it.
fn link(insert: &str) -> String {
    match insert.split_once('|') {
        Some((reference, label)) => format!("{reference}|{}", link_label(label)),
        None => insert.to_string(),
    }
}

fn idea_link(conn: &Connection, id: i64) -> AppResult<Option<String>> {
    let ideas = refs::inserts(conn)?.ideas;
    Ok(ideas.get(&id).map(|insert| link(insert)))
}

pub fn read(
    conn: &Connection,
    library: &Library,
    target: &LinkTarget,
    at: NaiveDateTime,
) -> AppResult<Thing> {
    let mut thing = match target {
        LinkTarget::Run { id } => run(conn, &records::get(conn, *id)?, at)?,
        LinkTarget::Paper { .. } | LinkTarget::ZoteroItem { .. } => {
            paper(conn, library, target, at)?
        }
        LinkTarget::Idea { id } => idea(conn, *id, at)?,
        _ => return Err(AppError::fault("no note is about this")),
    };
    thing.leads = Box::new(refs::leads_to(conn, target)?);
    Ok(thing)
}

/// Before `read` knows better.
fn nothing(_: &str) -> bool {
    false
}

/// "Worked: Dice 72.4"; either may be missing.
fn said(job: &JobRecord) -> String {
    let outcome = job.outcome.map(|outcome| outcome.as_str());
    match (outcome, job.result.trim()) {
        (None, result) => result.to_string(),
        (Some(outcome), "") => outcome.to_string(),
        (Some(outcome), result) => format!("{outcome}: {result}"),
    }
}

fn run(conn: &Connection, job: &JobRecord, at: NaiveDateTime) -> AppResult<Thing> {
    let insert = link(&run_refs::insert(job));
    let mut values = blank(at);
    let mut set = |name, text: &str| values.insert(name, Value::Text(text.to_string()));
    set("run title", &job.aim);
    set("run result", &said(job));
    set("result", &job.result);
    set("outcome", job.outcome.map_or("", |o| o.as_str()));
    let machine = match machines::name(&job.target) {
        "" => "this PC",
        name => name,
    };
    set("machine", machine);
    let gpus: Vec<_> = job.gpus.iter().map(u32::to_string).collect();
    set("gpus", &gpus.join(", "));
    set("duration", &ran(job));
    if let Some(code) = &job.code {
        let commit: String = code.commit.chars().take(COMMIT).collect();
        set("commit", &commit);
        set("branch", code.branch.as_deref().unwrap_or_default());
    }
    if let Some(idea) = &job.idea {
        set("idea title", &idea.title);
        let insert = idea_link(conn, idea.id)?.unwrap_or_default();
        values.insert("idea", Value::Link(insert));
    }
    values.insert("run", Value::Link(insert.clone()));
    let started = DateTime::from_timestamp_millis(job.started_at).unwrap_or_default();
    let title = match job.aim.trim() {
        "" => {
            let day = started.with_timezone(&Local).format("%Y-%m-%d");
            format!("{} {day}", job.name)
        }
        aim => aim.to_string(),
    };
    Ok(Thing {
        kind: TemplateKind::Run,
        title,
        insert,
        values,
        said: said(job),
        leads: Box::new(nothing),
    })
}

fn paper(
    conn: &Connection,
    library: &Library,
    target: &LinkTarget,
    at: NaiveDateTime,
) -> AppResult<Thing> {
    let gone = || AppError::refused("error.cite.gone");
    let (paper, key) = library.with_key(target).ok_or_else(gone)?;
    let (keys, ids) = match target {
        LinkTarget::Paper { id } => (vec![], vec![*id]),
        LinkTarget::ZoteroItem { key } => (vec![key.clone()], vec![]),
        _ => (vec![], vec![]),
    };
    let found = refs::links_to(conn, &keys, &ids)?.into_iter().next();
    let found = found.ok_or_else(gone)?;

    let mut values = blank(at);
    let mut set = |name, text: String| values.insert(name, Value::Text(text));
    let authors: Vec<&str> = paper.authors.lines().collect();
    let more = authors.len().saturating_sub(MOST_AUTHORS);
    let shown = authors[..authors.len() - more].join(", ");
    set(
        "authors",
        match more {
            0 => shown,
            more => format!("{shown} and {more} more"),
        },
    );
    set("paper title", found.title.clone());
    let year = paper.year.map_or(String::new(), |year| year.to_string());
    set("paper year", year);
    values.insert("citation key", Value::Key(key.to_string()));
    let insert = link(&found.insert);
    values.insert("paper", Value::Link(insert.clone()));
    Ok(Thing {
        kind: TemplateKind::Paper,
        title: found.title,
        insert,
        values,
        said: String::new(),
        leads: Box::new(nothing),
    })
}

fn idea(conn: &Connection, id: i64, at: NaiveDateTime) -> AppResult<Thing> {
    let sql = "SELECT title FROM ideas WHERE id = ?1";
    let title: Option<String> = conn.query_row(sql, [id], |r| r.get(0)).ok();
    let gone = || AppError::not_found("idea", id);
    let title = title.ok_or_else(gone)?;
    let insert = idea_link(conn, id)?.ok_or_else(gone)?;
    let mut values = blank(at);
    values.insert("idea title", Value::Text(title.clone()));
    values.insert("idea", Value::Link(insert.clone()));
    Ok(Thing {
        kind: TemplateKind::Idea,
        title,
        insert,
        values,
        said: String::new(),
        leads: Box::new(nothing),
    })
}

// ---------------------------------------------------------------------------
// To choose from

/// The newest with every word of `search`.
pub fn choices(
    conn: &Connection,
    library: &Library,
    kind: TemplateKind,
    search: &str,
) -> AppResult<Vec<TemplateChoice>> {
    let words: Vec<String> = search.split_whitespace().map(str::to_lowercase).collect();
    let fits = |choice: &TemplateChoice| {
        let text = format!("{}\n{}", choice.title, choice.about).to_lowercase();
        words.iter().all(|word| text.contains(word))
    };
    let all: Vec<TemplateChoice> = match kind {
        TemplateKind::Run => {
            let today = Local::now().date_naive();
            let runs = records::past_rows(conn)?.into_iter();
            let day = |job: &JobRecord| job.date.parse().map(|day| month_day(day, today));
            runs.map(|job| TemplateChoice {
                target: LinkTarget::Run { id: job.id },
                title: run_refs::title(&job),
                about: day(&job).unwrap_or_default(),
            })
            .collect()
        }
        TemplateKind::Idea => {
            let sql = "SELECT id, title FROM ideas ORDER BY updated_at DESC, id DESC";
            let mut stmt = conn.prepare(sql)?;
            let ideas = stmt.query_map([], |r| {
                Ok(TemplateChoice {
                    target: LinkTarget::Idea { id: r.get(0)? },
                    title: r.get(1)?,
                    about: String::new(),
                })
            })?;
            ideas.collect::<Result<_, _>>()?
        }
        TemplateKind::Paper => {
            // Those the user did something with come first.
            let mut papers: Vec<_> = library
                .papers
                .iter()
                .filter(|p| !p.title.is_empty())
                .collect();
            papers.sort_by_key(|p| std::cmp::Reverse((p.id, p.year)));
            let choices = papers.into_iter().map(|paper| {
                let author = paper.authors.lines().next().unwrap_or_default();
                let year = paper.year.map_or(String::new(), |year| year.to_string());
                let about = [author, &year].into_iter().filter(|part| !part.is_empty());
                TemplateChoice {
                    target: paper.target(),
                    title: paper.title.clone(),
                    about: about.collect::<Vec<_>>().join(", "),
                }
            });
            choices.collect()
        }
    };
    Ok(all.into_iter().filter(fits).take(MOST_CHOICES).collect())
}
