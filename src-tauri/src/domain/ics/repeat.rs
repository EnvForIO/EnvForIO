//! The dates of a repeating event (RRULE), with the `rrule` crate. A file
//! can ask for more dates than there is time to count, so counting is
//! bounded: per rule by what it may ask for, per file by a `Budget`.

use std::str::FromStr;
use std::time::{Duration as Clock, Instant};

use chrono::{Local, NaiveDateTime, TimeZone, Utc};
use rrule::RRuleSet;

use super::time::Time;

/// How many dates one file may count through, and for how long.
pub struct Budget {
    steps: u32,
    until: Instant,
}

impl Default for Budget {
    fn default() -> Self {
        Self {
            steps: 3_000_000,
            until: Instant::now() + Clock::from_secs(6),
        }
    }
}

impl Budget {
    fn spend(&mut self) -> bool {
        self.steps = self.steps.saturating_sub(1);
        self.steps > 0 && (!self.steps.is_multiple_of(256) || Instant::now() < self.until)
    }
}

#[derive(Debug, PartialEq)]
pub enum Refused {
    NotRead,   // not a rule
    TooOften,  // several times an hour
    OutOfTime, // the budget is spent
}

/// Every start of a repeating event between `from` and `to` (Unix ms), as
/// times of the event's own kind. Zoned events repeat in their zone (so
/// daylight saving keeps the wall-clock time); the others repeat on their
/// wall-clock time as written.
pub fn repeats(
    start: Time,
    rule: &str,
    from: i64,
    to: i64,
    budget: &mut Budget,
) -> Result<Vec<Time>, Refused> {
    if is_too_often(rule) {
        return Err(Refused::TooOften);
    }
    if !budget.spend() || Instant::now() > budget.until {
        return Err(Refused::OutOfTime);
    }
    let fmt = start.naive().format("%Y%m%dT%H%M%S");
    let dtstart = match start {
        Time::Zoned(_, tz) => format!("DTSTART;TZID={}:{fmt}", tz.name()),
        _ => format!("DTSTART:{fmt}Z"),
    };
    let rule = clean_rule(rule, start).ok_or(Refused::NotRead)?;
    let set = RRuleSet::from_str(&format!("{dtstart}\nRRULE:{rule}"))
        .map_err(|_| Refused::NotRead)?
        .limit(); // ends a rule that never comes true, such as every February 30

    // A day of slack on each side: the window is in UTC, the wall-clock
    // times of floating and fixed-offset events are not.
    let (from, to) = (from - 86_400_000, to + 86_400_000);
    let mut dates = Vec::new();
    for date in &set {
        let ms = date.timestamp_millis();
        if ms > to {
            break;
        }
        if !budget.spend() {
            return Err(Refused::OutOfTime);
        }
        if ms >= from {
            dates.push(match start {
                Time::Zoned(_, tz) => Time::Zoned(date.with_timezone(&tz).naive_local(), tz),
                _ => start.with_naive(date.naive_utc()),
            });
        }
    }
    Ok(dates)
}

/// Does the rule go on for ever?
pub fn is_endless(rule: &str) -> bool {
    let rule = rule.to_ascii_uppercase();
    !rule.contains("UNTIL=") && !rule.contains("COUNT=")
}

fn is_too_often(rule: &str) -> bool {
    let mut a_day = 1;
    for (key, value) in rule.split(';').filter_map(|p| p.split_once('=')) {
        match key.trim().to_ascii_uppercase().as_str() {
            "FREQ" if matches!(value, "SECONDLY" | "MINUTELY") => return true,
            "BYHOUR" | "BYMINUTE" | "BYSECOND" => a_day *= value.split(',').count(),
            _ => {}
        }
    }
    a_day > 24
}

/// The rule as the crate wants it: UNTIL in UTC, or for an event without a
/// zone in the event's own wall-clock time, written as if it were UTC.
fn clean_rule(rule: &str, start: Time) -> Option<String> {
    // The crate cuts names at byte 1 and panics inside another character.
    if !rule.is_ascii() {
        return None;
    }
    let parts = rule.split(';').map(str::trim).filter(|p| !p.is_empty());
    let parts = parts.map(|part| match part.split_once('=') {
        Some((key, until)) if key.eq_ignore_ascii_case("UNTIL") => {
            let until = until_utc(until, start)?;
            Some(format!("UNTIL={}", until.format("%Y%m%dT%H%M%SZ")))
        }
        _ => Some(part.to_ascii_uppercase()),
    });
    Some(parts.collect::<Option<Vec<_>>>()?.join(";"))
}

fn until_utc(until: &str, start: Time) -> Option<NaiveDateTime> {
    let until = until.trim();
    let read = |text: &str| NaiveDateTime::parse_from_str(text, "%Y%m%dT%H%M%S").ok();
    if let Some(utc) = until.strip_suffix('Z') {
        let utc = read(utc)?;
        return Some(match start {
            Time::Utc(_) | Time::Zoned(..) => utc,
            Time::Fixed(_, off) => utc + chrono::Duration::seconds(off),
            Time::Floating(_) | Time::Date(_) => Local.from_utc_datetime(&utc).naive_local(),
        });
    }
    // Without a clock time: the whole of that day.
    let wall = read(until).or_else(|| read(&format!("{until}T235959")))?;
    Some(match start {
        Time::Zoned(_, tz) => {
            let there = tz.from_local_datetime(&wall).latest();
            there.map_or(wall, |t| t.with_timezone(&Utc).naive_utc())
        }
        _ => wall,
    })
}
