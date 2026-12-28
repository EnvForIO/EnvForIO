//! When EnvForIO was used, and so what "since you last worked" means.
//!
//! EnvForIO stays in the tray for weeks, so neither its start nor its window
//! says when somebody worked. A use is a click, a key or scrolling in the main
//! window. The small windows do not count: they show no news, so a task added
//! there on Sunday must not take away what ended on Saturday.
//!
//! A new stretch of work begins with the first use after a night: at least
//! `NIGHT` away, and on another day than the one the last stretch began on.
//! Both, because either alone is wrong:
//! - working past midnight is still the same stretch
//! - an afternoon away is not a new day, and must not take away the news of
//!   the morning that are not answered yet

use chrono::NaiveDate;

const HOUR: i64 = 3_600_000; // ms
pub const NIGHT: i64 = 4 * HOUR; // short, for those who work late and start early
/// Nothing older is news.
pub const WEEK: i64 = 7 * 24 * HOUR;

/// Times are Unix milliseconds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct UseTimes {
    pub last: i64,           // the last use
    pub began: i64,          // the first use of this stretch
    pub before: Option<i64>, // the last use of the stretch before; None: there was none
}

/// The times once EnvForIO is used at `now`. Also what they are while the
/// user looks at it and has not touched anything yet.
pub fn used(times: Option<UseTimes>, now: i64, day_of: impl Fn(i64) -> NaiveDate) -> UseTimes {
    let Some(times) = times else {
        return UseTimes {
            last: now,
            began: now,
            before: None,
        };
    };
    let was_night = now - times.last >= NIGHT && day_of(now) != day_of(times.began);
    if was_night {
        UseTimes {
            last: now,
            began: now,
            before: Some(times.last),
        }
    } else {
        UseTimes { last: now, ..times }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{DateTime, NaiveDateTime};

    fn at(text: &str) -> i64 {
        let time = NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M").unwrap();
        time.and_utc().timestamp_millis()
    }

    fn day_of(ms: i64) -> NaiveDate {
        DateTime::from_timestamp_millis(ms).unwrap().date_naive()
    }

    /// Uses EnvForIO at each time and gives the last use before this stretch.
    fn since(uses: &[&str]) -> Option<i64> {
        let mut times = None;
        for time in uses {
            times = Some(used(times, at(time), day_of));
        }
        times.unwrap().before
    }

    #[test]
    fn a_weekend_away_is_since_friday() {
        let friday = ["2026-12-25 09:00", "2026-12-25 18:20"];
        assert_eq!(since(&friday), None); // the first day ever
        let monday = [&friday[..], &["2026-12-28 09:02", "2026-12-28 17:00"]].concat();
        assert_eq!(since(&monday), Some(at("2026-12-25 18:20")));
        let tuesday = [&monday[..], &["2026-12-29 08:50"]].concat();
        assert_eq!(since(&tuesday), Some(at("2026-12-28 17:00")));
    }

    #[test]
    fn a_break_on_the_same_day_changes_nothing() {
        let day = [
            "2026-12-27 18:00",
            "2026-12-28 09:00",
            "2026-12-28 09:30",
            "2026-12-28 16:00", // more than NIGHT, still Monday
        ];
        assert_eq!(since(&day), Some(at("2026-12-27 18:00")));
    }

    #[test]
    fn working_past_midnight_is_one_stretch() {
        let late = [
            "2026-12-28 20:00",
            "2026-12-28 23:50",
            "2026-12-29 00:40", // another day, but no night between
        ];
        assert_eq!(since(&late), None);
        let morning = [&late[..], &["2026-12-29 09:00"]].concat();
        assert_eq!(since(&morning), Some(at("2026-12-29 00:40")));
    }

    #[test]
    fn a_clock_set_back_is_no_night() {
        let uses = ["2026-12-28 09:00", "2026-12-20 09:00", "2026-12-20 09:05"];
        assert_eq!(since(&uses), None);
    }
}
