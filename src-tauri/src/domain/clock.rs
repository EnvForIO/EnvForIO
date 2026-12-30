//! A typed time of day, or two: "14:00", "14:00-15:30", "下午3点",
//! "下午3点到5点半", "午後3時". `src/lib/read-clock.ts` reads them the same way, to
//! find the time behind a day ("明天下午3点").
//!
//! Notable rule: "3点" alone is not read. It could be three in the night, in
//! the afternoon, or three points. From 7 on it is the hour of the day.

use std::sync::LazyLock;

use regex::Regex;

use super::han::{half_width, number, NUMBER};

const EARLY: [&str; 6] = ["上午", "早上", "早晨", "凌晨", "午前", "朝"];
const LATE: [&str; 6] = ["下午", "午後", "傍晚", "晚上", "今晚", "夜"];
const NOON: &str = "中午";

static CLOCK: LazyLock<Regex> = LazyLock::new(|| {
    let half = format!("{}|{}|{NOON}", EARLY.join("|"), LATE.join("|"));
    Regex::new(&format!(
        r"^({half})?(?:{NUMBER}:(\d{{2}})|{NUMBER}[点點时時](?:(半)|整|{NUMBER}分?)?)$"
    ))
    .unwrap()
});
static BETWEEN: LazyLock<Regex> = LazyLock::new(|| Regex::new("[-~–〜]|到|至|から").unwrap());

/// Minutes after midnight. `after`: the first of two times.
fn minutes_in(text: &str, after: Option<u32>) -> Option<u32> {
    let parts = CLOCK.captures(text)?;
    let part = |i: usize| parts.get(i).map(|m| m.as_str());
    let in_words = part(4);
    let mut h = number(part(2).or(in_words)?)?;
    let m = match part(5) {
        Some(_) => 30,
        None => part(3).or(part(6)).map_or(Some(0), number)?,
    };
    match part(1) {
        // "下午3点到5点": the second is in the same half of the day.
        None if h < 12 && after.is_some_and(|start| start >= 12 * 60) => h += 12,
        None if in_words.is_some() && h < 7 && after.is_none() => return None,
        None => {}
        Some(NOON) => match h {
            1 | 2 => h += 12,
            11 | 12 => {}
            _ => return None,
        },
        Some(_) if h > 12 => return None,
        Some(half) if h == 12 && !matches!(half, "凌晨" | "午前") => return None,
        Some(half) if LATE.contains(&half) => h += 12,
        Some(_) => h %= 12,
    }
    (h < 24 && m < 60).then_some(h * 60 + m)
}

/// 'HH:MM' and, of two, the second; None when it is no time.
pub fn read(text: &str) -> Option<(String, Option<String>)> {
    let text: String = half_width(text).split_whitespace().collect();
    let mut parts = BETWEEN.split(&text);
    let start = minutes_in(parts.next()?, None)?;
    let end = match parts.next() {
        Some(end) => Some(minutes_in(end, Some(start))?),
        None => None,
    };
    let written = |m: u32| format!("{:02}:{:02}", m / 60, m % 60);
    (parts.next().is_none()).then(|| (written(start), end.map(written)))
}

#[cfg(test)]
mod tests {
    use super::read;

    /// The frontend checks the same table (`src/lib/read-clock.test.ts`).
    #[test]
    fn reads_and_refuses_the_table() {
        let cases: serde_json::Value =
            serde_json::from_str(include_str!("clock_cases.json")).unwrap();
        for (typed, clock) in cases["accepted"].as_object().unwrap() {
            assert_eq!(serde_json::json!(read(typed)), *clock, "{typed:?}");
        }
        for typed in cases["refused"].as_array().unwrap() {
            let typed = typed.as_str().unwrap();
            assert_eq!(read(typed), None, "{typed:?}");
        }
    }
}
