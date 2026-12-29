//! When Windows is to say something: 48 and 12 hours before a deadline (the
//! evening before when that is at night), the day before and on the day for
//! one without an hour, and on the day the site is to be looked at. Worked out here from the saved dates; nothing is asked of any
//! site.
//!
//! Notable rules:
//! - each is said once. What was said is in the `settings` table, so a
//!   restart, a sleep or a clock that is set changes nothing
//! - "tomorrow" is not said any more once that day has come
//! - what was past already when the user wrote the date is never said
//! - what came due while EnvForIO was closed is said at the next start, if it
//!   still holds
//! - never a paper's title: a screen may be shared

use std::collections::HashSet;

use chrono::{Duration, NaiveDate, NaiveDateTime, NaiveTime};
use rusqlite::Connection;

use super::news::look;
use super::own_dates::is_over;
use super::{local, query};
use crate::domain::day;
use crate::domain::submission::dates::{remind_at, LookFor};
use crate::entity::submission::{
    Need, Submission, SubmissionDate, SubmissionDateKind, VenueKind, VenueOutcome,
};
use crate::errors::AppResult;
use crate::service::settings;

const SAID: &str = "submission_reminders";
const KEPT: usize = 500; // of those said
const HOURS: [i64; 2] = [12, 48]; // before a deadline, the nearer one first
const MORNING: u32 = 9; // when a day's reminder comes
const SHOWN: usize = 3; // lines of one notice

/// One notice, for one submission or for several.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reminder {
    pub title: String,
    pub body: String,
    /// The submission to open; None: there are several.
    pub id: Option<i64>,
}

/// Something to say about one submission, once its time has come.
struct Line {
    key: String, // what was said is known by it
    at: NaiveDateTime,
    until: Option<NaiveDate>, // from this day on its text is wrong
    text: String,
    is_due: bool, // a deadline, else something to look at
}

/// By `created_at`, a submission's for life: ids are given out again.
type Row = (Submission, String);

fn rows(conn: &Connection) -> AppResult<Vec<Row>> {
    let mut stmt = conn.prepare_cached("SELECT created_at FROM submissions WHERE id = ?1")?;
    query::list(conn)?
        .into_iter()
        .map(|s| {
            let made = stmt.query_row([s.id], |r| r.get(0))?;
            Ok((s, made))
        })
        .collect()
}

/// "Tue 04:00, finish Mon"
fn due_text(due: NaiveDateTime, finish: Option<&str>) -> String {
    let time = due.format("%a %H:%M");
    let finish = finish.and_then(|day| day.parse::<NaiveDate>().ok());
    match finish.filter(|day| *day != due.date()) {
        Some(day) => format!("{time}, finish {}", day.format("%a")),
        None => time.to_string(),
    }
}

/// The same names as `kindName` in the interface (`submissions.date.*`).
fn kind_name(kind: SubmissionDateKind, venue: VenueKind) -> &'static str {
    let is_journal = venue == VenueKind::Journal;
    match (kind, is_journal) {
        (SubmissionDateKind::Reply, false) => "Rebuttal due",
        (SubmissionDateKind::Reply, true) => "Reply due",
        (SubmissionDateKind::Revise, false) => "Revision due",
        (SubmissionDateKind::Revise, true) => "Response letter due",
        (SubmissionDateKind::SendFinal, false) => "Camera-ready due",
        (SubmissionDateKind::SendFinal, true) => "Final files due",
        (SubmissionDateKind::Other, _) => "", // has a name
    }
}

/// The reminders of one deadline, the nearer one first.
struct Deadline {
    lines: Vec<Line>,
    is_past: bool,
}

fn with_hour(
    key: &str,
    due_at: i64,
    now: NaiveDateTime,
    hours: &[i64],
    text: &str,
) -> Option<Deadline> {
    let due = local(due_at)?;
    let line = |hours: &i64| Line {
        key: format!("{key}{hours}h {due_at}"),
        at: remind_at(due, *hours),
        until: None,
        text: text.to_string(),
        is_due: true,
    };
    Some(Deadline {
        lines: hours.iter().map(line).collect(),
        is_past: due <= now,
    })
}

