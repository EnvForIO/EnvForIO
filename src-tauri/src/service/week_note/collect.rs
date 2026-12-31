//! What a week was about, read from the database part by part. Days are
//! EnvForIO's: work until 01:30 is the day before when a day starts at 04:00.

use std::collections::HashMap;

use chrono::{DateTime, Days, NaiveDate};
use rusqlite::{params, Connection};

use crate::domain::day::{bounds, month_day};
use crate::domain::notes::week::Week;
use crate::domain::notes::week_draft::{add, Group, Line, Section};
use crate::entity::job::JobRecord;
use crate::errors::AppResult;
use crate::service::machines::earlier::SURE_MS;
use crate::service::machines::{self, records};
use crate::service::notes::{refs, run_refs};
use crate::service::research::overview::{deadlines, DeadlineKind};

const AHEAD: u64 = 14; // days after the week that are "next"

/// The moments the week starts and ends, as `done_at` is written.
fn moments(week: Week) -> (String, String) {
    (bounds(week.first).0, bounds(week.last).1)
}

/// The same in Unix milliseconds.
fn millis(week: Week) -> (i64, i64) {
    let at = |text: &str| DateTime::parse_from_rfc3339(text).map_or(0, |at| at.timestamp_millis());
    let (from, to) = moments(week);
    (at(&from), at(&to))
}

/// The part of a link that says where it leads.
fn reference(insert: &str) -> String {
    insert.split('|').next().unwrap_or(insert).to_string()
}

// ---------------------------------------------------------------------------
// Runs

fn is_answered(job: &JobRecord) -> bool {
    !job.result.is_empty() || job.outcome.is_some()
}

/// The week's runs, the first one first, by the idea they were for.
fn by_idea(
    conn: &Connection,
    week: Week,
    answered: bool,
    line: impl Fn(&JobRecord, String) -> Line,
) -> AppResult<Vec<Group>> {
    let ideas = refs::inserts(conn)?.ideas;
    let (from, to) = millis(week);
    let mut groups = Vec::new();
    for job in records::past_between(conn, from, to)?.iter().rev() {
        if is_answered(job) != answered {
            continue;
        }
        let idea = job.idea.as_ref().and_then(|idea| ideas.get(&idea.id));
        let title = idea.map_or(String::new(), |link| format!("[[{link}]]"));
        add(&mut groups, &title, line(job, run_refs::insert(job)));
    }
    Ok(groups)
}

pub fn runs(conn: &Connection, week: Week) -> AppResult<Section> {
    let groups = by_idea(conn, week, true, |job, link| {
        let outcome = job.outcome.map(|o| o.as_str().to_lowercase());
        let said = match (outcome, job.result.as_str()) {
            (Some(outcome), "") => format!(", {outcome}"),
            (Some(outcome), result) => format!(", {outcome}: {result}"),
            (None, result) => format!(": {result}"),
        };
        Line {
            key: format!("run {} answered", job.id),
            before: Some(format!("run {} open", job.id)),
            reference: Some(reference(&link)),
            text: format!("[[{link}]]{said}"),
        }
    })?;
    Ok(Section {
        title: "Runs",
        most: 20,
        groups,
    })
}

pub fn unanswered(conn: &Connection, week: Week) -> AppResult<Section> {
    let groups = by_idea(conn, week, false, |job, link| Line {
        key: format!("run {} open", job.id),
        before: None,
        reference: Some(reference(&link)),
        text: format!("[[{link}]], {}{}", ran(job), on(job)),
    })?;
    Ok(Section {
        title: "Not answered yet",
        most: 8,
        groups,
    })
}

fn on(job: &JobRecord) -> String {
    match machines::name(&job.target) {
        "" => String::new(),
        name => format!(" on {name}"),
    }
}

/// How long it ran, as Monitor writes it (`ranText`): at least so long when
/// nobody saw the end.
pub fn ran(job: &JobRecord) -> String {
    let seen = job.ended_at.filter(|end| end - job.last_seen_at <= SURE_MS);
    let length = |until: i64| duration((until - job.started_at) / 1000);
    match seen {
        Some(ended_at) => length(ended_at),
        None => format!("over {}", length(job.last_seen_at)),
    }
}

