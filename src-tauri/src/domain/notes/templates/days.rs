//! Days in a template: "tomorrow" at the end of a to-do, which becomes that
//! day when the note is made, and `{{date:YYYY-MM}}` as Obsidian has it.

use std::sync::LazyLock;

use chrono::{Datelike, Days, NaiveDate, NaiveDateTime};
use regex::Regex;

static TODO: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(concat!(
        r"(?i)^(\s*(?:[-*+]|\d+[.)])\s+\[ \]\s+\S.*?)\s+(?:(due|by|on)\s+)?",
        r"(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|",
        r"mon|tue|wed|thu|fri|今天|明天|今日|明日)$"
    ))
    .unwrap()
});
/// "the week before Monday" is no day to do it on. As in a task's title.
static BOUND: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(concat!(
        r"(?i)\s(?:for|of|since|until|till|before|after|from|to|the|a|an|this|last|next|every|each|",
        r"per|vs|and|or|than|in|with|at|about|over|within|between|is|was|not|due|by|on)$"
    ))
    .unwrap()
});

fn day_named(word: &str, today: NaiveDate) -> NaiveDate {
    let word = word.to_lowercase();
    match word.as_str() {
        "today" | "今天" | "今日" => today,
        "tomorrow" | "明天" | "明日" => today + Days::new(1),
        _ => {
            let days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
            let wanted = days.iter().position(|day| word.starts_with(day));
            let (wanted, now) = (wanted.unwrap_or(0) as u64, today.weekday());
            let now = u64::from(now.num_days_from_monday());
            // Said on a Friday, "Friday" is the next one.
            today + Days::new((wanted + 7 - now - 1) % 7 + 1)
        }
    }
}

/// The to-do with the day itself in place of the words for it; None when it
/// ends in none.
pub fn todo_on(line: &str, today: NaiveDate) -> Option<String> {
    let found = TODO.captures(line.trim_end())?;
    let what = &found[1];
    if BOUND.is_match(what) {
        return None;
    }
    let due = match found.get(2).map(|word| word.as_str().to_lowercase()) {
        Some(word) if word != "on" => "due ",
        _ => "",
    };
    Some(format!("{what} {due}{}", day_named(&found[3], today)))
}

static LETTERS: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\[([^\]]*)\]|YYYY|YY|GGGG|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|mm|ss|WW|(?s:.)")
        .unwrap()
});

/// The moment in moment.js's letters. None for one with others than these.
pub fn written(format: &str, at: NaiveDateTime) -> Option<String> {
    let mut out = String::new();
    for found in LETTERS.captures_iter(format) {
        let letters = match &found[0] {
            _ if found.get(1).is_some() => {
                out += &found[1];
                continue;
            }
            "YYYY" => "%Y",
            "YY" => "%y",
            "GGGG" => "%G",
            "MMMM" => "%B",
            "MMM" => "%b",
            "MM" => "%m",
            "M" => "%-m",
            "DD" => "%d",
            "D" => "%-d",
            "dddd" => "%A",
            "ddd" => "%a",
            "HH" => "%H",
            "H" => "%-H",
            "mm" => "%M",
            "ss" => "%S",
            "WW" => "%V",
            other if other.starts_with(|c: char| c.is_ascii_alphabetic()) => return None,
            other => {
                out += other;
                continue;
            }
        };
        out += &at.format(letters).to_string();
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_to_do_gets_its_day() {
        let wednesday = NaiveDate::from_ymd_opt(2026, 12, 30).unwrap();
        let of = |line: &str| todo_on(line, wednesday).unwrap_or_default();
        assert_eq!(
            of("- [ ] look again tomorrow"),
            "- [ ] look again 2026-12-31"
        );
        assert_eq!(
            of("  1. [ ] send it by Friday"),
            "  1. [ ] send it due 2027-01-01"
        );
        assert_eq!(of("* [ ] redo on wed "), "* [ ] redo 2027-01-06");
        assert_eq!(of("- [ ] 整理笔记 明天"), "- [ ] 整理笔记 2026-12-31");
        for no_day in [
            "- [ ] plan the week before Monday",
            "- [ ] tomorrow",
            "- [x] done tomorrow",
            "- look tomorrow",
            "- [ ] tidy the notes",
        ] {
            assert_eq!(of(no_day), "", "{no_day}");
        }
    }

    #[test]
    fn a_format_of_obsidian_is_followed_or_left() {
        let at = "2027-01-01T09:05:07".parse().unwrap();
        for (format, said) in [
            ("YYYY-MM-DD HH:mm", Some("2027-01-01 09:05")),
            ("YYYYMMDD[T]HHmmss", Some("20270101T090507")),
            ("dddd, D MMMM", Some("Friday, 1 January")),
            ("GGGG-[W]WW", Some("2026-W53")),
            ("Do MMMM", None),
            ("hh:mm A", None),
        ] {
            assert_eq!(written(format, at).as_deref(), said, "{format}");
        }
    }
}
