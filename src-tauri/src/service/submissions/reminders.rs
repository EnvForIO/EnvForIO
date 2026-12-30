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
use crate::domain::submission::dates::{remind_at, LookFor};
use crate::entity::submission::{
    Need, Submission, SubmissionDate, SubmissionDateKind, VenueKind, VenueOutcome,
};
use crate::errors::AppResult;
use crate::language::{self, Values};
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
    text: Text,
    is_due: bool, // a deadline, else something to look at
}

/// The key of a sentence and what goes into it.
type Text = (&'static str, Values);

/// The words for `take`, in the interface's language.
#[derive(Clone, Copy)]
struct Words<'a> {
    language: &'a str,
}

impl Words<'_> {
    fn say(&self, key: &str, all: &[(&str, &str)]) -> String {
        language::text(self.language, key, &values(all))
    }

    fn sentence(&self, (key, values): &Text) -> String {
        language::text(self.language, key, values)
    }

    /// The same names as `kindName` in the interface.
    fn kind(&self, kind: SubmissionDateKind, venue: VenueKind) -> String {
        let is_journal = venue == VenueKind::Journal;
        let key = match (kind, is_journal) {
            (SubmissionDateKind::Reply, false) => "submissions.date.Reply.Conference",
            (SubmissionDateKind::Reply, true) => "submissions.date.Reply.Journal",
            (SubmissionDateKind::Revise, false) => "submissions.date.Revise.Conference",
            (SubmissionDateKind::Revise, true) => "submissions.date.Revise.Journal",
            (SubmissionDateKind::SendFinal, false) => "submissions.date.SendFinal.Conference",
            (SubmissionDateKind::SendFinal, true) => "submissions.date.SendFinal.Journal",
            (SubmissionDateKind::Other, _) => return String::new(), // has a name
        };
        self.say(key, &[])
    }
}

