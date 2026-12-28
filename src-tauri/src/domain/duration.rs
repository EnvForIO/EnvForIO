//! Typed estimates: "45m", "2h", "1h30m", "1.5h", or a bare number of minutes.
//! `src/lib/read-minutes.ts` reads them the same way, to say at once when one is wrong.

/// Minutes in a typed estimate, or None when it is not one.
/// Rounds to whole minutes; zero and negative estimates are rejected.
pub fn parse_minutes(text: &str) -> Option<i64> {
    let text = text.trim().to_lowercase().replace(' ', "");
    if text.is_empty() {
        return None;
    }
    if let Ok(minutes) = text.parse::<f64>() {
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