/// What is asked for now.
fn asked_for(s: &Submission, made: &str, now: NaiveDateTime) -> Option<Deadline> {
    let what = match s.needs? {
        Need::Reply => SubmissionDateKind::Reply,
        Need::Revise => SubmissionDateKind::Revise,
        Need::SendFinal => SubmissionDateKind::SendFinal,
        Need::ChooseNext => return None,
    };
    let what = kind_name(what, s.kind);
    let by = due_text(local(s.due_at?)?, s.finish_on.as_deref());
    // A coauthor does it: one word near the end is enough.
    let (hours, text) = match s.with_coauthor {
        true => (
            &HOURS[..1],
            format!("{}: {what} {by}, with your coauthor", s.venue),
        ),
        false => (&HOURS[..], format!("{}: {what} {by}", s.venue)),
    };
    with_hour(&format!("{made} "), s.due_at?, now, hours, &text)
}

/// A date of the user's own.
fn of_own(
    s: &Submission,
    date: &SubmissionDate,
    made: &str,
    now: NaiveDateTime,
) -> Option<Deadline> {
    let what = match date.name.as_str() {
        "" => kind_name(date.kind, s.kind),
        name => name,
    };
    // "Copyright form" does not say whether it is due or takes place.
    let says_due = what.to_lowercase().ends_with(" due");
    let key = format!("{made} date {} ", date.id);
    if let Some(due_at) = date.due_at {
        let by = due_text(local(due_at)?, Some(&date.finish_on));
        let is = if says_due { "" } else { " by" };
        let text = format!("{}: {what}{is} {by}", s.venue);
        return with_hour(&key, due_at, now, &HOURS, &text);
    }
    let day: NaiveDate = date.day.parse().ok()?;
    let morning = NaiveTime::from_hms_opt(MORNING, 0, 0)?;
    let is = if says_due { "" } else { "," };
    let line = |on: NaiveDate, when: &str| Line {
        key: format!("{key}{when} {day}"),
        at: on.and_time(morning),
        until: on.succ_opt(),
        text: format!("{}: {what}{is} {when}", s.venue),
        is_due: true,
    };
    Some(Deadline {
        lines: vec![
            line(day, "today"),
            line(day - Duration::days(1), "tomorrow"),
        ],
        is_past: day < now.date(),
    })
}

/// All there is to be on time for, while the paper is at the venue.
fn deadlines(s: &Submission, made: &str, now: NaiveDateTime) -> Vec<Deadline> {
    let is_out = matches!(
        s.outcome,
        Some(VenueOutcome::Rejected | VenueOutcome::Withdrawn)
    );
    if is_out || s.next.is_some() {
        return Vec::new();
    }
    let open = s.dates.iter().filter(|date| date.done_on.is_none());
    let open = open.filter(|date| !is_over(date.kind, s.outcome));
    let own = open.filter_map(|date| of_own(s, date, made, now));
    asked_for(s, made, now).into_iter().chain(own).collect()
}

fn to_look_at(s: &Submission, made: &str, today: NaiveDate) -> Option<Line> {
    let day = today.to_string();
    let look = look(s, &day)?;
    let on: NaiveDate = look.day.parse().ok()?;
    let since: NaiveDate = look.since.parse().ok()?;
    let is = match on == today {
        true => "are due today".to_string(),
        false => format!("were due {}", day::month_day(on, today)),
    };
    let text = match look.what {
        LookFor::Decision => format!("{}: decisions {is}", s.venue),
        LookFor::Reviews => format!("{}: reviews {is}", s.venue),
        LookFor::Any => format!("{}: time to look at the site again", s.venue),
    };
    Some(Line {
        key: format!("{made} look {since}"),
        at: since.and_time(NaiveTime::from_hms_opt(MORNING, 0, 0)?),
        until: None,
        text,
        is_due: false,
    })
}

fn said(conn: &Connection) -> AppResult<Vec<String>> {
    let saved = settings::get(conn, SAID)?.unwrap_or_default();
    Ok(saved.lines().map(str::to_string).collect())
}

fn remember(conn: &Connection, mut said: Vec<String>, more: Vec<String>) -> AppResult<()> {
    if more.is_empty() {
        return Ok(());
    }
    said.extend(more);
    let from = said.len().saturating_sub(KEPT);
    settings::put(conn, SAID, &said[from..].join("\n"))
}

