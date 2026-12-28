//! How much of each day meetings take: overlapping ones count once, and of
//! all of them only what lies in the working day. A call at ten in the
//! evening is no time that was there for work.

use std::collections::HashMap;

use chrono::{DateTime, Duration, Local, NaiveDate, TimeZone};

/// The working day, in hours of the clock. NOTE: there is no setting for it;
/// the available time says how long one works, not when.
const FROM: u32 = 8;
const TO: u32 = 20;

/// An event this long is a whole day ("Conference, Monday 9:00 to Friday
/// 17:00"), not a meeting.
const WHOLE_DAY: i64 = 86_400_000; // ms

fn local_day(ms: i64) -> NaiveDate {
    let utc = DateTime::from_timestamp_millis(ms).unwrap_or_default();
    utc.with_timezone(&Local).date_naive()
}

/// The working day of a date in Unix ms. No clock changes at these hours.
fn working_day(day: NaiveDate) -> Option<(i64, i64)> {
    let at = |hour| {
        let time = Local.from_local_datetime(&day.and_hms_opt(hour, 0, 0)?);
        Some(time.earliest()?.timestamp_millis())
    };
    Some((at(FROM)?, at(TO)?))
}

/// Minutes per day that the meetings (start, end in Unix ms) take.
pub fn minutes_per_day(mut meetings: Vec<(i64, i64)>) -> HashMap<NaiveDate, i64> {
    meetings.retain(|(start, end)| end > start && end - start < WHOLE_DAY);
    meetings.sort_unstable();
    let mut ms: HashMap<NaiveDate, i64> = HashMap::new();
    let mut counted = i64::MIN; // up to this moment
    for (start, end) in meetings {
        let first = local_day(start);
        // Shorter than a day, it touches two at most.
        for day in [first, first + Duration::days(1)] {
            let Some((opens, closes)) = working_day(day) else {
                continue;
            };
            let taken = end.min(closes) - start.max(opens).max(counted);
            if taken > 0 {
                *ms.entry(day).or_default() += taken;
            }
        }
        counted = counted.max(end);
    }
    ms.into_iter().map(|(day, ms)| (day, ms / 60_000)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn overlaps_count_once_and_evenings_not_at_all() {
        let monday = NaiveDate::from_ymd_opt(2026, 11, 2).unwrap();
        let at = |hour: i64| working_day(monday).unwrap().0 + (hour - 8) * 3_600_000;
        let days = minutes_per_day(vec![
            (at(7), at(9)), // from 8 on
            (at(10), at(12)),
            (at(11), at(13)),
            (at(11), at(12)), // inside the others
            (at(14), at(14)), // no length: a deadline
            (at(19), at(21)), // to 20
            (at(22), at(23)), // a call in the evening
            (at(30), at(33)), // Tuesday 6 to 9
            (at(40), at(90)), // more than a day: not a meeting
        ]);
        let tuesday = monday + Duration::days(1);
        assert_eq!(days.get(&monday), Some(&((1 + 3 + 1) * 60)));
        assert_eq!(days.get(&tuesday), Some(&60));
        assert_eq!(days.len(), 2);
    }
}
