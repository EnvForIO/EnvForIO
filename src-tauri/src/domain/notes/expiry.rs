//! Which old versions of a note to keep: all of the last 30 days, then the
//! last one of each day, for a year.
//!
//! A version's age counts from when the text was replaced, not from when it
//! was written: a note of two years ago that was changed just now must not
//! lose its old text at once. The text a note has now never gets old.

use chrono::{DateTime, Local, NaiveDate};

const DAY: i64 = 86_400_000; // ms
const KEEP_ALL: i64 = 30 * DAY;
const KEEP_ANY: i64 = 365 * DAY;

fn day(ms: i64) -> Option<NaiveDate> {
    let time = DateTime::from_timestamp_millis(ms)?;
    Some(time.with_timezone(&Local).date_naive())
}

/// Those of `versions` (id and time, the oldest first) to delete. `gone` is
/// when the note was deleted, if it was. Times are Unix ms.
pub fn expired(versions: &[(i64, i64)], gone: Option<i64>, now: i64) -> Vec<i64> {
    let is_expired = |i: usize| {
        let (_, at) = versions[i];
        let next = versions.get(i + 1).map(|(_, at)| *at);
        let Some(replaced) = next.or(gone) else {
            return false; // the text of now
        };
        let age = now - replaced;
        let is_last_of_day = next.is_none_or(|next| day(next) != day(at));
        age > KEEP_ANY || (age > KEEP_ALL && !is_last_of_day)
    };
    let ids = (0..versions.len()).filter(|&i| is_expired(i));
    ids.map(|i| versions[i].0).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    const HOUR: i64 = DAY / 24;

    /// Noon on the 15th of June, so the hours around it are on that day.
    fn noon() -> i64 {
        let time = Local.with_ymd_and_hms(2026, 6, 15, 12, 0, 0);
        time.unwrap().timestamp_millis()
    }

    #[test]
    fn all_for_a_month_then_one_a_day_for_a_year() {
        let now = noon();
        let old = now - 40 * DAY;
        let versions = [
            (1, now - 400 * DAY),
            (2, now - 390 * DAY), // replaced 40 days ago
            (3, old),
            (4, old + HOUR),
            (5, old + 2 * HOUR),
            (6, now - 3 * DAY),
            (7, now - 3 * DAY + HOUR),
            (8, now - HOUR),
        ];
        assert_eq!(expired(&versions, None, now), [1, 3, 4]);
        assert_eq!(expired(&versions, None, now + 330 * DAY), [1, 2, 3, 4, 6]);
    }

    #[test]
    fn the_text_of_now_stays_until_the_note_is_gone() {
        let now = noon();
        let versions = [(1, now - 900 * DAY)];
        assert_eq!(expired(&versions, None, now), [0; 0]);
        assert_eq!(expired(&versions, Some(now - 300 * DAY), now), [0; 0]);
        assert_eq!(expired(&versions, Some(now - 366 * DAY), now), [1]);
    }
}
