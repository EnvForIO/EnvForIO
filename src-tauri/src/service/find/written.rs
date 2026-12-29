//! What the user wrote, to look for sentences in: notes, reading notes,
//! ideas, what runs showed, and the points and replies to reviews (not the
//! reviews: those are confidential, and in another file). Read anew for each search, so it is found as
//! soon as it is saved; that is a few hundred texts at most.

use rusqlite::Connection;

use crate::domain::find::query::{parts, Query};
use crate::domain::find::sentences::sentences;
use crate::domain::notes::context::{after_marks, line_around, readable};
use crate::domain::notes::links;
use crate::domain::notes::note_name;
use crate::entity::found::{FoundSentence, IdeaPart, SentenceKind, SentencePlace};
use crate::errors::AppResult;
use crate::service::notes::Notes;

const LONGEST_AFTER: usize = 200; // characters to find a place again by
const AROUND: usize = 3; // sentences shown on each side

pub struct Written {
    kind: SentenceKind,
    title: String,
    authors: String, // one a line
    year: Option<i64>,
    at: Option<String>,
    text: String,
    place: SentencePlace,
}

/// Everything in the database. `after` of a place is filled in later.
pub fn saved(conn: &Connection) -> AppResult<Vec<Written>> {
    let mut all = Vec::new();
    let mut stmt = conn.prepare_cached(
        "SELECT id, title, authors, year, notes FROM papers WHERE notes <> '' ORDER BY id DESC",
    )?;
    let papers = stmt.query_map([], |r| {
        Ok(Written {
            kind: SentenceKind::ReadingNotes,
            title: r.get(1)?,
            authors: r.get(2)?,
            year: r.get(3)?,
            at: None,
            text: r.get(4)?,
            place: SentencePlace::Paper {
                id: r.get(0)?,
                after: String::new(),
            },
        })
    })?;
    for paper in papers {
        all.push(paper?);
    }

    let mut stmt = conn.prepare_cached(
        "SELECT i.id, i.title, w.part, w.at, w.text FROM ideas i JOIN (
             SELECT id AS idea_id, 0 AS part, NULL AS at, description AS text FROM ideas
             UNION ALL SELECT id, 1, NULL, notes FROM ideas
             UNION ALL SELECT idea_id, 2, NULL, problem || char(10) || solution FROM idea_problems
             UNION ALL SELECT idea_id, 3, date, text FROM idea_logs
             UNION ALL SELECT idea_id, 4, NULL, note FROM idea_papers
         ) w ON w.idea_id = i.id WHERE w.text <> '' ORDER BY i.id DESC",
    )?;
    let ideas = stmt.query_map([], |r| {
        let part = match r.get::<_, i64>(2)? {
            0 => IdeaPart::Description,
            1 => IdeaPart::Notes,
            2 => IdeaPart::Problems,
            3 => IdeaPart::Log,
            _ => IdeaPart::Papers,
        };
        Ok(Written {
            kind: SentenceKind::Idea,
            title: r.get(1)?,
            authors: String::new(),
            year: None,
            at: r.get(3)?,
            text: r.get(4)?,
            place: SentencePlace::Idea {
                id: r.get(0)?,
                part,
            },
        })
    })?;
    for idea in ideas {
        all.push(idea?);
    }

    // What it was to test, which is also its title, and what it showed.
    let mut stmt = conn.prepare_cached(
        "SELECT j.id, iif(j.aim = '', j.name, j.aim), w.text,
                strftime('%Y-%m-%dT%H:%M:%SZ', coalesce(j.ended_at, j.last_seen_at) / 1000,
                         'unixepoch'),
                j.ended_at IS NOT NULL OR j.followed = 0
           FROM jobs j JOIN (
             SELECT id, 1 AS part, result AS text FROM jobs
             UNION ALL SELECT id, 0, aim FROM jobs
         ) w ON w.id = j.id WHERE w.text <> '' ORDER BY j.started_at DESC, w.part DESC",
    )?;
    let runs = stmt.query_map([], |r| {
        Ok(Written {
            kind: SentenceKind::Run,
            title: r.get(1)?,
            authors: String::new(),
            year: None,
            at: r.get(3)?,
            text: r.get(2)?,
            place: SentencePlace::Run {
                id: r.get(0)?,
                ended: r.get(4)?,
            },
        })
    })?;
    for run in runs {
        all.push(run?);
    }
    all.extend(submissions(conn)?);
    Ok(all)
}

/// Under each paper's title: its points with their replies, its note, and
/// what the user called its dates.
fn submissions(conn: &Connection) -> AppResult<Vec<Written>> {
    let mut stmt = conn.prepare_cached(
        "SELECT s.id, s.title, w.text FROM submissions s JOIN (
             SELECT submission_id, sort_order, trim(title || char(10) || reply, char(10)) AS text
               FROM review_points
             UNION ALL SELECT id, -1, note FROM submissions
             UNION ALL SELECT submission_id, -2, name FROM submission_dates WHERE taken_by IS NULL
         ) w ON w.submission_id = s.id WHERE w.text <> ''
         ORDER BY s.submitted_on DESC, s.id DESC, w.sort_order",
    )?;
    let found = stmt.query_map([], |r| {
        Ok(Written {
            kind: SentenceKind::Submission,
            title: r.get(1)?,
            authors: String::new(),
            year: None,
            at: None,
            text: r.get(2)?,
            place: SentencePlace::Submission { id: r.get(0)? },
        })
    })?;
    Ok(found.collect::<Result<_, _>>()?)
}