/// "45s", "12m", "3h 05m", "2d 4h": `duration` in the window's `format.ts`.
fn duration(secs: i64) -> String {
    let (m, h, d) = (secs / 60, secs / 3600, secs / 86_400);
    match (d, h, m) {
        (1.., ..) => format!("{d}d {}h", h % 24),
        (_, 1.., _) => format!("{h}h {:02}m", m % 60),
        (.., 1..) => format!("{m}m"),
        _ => format!("{secs}s"),
    }
}

// ---------------------------------------------------------------------------
// Tasks

/// Finished tasks by project, or by the idea they are for; those of neither
/// are nobody's business in a meeting. A step of a task that was finished as well is left out, and so is reading a paper that is
/// under Papers.
pub fn done(conn: &Connection, week: Week) -> AppResult<Section> {
    let links = refs::inserts(conn)?;
    let read = papers(conn, week)?;
    let read: Vec<String> = read
        .groups
        .iter()
        .flat_map(|group| &group.lines)
        .filter_map(|line| Some(format!("[[{}|", line.reference.as_ref()?)))
        .collect();
    let (from, to) = moments(week);
    let mut stmt = conn.prepare(
        "SELECT t.id, t.title, t.note, t.project_id, coalesce(t.idea_id, o.idea_id)
           FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
                        LEFT JOIN tasks o ON o.id = t.parent_id
          WHERE t.done_at >= ?1 AND t.done_at < ?2
            AND NOT EXISTS (SELECT 1 FROM tasks w WHERE w.id = t.parent_id
                               AND w.done_at >= ?1 AND w.done_at < ?2)
          ORDER BY p.deadline IS NULL, p.deadline, p.id, t.done_at, t.id",
    )?;
    let mut rows = stmt.query(params![from, to])?;
    let mut groups = Vec::new();
    while let Some(r) = rows.next()? {
        let (id, title, note): (i64, String, String) = (r.get(0)?, r.get(1)?, r.get(2)?);
        if read.iter().any(|link| note.contains(link)) {
            continue;
        }
        let (project, idea): (Option<i64>, Option<i64>) = (r.get(3)?, r.get(4)?);
        let part_of = project
            .and_then(|id| links.projects.get(&id))
            .or_else(|| links.ideas.get(&idea?));
        let Some(part_of) = part_of else {
            continue;
        };
        let line = Line {
            key: format!("task {id} done"),
            before: Some(format!("Task {id} due")),
            reference: None,
            text: title,
        };
        add(&mut groups, &format!("[[{part_of}]]"), line);
    }
    Ok(Section {
        title: "Done",
        most: 20,
        groups,
    })
}

// ---------------------------------------------------------------------------
// Papers

/// Papers marked as read in the week, and those whose notes were written in.
pub fn papers(conn: &Connection, week: Week) -> AppResult<Section> {
    let ((from, to), (from_ms, to_ms)) = (moments(week), millis(week));
    let mut stmt = conn.prepare(
        "SELECT id, status IS 'Read' FROM papers
          WHERE (read_at >= ?1 AND read_at < ?2) OR (notes_at >= ?3 AND notes_at < ?4)
          ORDER BY status IS 'Read' DESC, coalesce(read_at, updated_at), id",
    )?;
    let rows = stmt.query_map(params![from, to, from_ms, to_ms], |r| {
        Ok((r.get::<_, i64>(0)?, r.get::<_, bool>(1)?))
    })?;
    let found: Vec<(i64, bool)> = rows.collect::<Result<_, _>>()?;
    let ids: Vec<i64> = found.iter().map(|(id, _)| *id).collect();
    let links = refs::links_to(conn, &[], &ids)?; // in the same order
    let line = |((id, is_read), link): (&(i64, bool), refs::PaperLink)| Line {
        key: format!("paper {id} {}", if *is_read { "read" } else { "reading" }),
        before: is_read.then(|| format!("paper {id} reading")),
        reference: Some(reference(&link.insert)),
        text: match is_read {
            true => format!("[[{}]]", link.insert),
            false => format!("[[{}]], still reading", link.insert),
        },
    };
    let lines: Vec<Line> = found.iter().zip(links).map(line).collect();
    Ok(Section {
        title: "Papers",
        most: 15,
        groups: vec![Group {
            title: String::new(),
            lines,
        }],
    })
}

