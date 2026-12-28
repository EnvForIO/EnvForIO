//! A time as an ICS file writes it, and lengths ("PT1H30M").

use chrono::{Datelike, Duration, Local, NaiveDate, NaiveDateTime, TimeZone};

use super::text::Line;
use super::zone::{Zone, Zones};

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Time {
    Utc(NaiveDateTime),
    Zoned(NaiveDateTime, chrono_tz::Tz),
    Fixed(NaiveDateTime, i64), // seconds east of UTC
    Floating(NaiveDateTime),   // local time, wherever one is
    Date(NaiveDate),
}

impl Time {
    pub fn naive(self) -> NaiveDateTime {
        match self {
            Self::Utc(n) | Self::Zoned(n, _) | Self::Fixed(n, _) | Self::Floating(n) => n,
            Self::Date(d) => d.and_hms_opt(0, 0, 0).expect("midnight"),
        }
    }

    /// The same kind of time at another wall-clock moment.
    pub fn with_naive(self, n: NaiveDateTime) -> Self {
        match self {
            Self::Utc(_) => Self::Utc(n),
            Self::Zoned(_, tz) => Self::Zoned(n, tz),
            Self::Fixed(_, off) => Self::Fixed(n, off),
            Self::Floating(_) => Self::Floating(n),
            Self::Date(_) => Self::Date(n.date()),
        }
    }

    pub fn is_date(self) -> bool {
        matches!(self, Self::Date(_))
    }

    /// Unix ms. A time the clocks skip in spring is an hour later.
    pub fn ms(self) -> Option<i64> {
        fn in_zone<Z: TimeZone>(tz: &Z, n: NaiveDateTime) -> Option<i64> {
            [n, n + Duration::hours(1)]
                .iter()
                .find_map(|n| tz.from_local_datetime(n).earliest())
                .map(|t| t.timestamp_millis())
        }
        match self {
            Self::Utc(n) => Some(n.and_utc().timestamp_millis()),
            Self::Zoned(n, tz) => in_zone(&tz, n),
            Self::Fixed(n, off) => Some(n.and_utc().timestamp_millis() - off * 1000),
            Self::Floating(_) | Self::Date(_) => in_zone(&Local, self.naive()),
        }
    }

    /// The zone it was written in, by a name browsers know; None for UTC
    /// (how programs write times of any zone) and for local times.
    pub fn zone_name(self) -> Option<String> {
        match self {
            Self::Zoned(_, tz) => Some(tz.name().to_string()),
            Self::Fixed(_, off) => {
                let sign = if off < 0 { '-' } else { '+' };
                let minutes = off.abs() / 60;
                Some(format!("{sign}{:02}:{:02}", minutes / 60, minutes % 60))
            }
            _ => None,
        }
    }
}

/// A date and time of a line, None when it is neither. A zone nobody knows is
/// noted in `zones` and taken as local time.
pub fn time(line: &Line, zones: &mut Zones) -> Option<Time> {
    one_time(line.value, line, zones)
}

/// Every value of a list ("EXDATE:20260105T090000,20260112T090000"). Of a
/// period ("…/PT1H") its start.
pub fn times(line: &Line, zones: &mut Zones) -> Vec<Time> {
    line.value
        .split(',')
        .filter_map(|v| one_time(v.split('/').next().unwrap_or(v), line, zones))
        .collect()
}

fn one_time(value: &str, line: &Line, zones: &mut Zones) -> Option<Time> {
    // "2026-11-20T09:00:00" is not allowed, but some programs write it.
    let v: String = value
        .trim()
        .chars()
        .filter(|c| !matches!(c, '-' | ':'))
        .map(|c| c.to_ascii_uppercase())
        .collect();
    let day = NaiveDate::parse_from_str(v.get(..8)?, "%Y%m%d").ok()?;
    // Apple writes birthdays without a year as 1604; nothing real is outside.
    if !(1600..=2200).contains(&day.year()) {
        return None;
    }
    if v.len() == 8 || line.param("VALUE") == Some("DATE") {
        return Some(Time::Date(day));
    }
    let (clock, is_utc) = match v[8..].strip_prefix('T')?.strip_suffix('Z') {
        Some(clock) => (clock, true),
        None => (&v[9..], false),
    };
    let part = |from: usize| -> Option<u32> { clock.get(from..from + 2)?.parse().ok() };
    let seconds = part(4).unwrap_or(0).min(59); // a leap second is not a time here
    let n = match (part(0)?, part(2).unwrap_or(0)) {
        (24, 0) => day.succ_opt()?.and_hms_opt(0, 0, 0)?,
        (h, m) => day.and_hms_opt(h, m, seconds)?,
    };
    if is_utc {
        return Some(Time::Utc(n));
    }
    Some(match line.param("TZID").and_then(|id| zones.find(id)) {
        Some(Zone::Named(tz)) => Time::Zoned(n, tz),
        Some(Zone::Fixed(off)) => Time::Fixed(n, off),
        None => Time::Floating(n),
    })
}

/// "PT1H30M", "P1D", "-PT15M" as a duration.
pub fn duration(v: &str) -> Option<Duration> {
    let (neg, v) = match v.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, v.trim_start_matches('+')),
    };
    let v = v.strip_prefix('P')?;
    let mut total = 0i64;
    let mut num = String::new();
    for c in v.chars() {
        match c {
            '0'..='9' => num.push(c),
            'T' => {}
            unit => {
                let n = i64::from(num.parse::<u32>().ok()?);
                num.clear();
                total += n * match unit {
                    'W' => 604_800,
                    'D' => 86_400,
                    'H' => 3600,
                    'M' => 60,
                    'S' => 1,
                    _ => return None,
                };
            }
        }
    }
    Some(Duration::seconds(if neg { -total } else { total }))
}
