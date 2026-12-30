//! Which calendar day "now" belongs to.
//!
//! A new day starts at midnight by default, like the calendar. People who
//! work late can move the rollover (Preferences → Planning → Day start, e.g.
//! 04:00), and then working until 01:30 still counts as the previous day.
//! The rollover is a setting; it is loaded at startup and kept here so that
//! `today()` needs no database.

use std::sync::atomic::{AtomicU32, Ordering};

use chrono::{
    DateTime, Datelike, Duration, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Timelike,
    Utc,
};

/// The default start of a new day: midnight.
pub const DEFAULT_DAY_START: NaiveTime = NaiveTime::MIN;

/// The current rollover, in minutes after midnight.
static DAY_START_MINUTES: AtomicU32 = AtomicU32::new(0);

pub fn set_day_start(time: NaiveTime) {
    DAY_START_MINUTES.store(time.hour() * 60 + time.minute(), Ordering::Relaxed);
}

pub fn day_start() -> NaiveTime {
    let m = DAY_START_MINUTES.load(Ordering::Relaxed);
    NaiveTime::from_hms_opt(m / 60, m % 60, 0).unwrap_or(DEFAULT_DAY_START)
}

/// The EnvForIO day a UTC RFC 3339 timestamp (`done_at` and friends) falls on.
pub fn day_of_timestamp(timestamp: &str) -> Option<NaiveDate> {
    let utc = DateTime::parse_from_rfc3339(timestamp).ok()?;
    Some(day_of(utc.with_timezone(&Local).naive_local(), day_start()))
}

/// When an EnvForIO day starts and ends, as `now_timestamp` writes moments, so
/// SQL can compare `done_at` with them: from the first, before the second.
pub fn bounds(day: NaiveDate) -> (String, String) {
    let next = day + Duration::days(1);
    (starts(day).to_rfc3339(), starts(next).to_rfc3339())
}

/// The moment an EnvForIO day starts.
pub fn starts(day: NaiveDate) -> DateTime<Utc> {
    let local = day.and_time(day_start());
    // Where the clocks go forward this time may not exist: an hour later does.
    [local, local + Duration::hours(1)]
        .iter()
        .find_map(|t| Local.from_local_datetime(t).earliest())
        .map_or(local.and_utc(), |t| t.to_utc())
}

/// The EnvForIO day of a moment in Unix ms.
pub fn day_of_ms(ms: i64) -> NaiveDate {
    let utc = DateTime::from_timestamp_millis(ms).unwrap_or_default();
    day_of(utc.with_timezone(&Local).naive_local(), day_start())
}

/// The EnvForIO day that a local date-time falls in.
pub fn day_of(local: NaiveDateTime, day_start: NaiveTime) -> NaiveDate {
    if local.time() < day_start {
        local.date() - Duration::days(1)
    } else {
        local.date()
    }
}

/// Today as EnvForIO sees it, formatted 'YYYY-MM-DD' like the database stores dates.
pub fn today() -> String {
    day_of(Local::now().naive_local(), day_start()).to_string()
}

/// A moment for the middle of a sentence, as the interface writes it
/// (`src/lib/day-label.ts`): "today, 09:15", "Dec 27, 09:15", with the year
/// when it is more than about half a year away.
pub fn written(at: DateTime<Local>, now: DateTime<Local>) -> String {
    match (now.date_naive() - at.date_naive()).num_days() {
        0 => format!("today, {}", at.format("%H:%M")),
        1 => format!("yesterday, {}", at.format("%H:%M")),
        _ => written_to_stay(at, now),
    }
}

/// The same for a text that is read on other days too, such as a note, where
/// "today" would be wrong tomorrow: always "Dec 27, 09:15".
pub fn written_to_stay(at: DateTime<Local>, now: DateTime<Local>) -> String {
    let day = month_day(at.date_naive(), now.date_naive());
    format!("{day}, {}", at.format("%H:%M"))
}

/// Nearer than this a day needs no year: there is only one it can be.
const HALF_YEAR: u64 = 183; // days

pub fn is_far(day: NaiveDate, today: NaiveDate) -> bool {
    (today - day).num_days().unsigned_abs() > HALF_YEAR
}