// ---------------------------------------------------------------------------
// What is open, and what comes

/// The problems without a solution of the ideas that go on, by idea, the
/// last written down first.
pub fn questions(conn: &Connection, week: Week) -> AppResult<Section> {
    let ideas = refs::inserts(conn)?.ideas;
    let mut stmt = conn.prepare(
        "SELECT p.id, p.idea_id, p.problem FROM idea_problems p JOIN ideas i ON i.id = p.idea_id
          WHERE p.is_solved = 0 AND p.created_at < ?1
            AND i.status NOT IN ('Done', 'Dropped', 'OnHold')
          ORDER BY p.created_at DESC, p.id DESC",
    )?;
    let mut rows = stmt.query([moments(week).1])?;
    let mut groups = Vec::new();
    while let Some(r) = rows.next()? {
        let (id, idea, problem): (i64, i64, String) = (r.get(0)?, r.get(1)?, r.get(2)?);
        let title = ideas
            .get(&idea)
            .map_or(String::new(), |l| format!("[[{l}]]"));
        let line = Line {
            key: format!("question {id}"),
            before: None,
            reference: None,
            text: one_line(&problem),
        };
        add(&mut groups, &title, line);
    }
    Ok(Section {
        title: "Open questions",
        most: 8,
        groups,
    })
}

fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// What is due from today on until two weeks after the week, without tasks
/// that are of no project or idea. So nothing for a week long past, whose
/// note is about what was.
pub fn due(conn: &Connection, week: Week, today: NaiveDate) -> AppResult<Section> {
    let links = refs::inserts(conn)?;
    let until = (week.last + Days::new(AHEAD)).to_string();
    let linked = |links: &HashMap<i64, String>, id: i64, title: &str| {
        let link = links.get(&id).map(|link| format!("[[{link}]]"));
        link.unwrap_or_else(|| title.to_string())
    };
    let mut lines = Vec::new();
    for d in deadlines(conn, &today.to_string(), 0)? {
        let is_private = d.kind == DeadlineKind::Task && d.detail.is_empty();
        if d.date > until || is_private {
            continue;
        }
        let what = match d.kind {
            DeadlineKind::Task => format!("{} ({})", d.title, d.detail),
            DeadlineKind::Project => linked(&links.projects, d.id, &d.title),
            DeadlineKind::Idea => linked(&links.ideas, d.id, &d.title),
            DeadlineKind::Conference => {
                format!("{} for {}", d.title, linked(&links.ideas, d.id, &d.detail))
            }
        };
        let day: NaiveDate = d.date.parse().unwrap_or(today);
        lines.push(Line {
            // The day with it: a deadline that moved is news, a task's is not.
            key: match d.kind {
                DeadlineKind::Task => format!("Task {} due", d.id), // see `done`
                kind => format!("{kind:?} {} due {}", d.id, d.date),
            },
            before: None,
            reference: None,
            text: format!("{}: {what}", month_day(day, today)),
        });
    }
    Ok(Section {
        title: "Due next",
        most: 10,
        groups: vec![Group {
            title: String::new(),
            lines,
        }],
    })
}

#[cfg(test)]
mod tests {
    use super::duration;

    #[test]
    fn a_length_reads_as_in_the_window() {
        let cases = [
            (45, "45s"),
            (750, "12m"),
            (11_100, "3h 05m"),
            (187_259, "2d 4h"),
        ];
        for (secs, text) in cases {
            assert_eq!(duration(secs), text);
        }
    }
}