fn values(all: &[(&str, &str)]) -> Values {
    let all = all.iter().map(|(k, v)| (k.to_string(), v.to_string()));
    all.collect()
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

/// How a deadline with an hour is said, by whether it is to be finished on
/// another day than its own.
struct Ways {
    one_day: &'static str,
    earlier: &'static str,
}

const DUE: Ways = Ways {
    one_day: "reminder.due",
    earlier: "reminder.dueFinish",
};
const WITH_COAUTHOR: Ways = Ways {
    one_day: "reminder.coauthorDue",
    earlier: "reminder.coauthorDueFinish",
};
/// For a name that does not say "due".
const BY: Ways = Ways {
    one_day: "reminder.by",
    earlier: "reminder.byFinish",
};

/// "AAMAS 2027: Rebuttal due Tue 04:00, finish Mon"
fn due_text(
    words: Words,
    ways: &Ways,
    venue: &str,
    what: &str,
    due: NaiveDateTime,
    finish: Option<&str>,
) -> Text {
    let weekday = |day| language::weekday(words.language, day);
    let when = format!("{} {}", weekday(due.date()), due.format("%H:%M"));
    let mut all = values(&[("venue", venue), ("what", what), ("when", &when)]);
    let finish = finish.and_then(|day| day.parse::<NaiveDate>().ok());
    match finish.filter(|day| *day != due.date()) {
        Some(day) => {
            all.insert("finish".into(), weekday(day));
            (ways.earlier, all)
        }
        None => (ways.one_day, all),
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
    text: &Text,
) -> Option<Deadline> {
    let due = local(due_at)?;
    let line = |hours: &i64| Line {
        key: format!("{key}{hours}h {due_at}"),
        at: remind_at(due, *hours),
        until: None,
        text: text.clone(),
        is_due: true,
    };
    Some(Deadline {
        lines: hours.iter().map(line).collect(),
        is_past: due <= now,
    })
}

/// What is asked for now.
fn asked_for(words: Words, s: &Submission, made: &str, now: NaiveDateTime) -> Option<Deadline> {
    let what = match s.needs? {
        Need::Reply => SubmissionDateKind::Reply,
        Need::Revise => SubmissionDateKind::Revise,
        Need::SendFinal => SubmissionDateKind::SendFinal,
        Need::ChooseNext => return None,
    };
    let what = words.kind(what, s.kind);
    // A coauthor does it: one word near the end is enough.
    let (hours, ways) = match s.with_coauthor {
        true => (&HOURS[..1], &WITH_COAUTHOR),
        false => (&HOURS[..], &DUE),
    };
    let due = local(s.due_at?)?;
    let text = due_text(words, ways, &s.venue, &what, due, s.finish_on.as_deref());
    with_hour(&format!("{made} "), s.due_at?, now, hours, &text)
}

/// A date of the user's own.
fn of_own(
    words: Words,
    s: &Submission,
    date: &SubmissionDate,
    made: &str,
    now: NaiveDateTime,
) -> Option<Deadline> {
    let (what, says_due) = match date.name.as_str() {
        "" => (words.kind(date.kind, s.kind), true),
        // "Copyright form" does not say whether it is due or takes place.
        name => (name.into(), name.to_lowercase().ends_with(" due")),
    };
    let key = format!("{made} date {} ", date.id);
    if let Some(due_at) = date.due_at {
        let ways = if says_due { &DUE } else { &BY };
        let finish = Some(date.finish_on.as_str());
        let text = due_text(words, ways, &s.venue, &what, local(due_at)?, finish);
        return with_hour(&key, due_at, now, &HOURS, &text);
    }
    let day: NaiveDate = date.day.parse().ok()?;
    let morning = NaiveTime::from_hms_opt(MORNING, 0, 0)?;
    let (today, tomorrow) = match says_due {
        true => ("reminder.dueToday", "reminder.dueTomorrow"),
        false => ("reminder.isToday", "reminder.isTomorrow"),
    };
    // `when` is part of what is remembered, not of the text.
    let line = |on: NaiveDate, when: &str, text: &'static str| Line {
        key: format!("{key}{when} {day}"),
        at: on.and_time(morning),
        until: on.succ_opt(),
        text: (text, values(&[("venue", &s.venue), ("what", &what)])),
        is_due: true,
    };
    Some(Deadline {
        lines: vec![
            line(day, "today", today),
            line(day - Duration::days(1), "tomorrow", tomorrow),
        ],
        is_past: day < now.date(),
    })
}

/// All there is to be on time for, while the paper is at the venue.
fn deadlines(words: Words, s: &Submission, made: &str, now: NaiveDateTime) -> Vec<Deadline> {
    let is_out = matches!(
        s.outcome,
        Some(VenueOutcome::Rejected | VenueOutcome::Withdrawn)
    );
    if is_out || s.next.is_some() {
        return Vec::new();
    }
    let open = s.dates.iter().filter(|date| date.done_on.is_none());
    let open = open.filter(|date| !is_over(date.kind, s.outcome));
    let own = open.filter_map(|date| of_own(words, s, date, made, now));
    asked_for(words, s, made, now)
        .into_iter()
        .chain(own)
        .collect()
}

fn to_look_at(words: Words, s: &Submission, made: &str, today: NaiveDate) -> Option<Line> {
    let day = today.to_string();
    let look = look(s, &day)?;
    let on: NaiveDate = look.day.parse().ok()?;
    let since: NaiveDate = look.since.parse().ok()?;
    let key = match (look.what, on == today) {
        (LookFor::Decision, true) => "reminder.decisionsToday",
        (LookFor::Decision, false) => "reminder.decisionsWere",
        (LookFor::Reviews, true) => "reminder.reviewsToday",
        (LookFor::Reviews, false) => "reminder.reviewsWere",
        (LookFor::Any, _) => "reminder.look",
    };
    let day = language::month_day(words.language, on, today);
    let text = (key, values(&[("venue", &s.venue), ("day", &day)]));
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

/// What there is to say now in `language`, once: the next call says it no more.
pub fn take(
    conn: &Connection,
    today: NaiveDate,
    now: i64,
    language: &str,
) -> AppResult<Option<Reminder>> {
    let words = Words { language };
    let Some(time) = local(now) else {
        return Ok(None);
    };
    let known = said(conn)?;
    let seen: HashSet<&str> = known.iter().map(String::as_str).collect();
    let mut new = Vec::new();
    let mut lines = Vec::new();
    for (s, made) in rows(conn)? {
        for deadline in deadlines(words, &s, &made, time) {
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
        if let Some(line) = to_look_at(words, &s, &made, today).filter(|line| line.at <= time) {
            new.push(line.key.clone());
            if !seen.contains(line.key.as_str()) {
                lines.push((s.id, line));
            }
        }
    }
    new.retain(|key| !seen.contains(key.as_str()));
    remember(conn, known.clone(), new)?;
    Ok(notice(words, lines))
}

fn notice(words: Words, mut lines: Vec<(i64, Line)>) -> Option<Reminder> {
    lines.sort_by_key(|(_, line)| !line.is_due); // deadlines first
    if lines.len() < 2 {
        return lines.pop().map(|(id, line)| Reminder {
            title: words.sentence(&line.text),
            body: String::new(),
            id: Some(id),
        });
    }
    let of: HashSet<i64> = lines.iter().map(|(id, _)| *id).collect();
    let n = of.len(); // one can have a deadline and a day to look
    let due = lines.iter().filter(|(_, line)| line.is_due).count();
    let title = match due {
        _ if n == 1 => "reminder.oneNeedsYou",
        0 => "reminder.toLook",
        due if due == lines.len() => "reminder.dueSoon",
        _ => "reminder.needYou",
    };
    let title = words.say(title, &[("n", &n.to_string())]);
    let mut body: Vec<String> = lines
        .iter()
        .take(SHOWN)
        .map(|(_, line)| words.sentence(&line.text))
        .collect();
    if lines.len() > SHOWN {
        let more = (lines.len() - SHOWN).to_string();
        body.push(words.say("reminder.more", &[("n", &more)]));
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
    // Only the keys are wanted, which are the same in every language.
    let words = Words { language: "en" };
    let mut past = Vec::new();
    for (s, made) in rows(conn)? {
        if only.is_some_and(|only| only != s.id) {
            continue;
        }
        let look = to_look_at(words, &s, &made, today);
        let lines = deadlines(words, &s, &made, time).into_iter();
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
