//! Which time zone a TZID names. In this order: an IANA name (also at the
//! end of a longer one, "/mozilla.org/20050126_1/Europe/Berlin"), a Windows
//! name through CLDR's table, an offset ("GMT+0800"), and then what the file
//! itself says of the zone in its VTIMEZONE: the place it names, or a known
//! zone whose clocks go the same way through the year.

use std::collections::HashMap;
use std::str::FromStr;
use std::sync::LazyLock;

use chrono::{Datelike, Duration, NaiveDate, NaiveDateTime, Offset, TimeZone, Weekday};
use regex::Regex;

use super::text::Line;
use crate::domain::windows_zones;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Zone {
    Named(chrono_tz::Tz),
    Fixed(i64), // seconds east of UTC
}

/// The zones of one file, and the names in it nobody knows.
#[derive(Default)]
pub struct Zones {
    known: HashMap<String, Option<Zone>>,
    pub unknown: Vec<String>,
}

impl Zones {
    pub fn find(&mut self, tzid: &str) -> Option<Zone> {
        if let Some(zone) = self.known.get(tzid) {
            return *zone;
        }
        let zone = named(tzid);
        if zone.is_none() {
            self.unknown.push(tzid.to_string());
        }
        self.known.insert(tzid.to_string(), zone);
        zone
    }
}

fn named(tzid: &str) -> Option<Zone> {
    let name = tzid.trim().trim_matches('/');
    let parts: Vec<&str> = name.split('/').collect();
    let iana = (0..parts.len().min(6))
        .find_map(|i| chrono_tz::Tz::from_str(&parts[i..].join("/")).ok())
        .or_else(|| chrono_tz::Tz::from_str(windows_zones::iana(name)?).ok());
    iana.map(Zone::Named).or_else(|| written_offset(name))
}

/// "GMT+0800", "UTC-5", "(UTC+08:00) Beijing, Chongqing".
fn written_offset(name: &str) -> Option<Zone> {
    static OFFSET: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?i)\b(?:utc|gmt) ?([+-])(\d{1,2}):?(\d{2})?\b").unwrap());
    let found = OFFSET.captures(name)?;
    let part = |i: usize| -> i64 {
        found
            .get(i)
            .and_then(|m| m.as_str().parse().ok())
            .unwrap_or(0)
    };
    let seconds = part(2) * 3600 + part(3) * 60;
    (seconds <= 14 * 3600).then(|| Zone::Fixed(if &found[1] == "-" { -seconds } else { seconds }))
}

// ---------------------------------------------------------------------------
// The file's own VTIMEZONEs

/// A clock change of a VTIMEZONE: from when it holds, and the offset then.
#[derive(Default)]
struct Change {
    from: Option<NaiveDateTime>,
    offset: Option<i64>,                 // seconds east of UTC
    yearly: Option<(u32, i32, Weekday)>, // month, which one (-1 = last), weekday
    is_standard: bool,
}

/// "+0800" or "-0530" as seconds east of UTC.
fn offset_seconds(s: &str) -> Option<i64> {
    let s = s.trim();
    let sign = match s.chars().next()? {
        '+' => 1,
        '-' => -1,
        _ => return None,
    };
    let digits = &s[1..];
    let h: i64 = digits.get(0..2)?.parse().ok()?;
    let m: i64 = digits.get(2..4).unwrap_or("00").parse().ok()?;
    Some(sign * (h * 3600 + m * 60))
}

/// "FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU" as (3, -1, Sunday).
fn yearly(rule: &str) -> Option<(u32, i32, Weekday)> {
    let part = |key: &str| {
        rule.split(';')
            .filter_map(|p| p.split_once('='))
            .find(|(k, _)| k.eq_ignore_ascii_case(key))
            .map(|(_, v)| v.trim())
    };
    let day = part("BYDAY")?;
    let (nth, name) = day.split_at(day.len().checked_sub(2)?);
    let nth = match nth {
        "" => part("BYSETPOS").unwrap_or("1"),
        nth => nth,
    };
    let weekday = match name {
        "MO" => Weekday::Mon,
        "TU" => Weekday::Tue,
        "WE" => Weekday::Wed,
        "TH" => Weekday::Thu,
        "FR" => Weekday::Fri,
        "SA" => Weekday::Sat,
        _ => Weekday::Sun,
    };
    Some((part("BYMONTH")?.parse().ok()?, nth.parse().ok()?, weekday))
}

