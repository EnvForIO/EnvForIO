//! Typed estimates: "45m", "2h", "1h30m", "1.5h", "2小时", "1个半小时",
//! "1時間30分", or a bare number of minutes.
//! `src/lib/read-minutes.ts` reads them the same way, to say at once when one is wrong.

use std::sync::LazyLock;

use regex::Regex;

use super::han::{half_width, number, NUMBER};

/// Minutes in a typed estimate, or None when it is not one.
/// Rounds to whole minutes; zero and negative estimates are rejected.
pub fn parse_minutes(text: &str) -> Option<i64> {
    let text: String = half_width(text).to_lowercase().split_whitespace().collect();
    if text.is_empty() {
        return None;
    }
    if let Ok(minutes) = text.parse::<f64>() {
        return positive(minutes);
    }
    if let Some(minutes) = han_minutes(&text) {
        return positive(minutes);
    }
    // "1h30m", "1.5h", "90m": an optional hours part, then an optional minutes part.
    let (hours, rest) = match text.split_once('h') {
        Some((h, rest)) => (h.parse::<f64>().ok()?, rest),
        None => (0.0, text.as_str()),
    };
    let minutes = match rest.strip_suffix('m').or(rest.strip_suffix("min")) {
        Some(m) if !m.is_empty() => m.parse::<f64>().ok()?,
        Some(_) => return None, // a bare "m"
        None if rest.is_empty() => 0.0,
        None => return None,
    };
    positive(hours * 60.0 + minutes)
}

/// "2小时", "1个半小时" and "1時間半" (both an hour and a half), "1時間30分", "半小时"
fn han_minutes(text: &str) -> Option<f64> {
    static HAN: LazyLock<Regex> = LazyLock::new(|| {
        let hour = "(?:小时|小時|時間|钟头|鐘頭)";
        Regex::new(&format!(
            r"^(?:(?:(\d*\.\d+)|{NUMBER})(?:个|個)?(半)?{hour}(半)?)?(?:{NUMBER}(?:分钟|分鐘|分))?$|^(半)(?:个|個)?{hour}$"
        ))
        .unwrap()
    });
    let parts = HAN.captures(text)?;
    let part = |i: usize| parts.get(i).map(|m| m.as_str());
    if part(6).is_some() {
        return Some(30.0);
    }
    let hours = match (part(1), part(2)) {
        (Some(hours), _) => hours.parse().ok()?,
        (_, Some(hours)) => f64::from(number(hours)?),
        _ => 0.0,
    };
    let half = match (part(3), part(4)) {
        (None, None) => 0.0,
        (_, Some(_)) if part(5).is_some() => return None,
        (Some(_), Some(_)) => return None,
        _ => 30.0,
    };
    let minutes = part(5).map_or(Some(0), number)?;
    Some(hours * 60.0 + half + f64::from(minutes))
}

fn positive(minutes: f64) -> Option<i64> {
    let rounded = minutes.round();
    (rounded >= 1.0 && rounded.is_finite()).then_some(rounded as i64)
}

#[cfg(test)]
mod tests {
    use super::parse_minutes;

    /// The frontend checks the same table (`src/lib/read-minutes.test.ts`).
    #[test]
    fn reads_and_refuses_the_table() {
        let cases: serde_json::Value =
            serde_json::from_str(include_str!("duration_cases.json")).unwrap();
        for (typed, minutes) in cases["accepted"].as_object().unwrap() {
            assert_eq!(parse_minutes(typed), minutes.as_i64(), "{typed:?}");
        }
        for typed in cases["refused"].as_array().unwrap() {
            let typed = typed.as_str().unwrap();
            assert_eq!(parse_minutes(typed), None, "{typed:?}");
        }
    }
}