/// "Dec 27", or "Dec 27, 2025".
pub fn month_day(day: NaiveDate, today: NaiveDate) -> String {
    let form = match is_far(day, today) {
        true => "%b %-d, %Y",
        false => "%b %-d",
    };
    day.format(form).to_string()
}

/// "Dec 27 to Jan 3"; a year both have is written once, at the end.
pub fn day_range(from: NaiveDate, to: NaiveDate, today: NaiveDate) -> String {
    if !is_far(from, today) && !is_far(to, today) {
        return format!("{} to {}", from.format("%b %-d"), to.format("%b %-d"));
    }
    let form = match from.year() == to.year() {
        true => "%b %-d",
        false => "%b %-d, %Y",
    };
    format!("{} to {}", from.format(form), to.format("%b %-d, %Y"))
}

/// The current time as an RFC 3339 UTC timestamp, for `created_at` and friends.
pub fn now_timestamp() -> String {
    chrono::Utc::now().to_rfc3339()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(date: &str, time: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(&format!("{date} {time}"), "%Y-%m-%d %H:%M").unwrap()
    }

    fn seven() -> NaiveTime {
        NaiveTime::from_hms_opt(7, 0, 0).unwrap()
    }

    #[test]
    fn writes_moments_as_the_interface_does() {
        let at = |date, time| Local.from_local_datetime(&at(date, time)).unwrap();
        let say = |date| written(at(date, "15:07"), at("2026-12-28", "16:00"));
        assert_eq!(say("2026-12-28"), "today, 15:07");
        assert_eq!(say("2026-12-27"), "yesterday, 15:07");
        assert_eq!(say("2026-12-05"), "Dec 5, 15:07");
        assert_eq!(say("2026-01-12"), "Jan 12, 2026, 15:07");
        let stays = |date| written_to_stay(at(date, "15:07"), at("2026-12-28", "16:00"));
        assert_eq!(stays("2026-12-28"), "Dec 28, 15:07");
        assert_eq!(stays("2026-01-12"), "Jan 12, 2026, 15:07");
    }

    #[test]
    fn a_range_has_a_year_only_when_it_is_far() {
        let day = |text: &str| -> NaiveDate { text.parse().unwrap() };
        let today = day("2026-12-28");
        let say = |from, to| day_range(day(from), day(to), today);
        assert_eq!(say("2026-12-28", "2027-01-03"), "Dec 28 to Jan 3");
        assert_eq!(say("2026-03-02", "2026-03-08"), "Mar 2 to Mar 8, 2026");
        assert_eq!(
            say("2025-12-29", "2026-01-04"),
            "Dec 29, 2025 to Jan 4, 2026"
        );
    }

    #[test]
    fn by_default_the_day_changes_at_midnight() {
        assert_eq!(
            day_of(at("2026-11-22", "00:00"), DEFAULT_DAY_START).to_string(),
            "2026-11-22"
        );
        assert_eq!(
            day_of(at("2026-11-21", "23:59"), DEFAULT_DAY_START).to_string(),
            "2026-11-21"
        );
    }

    #[test]
    fn before_a_later_rollover_is_still_yesterday() {
        assert_eq!(
            day_of(at("2026-11-20", "01:30"), seven()).to_string(),
            "2026-11-19"
        );
        assert_eq!(
            day_of(at("2026-11-20", "06:59"), seven()).to_string(),
            "2026-11-19"
        );
    }

    #[test]
    fn from_the_rollover_on_it_is_today() {
        assert_eq!(
            day_of(at("2026-11-20", "07:00"), seven()).to_string(),
            "2026-11-20"
        );
        assert_eq!(
            day_of(at("2026-11-20", "23:59"), seven()).to_string(),
            "2026-11-20"
        );
    }

    #[test]
    fn now_is_within_the_bounds_of_its_day() {
        let now = now_timestamp();
        let day = day_of_timestamp(&now).unwrap();
        let (from, to) = bounds(day);
        assert!(from <= now && now < to);
        assert_eq!(bounds(day + Duration::days(1)).0, to);
    }

    #[test]
    fn rollover_crosses_month_and_year() {
        assert_eq!(
            day_of(at("2027-01-01", "03:00"), seven()).to_string(),
            "2026-12-31"
        );
    }
}