impl Change {
    /// When it takes effect in a year.
    fn in_year(&self, year: i32) -> Option<NaiveDateTime> {
        let from = self.from?;
        let Some((month, nth, weekday)) = self.yearly else {
            return Some(from);
        };
        let day = if nth > 0 {
            NaiveDate::from_weekday_of_month_opt(year, month, weekday, nth as u8)?
        } else {
            let next = NaiveDate::from_ymd_opt(year + month as i32 / 12, month % 12 + 1, 1)?;
            let last = next - Duration::days(1);
            let back = (last.weekday().num_days_from_monday() + 7 - weekday.num_days_from_monday())
                % 7
                + 7 * nth.unsigned_abs().saturating_sub(1);
            last - Duration::days(back.into())
        };
        Some(day.and_time(from.time()))
    }
}

fn offset_at(changes: &[Change], n: NaiveDateTime) -> Option<i64> {
    changes
        .iter()
        .flat_map(|c| [n.year() - 1, n.year()].map(|year| (c.in_year(year), c.offset)))
        .filter(|(from, _)| from.is_some_and(|from| from <= n))
        .max_by_key(|(from, _)| *from)
        .and_then(|(_, offset)| offset)
}

/// Tried first, so the place shown is one people know.
const USUAL: [chrono_tz::Tz; 10] = [
    chrono_tz::Europe::Berlin,
    chrono_tz::Europe::London,
    chrono_tz::Europe::Athens,
    chrono_tz::America::New_York,
    chrono_tz::America::Chicago,
    chrono_tz::America::Denver,
    chrono_tz::America::Los_Angeles,
    chrono_tz::Asia::Shanghai,
    chrono_tz::Asia::Tokyo,
    chrono_tz::Australia::Sydney,
];

/// A zone whose clocks go as these do, looked at every week of a year.
fn like(changes: &[Change]) -> Option<Zone> {
    let noon = NaiveDate::from_ymd_opt(2026, 1, 1)?.and_hms_opt(12, 0, 0)?;
    let weeks: Vec<(NaiveDateTime, i64)> = (0..52)
        .map(|week| noon + Duration::weeks(week))
        .map(|n| Some((n, offset_at(changes, n)?)))
        .collect::<Option<_>>()?;
    let fits = |tz: &&chrono_tz::Tz| {
        weeks.iter().all(|(n, offset)| {
            let there = tz.offset_from_local_datetime(n).earliest();
            there.is_some_and(|o| i64::from(o.fix().local_minus_utc()) == *offset)
        })
    };
    USUAL
        .iter()
        .chain(chrono_tz::TZ_VARIANTS.iter())
        .find(fits)
        .map(|tz| Zone::Named(*tz))
}

/// Reads the file's VTIMEZONEs for the names that say nothing by themselves
/// ("Customized Time Zone").
pub fn zones(lines: &[Line]) -> Zones {
    let mut zones = Zones::default();
    let (mut tzid, mut place) = (String::new(), None);
    let mut changes: Vec<Change> = Vec::new();
    let mut is_inside = false;
    for line in lines {
        match (line.name.as_str(), line.value) {
            ("BEGIN", "VTIMEZONE") => {
                is_inside = true;
                (tzid, place) = (String::new(), None);
                changes.clear();
            }
            ("END", "VTIMEZONE") => {
                is_inside = false;
                let zone = named(&tzid)
                    .or_else(|| place.and_then(named))
                    .or_else(|| like(&changes))
                    .or_else(|| {
                        let standard = changes.iter().find(|c| c.is_standard);
                        standard.or(changes.first())?.offset.map(Zone::Fixed)
                    });
                if zone.is_some() {
                    zones.known.insert(std::mem::take(&mut tzid), zone);
                }
            }
            _ if !is_inside => {}
            ("BEGIN", kind) => changes.push(Change {
                is_standard: kind == "STANDARD",
                ..Change::default()
            }),
            ("TZID", v) => tzid = v.to_string(),
            ("X-LIC-LOCATION", v) => place = Some(v),
            (name, v) => {
                let Some(change) = changes.last_mut() else {
                    continue;
                };
                match name {
                    "DTSTART" => {
                        change.from = NaiveDateTime::parse_from_str(v, "%Y%m%dT%H%M%S").ok();
                    }
                    "TZOFFSETTO" => change.offset = offset_seconds(v),
                    "RRULE" => change.yearly = yearly(v),
                    _ => {}
                }
            }
        }
    }
    zones
}
