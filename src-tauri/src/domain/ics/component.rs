//! The events and to-dos of a file, one by one as written. Parts inside them
//! (VALARM has a DESCRIPTION and a DURATION of its own) are left out.

use chrono::Duration;

use super::text::{long_text, short_text, Line};
use super::time::{duration, time, times, Time};
use super::zone::Zones;

pub const LONGEST_NOTE: usize = 6000; // characters of a description kept

/// Beyond this a file is not a calendar any more; the rest is left out.
pub const MOST: usize = 20_000;

#[derive(Default)]
pub struct Written {
    pub is_todo: bool,
    pub uid: String,
    pub sequence: i64, // of several versions the highest counts
    pub title: String,
    pub location: String,
    pub description: String,
    pub organizer: String,
    pub url: String,
    pub meeting: String, // the address of an online meeting, where it has a line of its own
    pub start: Option<Time>,
    pub end: Option<Time>, // of a to-do: due
    pub length: Option<Duration>,
    pub rule: Option<String>,
    pub extra: Vec<Time>,         // RDATE
    pub skipped: Vec<Time>,       // EXDATE
    pub instead_of: Option<Time>, // RECURRENCE-ID: this one date of the event `uid`
    pub is_cancelled: bool,
    pub is_done: bool,            // a finished to-do
    pub is_free: bool,            // the time is not taken ("Show as: free")
    pub bad_date: Option<String>, // a start that cannot be read
    pub is_cut_off: bool,         // the file ends, or the next one begins, in the middle
    says_all_day: bool,           // Exchange writes some whole days as midnight to midnight
}

impl Written {
    fn take(&mut self, line: &Line, zones: &mut Zones) {
        match line.name.as_str() {
            "UID" => self.uid = line.value.to_string(),
            "SEQUENCE" => self.sequence = line.value.parse().unwrap_or(0),
            "SUMMARY" => self.title = short_text(line.value),
            "LOCATION" => self.location = short_text(line.value),
            "DESCRIPTION" => self.description = long_text(line.value, LONGEST_NOTE),
            "URL" => self.url = line.value.to_string(),
            "ORGANIZER" => {
                let address = line.value.strip_prefix("mailto:").unwrap_or(line.value);
                let address = address.strip_prefix("MAILTO:").unwrap_or(address);
                self.organizer = short_text(line.param("CN").unwrap_or(address));
            }
            "X-MICROSOFT-SKYPETEAMSMEETINGURL"
            | "X-MICROSOFT-ONLINEMEETINGEXTERNALLINK"
            | "X-GOOGLE-CONFERENCE"
            | "CONFERENCE" => self.meeting = line.value.to_string(),
            "DTSTART" => {
                self.start = time(line, zones);
                self.bad_date = self.start.is_none().then(|| short_text(line.value));
            }
            "DTEND" | "DUE" => self.end = time(line, zones),
            "DURATION" => self.length = duration(line.value),
            "RRULE" => self.rule = Some(line.value.to_string()),
            "RDATE" => self.extra.extend(times(line, zones)),
            "EXDATE" => self.skipped.extend(times(line, zones)),
            "RECURRENCE-ID" => self.instead_of = time(line, zones),
            "STATUS" => {
                self.is_cancelled = line.value.eq_ignore_ascii_case("CANCELLED");
                self.is_done = line.value.eq_ignore_ascii_case("COMPLETED");
            }
            "TRANSP" => self.is_free |= line.value.eq_ignore_ascii_case("TRANSPARENT"),
            "X-MICROSOFT-CDO-BUSYSTATUS" => {
                self.is_free |= line.value.eq_ignore_ascii_case("FREE");
            }
            "X-MICROSOFT-CDO-ALLDAYEVENT" => {
                self.says_all_day = line.value.eq_ignore_ascii_case("TRUE");
            }
            _ => {}
        }
    }

    fn finish(mut self) -> Self {
        if self.says_all_day {
            let day = |t: Option<Time>| t.map(|t| Time::Date(t.naive().date()));
            (self.start, self.end) = (day(self.start), day(self.end));
            for t in self.skipped.iter_mut().chain(&mut self.extra) {
                *t = Time::Date(t.naive().date());
            }
        }
        self
    }

    /// How long each date of the event lasts, in ms (an all-day event
    /// without an end lasts one day; a timed one, no time).
    pub fn length_ms(&self, start: Time) -> i64 {
        const DAY: i64 = 86_400_000;
        let length = match (start.ms(), self.end.and_then(Time::ms), self.length) {
            (Some(from), Some(to), _) => to - from,
            (_, _, Some(length)) => length.num_milliseconds(),
            _ => 0,
        };
        match start {
            Time::Date(_) if length <= 0 => DAY,
            _ => length.max(0),
        }
    }
}

/// What a file holds, and how many more there were after `MOST`.
pub struct Contents {
    pub list: Vec<Written>,
    pub left_out: usize,
}

pub fn contents(lines: &[Line], zones: &mut Zones) -> Contents {
    let mut out = Contents {
        list: Vec::new(),
        left_out: 0,
    };
    let mut current: Option<Written> = None;
    let mut inside: Option<&str> = None; // a part of the event that is skipped
    let mut push = |done: Option<Written>, is_cut_off: bool| {
        let Some(mut done) = done else { return };
        done.is_cut_off = is_cut_off;
        if out.list.len() < MOST {
            out.list.push(done.finish());
        } else {
            out.left_out += 1;
        }
    };
    for line in lines {
        let value = line.value;
        match line.name.as_str() {
            "BEGIN" if matches!(value, "VEVENT" | "VTODO") => {
                push(current.take(), true);
                inside = None;
                current = Some(Written {
                    is_todo: value == "VTODO",
                    ..Written::default()
                });
            }
            "END" if matches!(value, "VEVENT" | "VTODO") => push(current.take(), false),
            "END" if value == "VCALENDAR" => push(current.take(), true),
            "BEGIN" if inside.is_none() => inside = Some(value),
            "END" if inside == Some(value) => inside = None,
            _ => {
                if let (Some(event), None) = (current.as_mut(), inside) {
                    event.take(line, zones);
                }
            }
        }
    }
    push(current.take(), true);
    out
}
