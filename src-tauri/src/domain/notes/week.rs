//! The week a note for the group meeting is about: Monday to Sunday, called
//! by its ISO week, "2026-W53". The year is that of the week, not of the
//! day: January 1, 2027 is still in 2026-W53.

use chrono::{Datelike, Days, Duration, NaiveDate};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Week {
    pub first: NaiveDate, // Monday
    pub last: NaiveDate,  // Sunday
}

impl Week {
    pub fn of(day: NaiveDate) -> Self {
        let first = day - Days::new(u64::from(day.weekday().num_days_from_monday()));
        Self {
            first,
            last: first + Days::new(6),
        }
    }

    /// `offset` weeks later; earlier when it is negative.
    pub fn moved(self, offset: i32) -> Self {
        Self::of(self.first + Duration::weeks(i64::from(offset)))
    }

    /// "2026-W53", as Obsidian and most calendars write it.
    pub fn name(self) -> String {
        let week = self.first.iso_week();
        format!("{}-W{:02}", week.year(), week.week())
    }

    pub fn path(self) -> String {
        format!("Weekly/{}.md", self.name())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn week(day: &str) -> Week {
        Week::of(day.parse().unwrap())
    }

    #[test]
    fn the_end_of_a_year_belongs_to_one_week() {
        for day in ["2026-12-28", "2026-12-31", "2027-01-01", "2027-01-03"] {
            assert_eq!(week(day).name(), "2026-W53", "{day}");
        }
        assert_eq!(week("2027-01-04").name(), "2027-W01");
        assert_eq!(week("2027-01-04").moved(-1), week("2026-12-28"));
        assert_eq!(week("2026-12-28").moved(-1).path(), "Weekly/2026-W52.md");
        // A year that begins before January does.
        assert_eq!(week("2024-12-30").name(), "2025-W01");
    }
}
