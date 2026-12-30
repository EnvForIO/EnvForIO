//! Quick capture: a time at the start of a typed task becomes its time slot.
//!
//! "14:00-15:00 group meeting" -> 14:00 to 15:00, "group meeting"
//! "9:30 call Alice"           -> 09:30, "call Alice"
//! "下午3点到5点 组会"         -> 15:00 to 17:00, "组会"
//! Ranges may use "-", "~", "–" or "to". Anything else is left as the title.

use super::clock;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Captured {
    pub title: String,
    pub start: Option<String>, // 'HH:MM'
    pub end: Option<String>,   // 'HH:MM'
}

/// How long a slot is; None when it has no end after its start.
pub fn minutes_between(start: &str, end: &str) -> Option<i64> {
    let minutes = |text: &str| -> Option<i64> {
        let (h, m) = text.split_once(':')?;
        Some(h.parse::<i64>().ok()? * 60 + m.parse::<i64>().ok()?)
    };
    Some(minutes(end)? - minutes(start)?).filter(|length| *length > 0)
}

pub fn capture(text: &str) -> Captured {
    let text = text.trim();
    let plain = || Captured {
        title: text.to_string(),
        start: None,
        end: None,
    };
    let Some((first, rest)) = text.split_once(char::is_whitespace) else {
        return plain();
    };
    let rest = rest.trim_start();
    if rest.is_empty() {
        return plain(); // a bare time is a title, not a slot
    }

    // "14:00-15:00 title" (no spaces inside the range)
    let start = match clock::read(first) {
        None => return plain(),
        Some((start, end @ Some(_))) => {
            return Captured {
                title: rest.to_string(),
                start: Some(start),
                end,
            }
        }
        Some((start, None)) => start,
    };

    // "14:00 - 15:00 title" or "14:00 to 15:00 title"
    if let Some((sep, after)) = rest.split_once(char::is_whitespace) {
        if matches!(sep, "-" | "~" | "–" | "to") {
            if let Some((b, title)) = after.trim_start().split_once(char::is_whitespace) {
                if let Some((end, None)) = clock::read(b) {
                    return Captured {
                        title: title.trim_start().to_string(),
                        start: Some(start),
                        end: Some(end),
                    };
                }
            }
        }
    }
    Captured {
        title: rest.to_string(),
        start: Some(start),
        end: None,
    }
}

#[cfg(test)]
mod tests {
    use super::capture;

    fn parts(text: &str) -> (String, Option<String>, Option<String>) {
        let c = capture(text);
        (c.title, c.start, c.end)
    }

    fn slot(
        title: &str,
        start: &str,
        end: Option<&str>,
    ) -> (String, Option<String>, Option<String>) {
        (title.into(), Some(start.into()), end.map(Into::into))
    }

    #[test]
    fn ranges_and_single_times() {
        assert_eq!(
            parts("14:00-15:00 group meeting"),
            slot("group meeting", "14:00", Some("15:00"))
        );
        assert_eq!(
            parts("9:30~10:00 call"),
            slot("call", "09:30", Some("10:00"))
        );
        assert_eq!(
            parts("14:00 - 15:30 seminar"),
            slot("seminar", "14:00", Some("15:30"))
        );
        assert_eq!(
            parts("14:00 to 15:30 seminar"),
            slot("seminar", "14:00", Some("15:30"))
        );
        assert_eq!(parts("9:30 call Alice"), slot("call Alice", "09:30", None));
        assert_eq!(parts("下午3点 组会"), slot("组会", "15:00", None));
        assert_eq!(
            parts("午後3時から5時　ゼミ"),
            slot("ゼミ", "15:00", Some("17:00"))
        );
    }

    #[test]
    fn everything_else_stays_a_title() {
        for text in [
            "read paper",
            "25:00 nope",
            "14:00",
            "3.5h of writing",
            "1:2:3 x",
            "10-20 pages",
            "3点 总结",    // three points
            "下午3点开会", // nothing sets it apart
        ] {
            assert_eq!(parts(text), (text.to_string(), None, None), "{text:?}");
        }
    }
}