/// The notes that have enough of the words at all.
pub fn in_notes(notes: &Notes, query: &Query, least: usize) -> Vec<Written> {
    let with_words = |text: &str| query.may_be_in(text, least);
    let found = notes.texts_with(with_words).into_iter();
    found
        .map(|(path, text)| Written {
            kind: SentenceKind::Note,
            title: note_name(&path).to_string(),
            authors: String::new(),
            year: None,
            at: None,
            text,
            place: SentencePlace::Note {
                path,
                after: String::new(),
            },
        })
        .collect()
}

/// A sentence as a reader sees it, and where it ends in the text.
struct Line {
    shown: String,
    end: usize,
    begins_line: bool,
}

fn lines(text: &str) -> Vec<Line> {
    let mut all = Vec::new();
    let mut start = 0;
    for line in text.split_inclusive('\n') {
        let marks = after_marks(line);
        for (i, range) in sentences(&line[marks..]).into_iter().enumerate() {
            let raw = &line[marks..][range.clone()];
            all.push(Line {
                shown: readable(raw, &links::find(raw).links).replace("**", ""),
                end: start + marks + range.end,
                begins_line: i == 0,
            });
        }
        start += line.len();
    }
    all
}

/// Sentences that follow each other, on the lines they are on.
fn together(lines: &[Line]) -> String {
    let mut out = String::new();
    for line in lines {
        if !out.is_empty() {
            out.push(if line.begins_line { '\n' } else { ' ' });
        }
        out.push_str(&line.shown);
    }
    out
}

/// The end of the text up to `end`, to find that place again.
fn mark(text: &str, end: usize) -> String {
    let line = &text[line_around(text, end).start..end];
    let cut = line.char_indices().rev().nth(LONGEST_AFTER - 1);
    line[cut.map_or(0, |(i, _)| i)..].to_string()
}

impl Written {
    /// Its sentences with at least `least` of the words, each with its score.
    pub fn answers(&self, query: &Query, least: usize) -> Vec<(i64, FoundSentence)> {
        if !query.may_be_in(&self.text, least) {
            return Vec::new();
        }
        let lines = lines(&self.text);
        let mut found = Vec::new();
        for (i, line) in lines.iter().enumerate() {
            let Some(answer) = query.answer(&line.shown, least) else {
                continue;
            };
            let mut place = self.place.clone();
            if let SentencePlace::Paper { after, .. } | SentencePlace::Note { after, .. } =
                &mut place
            {
                *after = mark(&self.text, line.end);
            }
            let next = &lines[i + 1..(i + 1 + AROUND).min(lines.len())];
            let sentence = FoundSentence {
                id: format!("{:?} {i} {}", self.place, line.shown),
                kind: self.kind,
                sentence: parts(&line.shown, &answer.marks),
                before: together(&lines[i.saturating_sub(AROUND)..i]),
                after: together(next),
                title: self.title.clone(),
                authors: self.authors.lines().map(str::to_string).collect(),
                year: self.year,
                page_label: None,
                at: self.at.clone(),
                comment: String::new(),
                library: String::new(),
                is_reference: false,
                ideas: Vec::new(),
                place,
            };
            found.push((answer.score, sentence));
        }
        found
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sentence_with_its_place_and_what_stands_around() {
        let text = "# Losses\n- [ ] See [[Seeds|the seeds]]. The **threshold** is the same \
                    for all organs. So small ones get no labels.\n\nLast.\n";
        let written = Written {
            kind: SentenceKind::Note,
            title: "Losses".into(),
            authors: String::new(),
            year: None,
            at: None,
            text: text.into(),
            place: SentencePlace::Note {
                path: "Losses.md".into(),
                after: String::new(),
            },
        };
        let query = Query::new("organs threshold").unwrap();
        let found = written.answers(&query, 2);
        assert_eq!(found.len(), 1);
        let found = &found[0].1;
        let shown: String = found.sentence.iter().map(|p| p.text.as_str()).collect();
        assert_eq!(shown, "The threshold is the same for all organs.");
        assert_eq!(found.before, "Losses\nSee the seeds.");
        assert_eq!(found.after, "So small ones get no labels.\nLast.");
        let SentencePlace::Note { after, .. } = &found.place else {
            panic!("another place");
        };
        assert!(text.contains(after.as_str()) && after.ends_with("all organs."));
        // The words are in two sentences: not one that says it.
        assert_eq!(written.answers(&Query::new("seeds labels").unwrap(), 2), []);
    }
}
