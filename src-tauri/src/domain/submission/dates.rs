//! The dates of a submission: the day to finish on, whether the site is to
//! be looked at today, and when to remind of a deadline. Times are local;
//! days 'YYYY-MM-DD', which sort as text.

use chrono::{Duration, NaiveDate, NaiveDateTime, NaiveTime};

const MORNING: u32 = 6; // a deadline before it is met the evening before
const NIGHT_FROM: u32 = 22; // no reminder from here
const NIGHT_TO: u32 = 8; // until here
const EVENING: u32 = 20; // but at this hour before

/// The day to have it done on: 04:00 on Tuesday means Monday.
pub fn finish_on(due: NaiveDateTime) -> NaiveDate {
    match due.time() < at(MORNING) {
        true => due.date() - Duration::days(1),
        false => due.date(),
    }
}

fn at(hour: u32) -> NaiveTime {
    NaiveTime::from_hms_opt(hour, 0, 0).expect("an hour of the day")
}

/// When to remind of `due`, `hours` before it; not at night.
pub fn remind_at(due: NaiveDateTime, hours: i64) -> NaiveDateTime {
    let moment = due - Duration::hours(hours);
    if moment.time() < at(NIGHT_TO) {
        (moment.date() - Duration::days(1)).and_time(at(EVENING))
    } else if moment.time() >= at(NIGHT_FROM) {
        moment.date().and_time(at(EVENING))
    } else {
        moment
    }
}

// ---------------------------------------------------------------------------
// Looking at the site

/// Why to look at the site.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LookFor {
    Decision,
    Reviews,
    Any, // the day the user picked
}

/// What decides it. The caller leaves out submissions with a decision.
#[derive(Debug, Clone, Default)]
pub struct Looks<'a> {
    pub noted_on: String,
    pub look_on: Option<&'a str>,
    pub reviews_on: Option<&'a str>, // None once they are out
    pub decision_from: Option<&'a str>,
    pub decision_to: Option<&'a str>,
}

/// The day that has come: what for, the venue's or the user's day, and since
/// when to ask, which is a day later once nothing was out on the day itself.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Look<'a> {
    pub what: LookFor,
    pub day: &'a str,
    pub since: String,
}

/// The latest venue's day that is still open, else the day the user picked.
/// A venue's day is open until something is noted after it. Noted on the day
/// itself, venues being late, it is asked again the day after, or on the day
/// that the user picked then.
pub fn to_look<'a>(looks: &Looks<'a>, today: &str) -> Option<Look<'a>> {
    let noted = looks.noted_on.as_str();
    let venue = [
        (LookFor::Decision, looks.decision_to),
        (LookFor::Decision, looks.decision_from),
        (LookFor::Reviews, looks.reviews_on),
    ];
    for (what, day) in venue {
        let Some(day) = day else { continue };
        let since = if noted < day {
            day.to_string()
        } else if noted == day && looks.look_on.is_none() {
            next_day(day)?
        } else {
            continue;
        };
        if since.as_str() <= today {
            return Some(Look { what, day, since });
        }
    }
    let day = looks.look_on.filter(|day| *day <= today)?;
    Some(Look {
        what: LookFor::Any,
        day,
        since: day.to_string(),
    })
}

fn next_day(day: &str) -> Option<String> {
    let day: NaiveDate = day.parse().ok()?;
    Some((day + Duration::days(1)).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn time(text: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M").unwrap()
    }

    #[test]
    fn a_deadline_at_night_is_the_day_before() {
        let on = |text| finish_on(time(text)).to_string();
        assert_eq!(on("2027-01-05 04:00"), "2027-01-04");
        assert_eq!(on("2027-01-05 05:59"), "2027-01-04");
        assert_eq!(on("2027-01-05 06:00"), "2027-01-05");
        assert_eq!(on("2027-01-05 23:59"), "2027-01-05");
        assert_eq!(on("2027-01-01 00:00"), "2026-12-31");
    }

    #[test]
    fn nobody_is_reminded_at_night() {
        let of = |due, hours| remind_at(time(due), hours).to_string();
        assert_eq!(of("2027-01-05 04:00", 12), "2027-01-04 16:00:00");
        assert_eq!(of("2027-01-05 04:00", 48), "2027-01-02 20:00:00");
        assert_eq!(of("2027-01-05 19:59", 12), "2027-01-04 20:00:00");
        assert_eq!(of("2027-01-05 20:00", 12), "2027-01-05 08:00:00");
        assert_eq!(of("2027-01-05 22:30", 48), "2027-01-03 20:00:00");
        assert_eq!(of("2027-01-05 10:00", 12), "2027-01-04 20:00:00");
        // Midnight is the evening, not the one before.
        assert_eq!(of("2027-01-05 12:00", 12), "2027-01-04 20:00:00");
    }

    #[test]
    fn a_day_that_has_come_stays_until_something_is_noted() {
        let looks = Looks {
            noted_on: "2026-12-10".into(),
            reviews_on: Some("2026-12-15"),
            decision_from: Some("2026-12-21"),
            decision_to: Some("2026-12-22"),
            look_on: None,
        };
        let on = |looks: &Looks<'static>, today| to_look(looks, today).map(|look| look.what);
        assert_eq!(on(&looks, "2026-12-14"), None);
        assert_eq!(on(&looks, "2026-12-15"), Some(LookFor::Reviews));
        assert_eq!(on(&looks, "2026-12-30"), Some(LookFor::Decision));
        let noted = |day: &str| Looks {
            noted_on: day.into(),
            ..looks.clone()
        };
        assert_eq!(on(&noted("2026-12-15"), "2026-12-15"), None);
        // Nothing on the first of two days: the second is asked for too.
        assert_eq!(on(&noted("2026-12-21"), "2026-12-21"), None);
        assert_eq!(
            on(&noted("2026-12-21"), "2026-12-22"),
            Some(LookFor::Decision)
        );
        // Nothing on the last day: the venue is late, so again the day after.
        assert_eq!(on(&noted("2026-12-22"), "2026-12-22"), None);
        assert_eq!(
            to_look(&noted("2026-12-22"), "2026-12-30"),
            Some(Look {
                what: LookFor::Decision,
                day: "2026-12-22",
                since: "2026-12-23".into()
            })
        );
        assert_eq!(
            on(&noted("2026-12-15"), "2026-12-16"),
            Some(LookFor::Reviews)
        );
        // Then the user says when, or that they want no reminder.
        assert_eq!(on(&noted("2026-12-23"), "2026-12-30"), None);
        let picked = Looks {
            look_on: Some("2027-01-05"),
            ..noted("2026-12-22")
        };
        assert_eq!(on(&picked, "2026-12-30"), None);
        assert_eq!(on(&picked, "2027-01-05"), Some(LookFor::Any));

        let picked = Looks {
            noted_on: "2026-12-10".into(),
            look_on: Some("2026-12-24"),
            ..Looks::default()
        };
        assert_eq!(on(&picked, "2026-12-23"), None);
        assert_eq!(on(&picked, "2026-12-28"), Some(LookFor::Any));
    }
}