/// What there is to say now, once: the next call says it no more.
pub fn take(conn: &Connection, today: NaiveDate, now: i64) -> AppResult<Option<Reminder>> {
    let Some(time) = local(now) else {
        return Ok(None);
    };
    let known = said(conn)?;
    let seen: HashSet<&str> = known.iter().map(String::as_str).collect();
    let mut new = Vec::new();
    let mut lines = Vec::new();
    for (s, made) in rows(conn)? {
        for deadline in deadlines(&s, &made, time) {
            let come = deadline.lines.into_iter().filter(|line| line.at <= time);
            let come: Vec<Line> = come.collect();
            // Both have come while the computer slept: the nearer one says it.
            let is_news = come.first().is_some_and(|line| {
                let holds = line.until.is_none_or(|day| time.date() < day);
                holds && !seen.contains(line.key.as_str())
            });
            new.extend(come.iter().map(|line| line.key.clone()));
            if is_news && !deadline.is_past {
                lines.extend(come.into_iter().next().map(|line| (s.id, line)));
            }
        }
        if let Some(line) = to_look_at(&s, &made, today).filter(|line| line.at <= time) {
            new.push(line.key.clone());
            if !seen.contains(line.key.as_str()) {
                lines.push((s.id, line));
            }
        }
    }
    new.retain(|key| !seen.contains(key.as_str()));
    remember(conn, known.clone(), new)?;
    Ok(notice(lines))
}

fn notice(mut lines: Vec<(i64, Line)>) -> Option<Reminder> {
    lines.sort_by_key(|(_, line)| !line.is_due); // deadlines first
    if lines.len() < 2 {
        return lines.pop().map(|(id, line)| Reminder {
            title: line.text,
            body: String::new(),
            id: Some(id),
        });
    }
    let of: HashSet<i64> = lines.iter().map(|(id, _)| *id).collect();
    let n = of.len(); // one can have a deadline and a day to look
    let due = lines.iter().filter(|(_, line)| line.is_due).count();
    let title = match due {
        _ if n == 1 => "A submission needs you".to_string(),
        0 => format!("{n} submissions to look at"),
        due if due == lines.len() => format!("{n} submissions are due soon"),
        _ => format!("{n} submissions need you"),
    };
    let mut body: Vec<String> = lines
        .iter()
        .take(SHOWN)
        .map(|(_, line)| line.text.clone())
        .collect();
    if lines.len() > SHOWN {
        body.push(format!("and {} more", lines.len() - SHOWN));
    }
    Some(Reminder {
        title,
        body: body.join("\n"),
        id: of.into_iter().next().filter(|_| n == 1),
    })
}

/// The keys of what could have been said by now, whether it was or not.
fn past(
    conn: &Connection,
    only: Option<i64>,
    today: NaiveDate,
    now: i64,
) -> AppResult<Vec<String>> {
    let Some(time) = local(now) else {
        return Ok(Vec::new());
    };
    let mut past = Vec::new();
    for (s, made) in rows(conn)? {
        if only.is_some_and(|only| only != s.id) {
            continue;
        }
        let look = to_look_at(&s, &made, today);
        let lines = deadlines(&s, &made, time).into_iter();
        let lines = lines.flat_map(|deadline| deadline.lines).chain(look);
        past.extend(lines.filter(|line| line.at <= time).map(|line| line.key));
    }
    Ok(past)
}

fn skip(conn: &Connection, mut keys: Vec<String>) -> AppResult<()> {
    let known = said(conn)?;
    keys.retain(|key| !known.contains(key));
    remember(conn, known, keys)
}

/// Runs a change that the user makes to the submission `id`. A date that is
/// past already as they write it is not said later. One that came due before,
/// while EnvForIO was closed, still is: they have not been told of it.
pub fn while_changing<T>(
    conn: &Connection,
    id: i64,
    today: NaiveDate,
    now: i64,
    change: impl FnOnce() -> AppResult<T>,
) -> AppResult<T> {
    let before = past(conn, Some(id), today, now)?;
    let done = change()?;
    let mut new = past(conn, Some(id), today, now)?;
    new.retain(|key| !before.contains(key));
    skip(conn, new)?;
    Ok(done)
}

/// The submission `id` is new: what is past already is not said later.
pub fn just_written(conn: &Connection, id: i64, today: NaiveDate, now: i64) -> AppResult<()> {
    skip(conn, past(conn, Some(id), today, now)?)
}

/// All data are another's (a restored backup): what is past by now is old news.
pub fn skip_past(conn: &Connection, today: NaiveDate, now: i64) -> AppResult<()> {
    skip(conn, past(conn, None, today, now)?)
}
