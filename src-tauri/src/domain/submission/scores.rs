//! The score and the confidence in the text of one review: "Rating: 6:
//! marginally above the acceptance threshold", "Overall assessment = 3.5",
//! "Score: 7/10", or the label on one line and the number on the next.
//!
//! Never guesses: a range, a number that goes on as prose ("Overall: 3 of the
//! figures"), or two different numbers under one label give no score. What a
//! score is out of is told only where the text says so.

use std::sync::LazyLock;

use regex::Regex;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Number {
    pub value: f64,
    pub max: Option<f64>,
}

/// Labels of the reviewer's verdict, the one that counts first. Sub-scores
/// (soundness, novelty) are not among them.
const VERDICT: &[&str] = &[
    "final rating",
    "final score",
    "final recommendation",
    "overall recommendation",
    "overall assessment",
    "overall evaluation",
    "overall rating",
    "overall score",
    "overall merit",
    "overall",
    "paper rating",
    "rating",
    "recommendation",
    "preliminary rating",
    "score",
];

const CONFIDENCE: &[&str] = &[
    "confidence",
    "confidence score",
    "confidence level",
    "confidence rating",
    "reviewer confidence",
    "reviewer's confidence",
    "reviewer s confidence",
    "overall confidence",
];

/// (list mark) label (scale) sign rest
static LINE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?x)^(?:[-*•>]\s+|\(?[A-Za-z]?\d{1,2}[.)]\s+)?
          (?P<label>[A-Za-z][A-Za-z'’\ ]{3,30}?)\s*
          (?:[(\[](?P<scale>[^)\]]*)[)\]])?\s*
          (?P<sign>[:=–—-])?\s*
          (?P<rest>[-+]?\d.*)?$",
    )
    .expect("a pattern")
});

/// The number, what it is out of, and what follows.
static NUMBER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^([-+]?\d{1,3}(?:\.\d{1,2})?)\s*(?:(?:/|out of)\s*(\d{1,3})\b)?(.*)$")
        .expect("a pattern")
});

static SCALE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?ix)(?: \b[01]\b [^\d]{0,24}? (?:-|–|—|\bto\b) | \bout\ of | \bmax(?:imum)?\b\.? | ^\s*/ )
          [^\d]{0,12}? (\d{1,3})\b",
    )
    .expect("a pattern")
});

/// What may stand right behind a score: the venue's words for it.
const GRADES: &[&str] = &[
    "accept",
    "reject",
    "borderline",
    "strong",
    "strongly",
    "weak",
    "weakly",
    "marginally",
    "clear",
    "clearly",
    "good",
    "fair",
    "poor",
    "excellent",
    "very",
    "high",
    "low",
    "medium",
];

fn number(rest: &str, scale: Option<&str>) -> Option<Number> {
    let found = NUMBER.captures(rest.trim())?;
    let value: f64 = found[1].parse().ok()?;
    let max = found
        .get(2)
        .or_else(|| SCALE.captures(scale?)?.get(1))
        .and_then(|m| m.as_str().parse::<f64>().ok());
    if max.is_some_and(|max| max < value.max(1.0)) {
        return None;
    }
    let after = found[3].trim_start();
    let is_told = match after.chars().next() {
        None | Some(':' | '=' | '(' | '[' | ';' | '|') => true,
        // "7 - accept", but not "7-8"
        Some('-' | '–' | '—') => {
            let next = after.trim_start_matches(['-', '–', '—', ' ']);
            !next.starts_with(|c: char| c.is_ascii_digit())
        }
        Some('.' | ',') => after.len() == 1 || after[1..].starts_with(' '),
        Some(_) => {
            let word: String = after.chars().take_while(|c| c.is_alphabetic()).collect();
            GRADES.contains(&word.to_lowercase().as_str())
        }
    };
    is_told.then_some(Number { value, max })
}

/// What stands under a label: a number, words, or both.
#[derive(Debug, Clone, Default, PartialEq)]
struct Said {
    number: Option<Number>,
    words: String, // "Weak accept"; "" = none, or a sentence
}

const LONGEST: usize = 60; // characters of words that are a grade

/// What a venue calls a grade has one of these in it.
const VERDICTS: &[&str] = &[
    "accept",
    "reject",
    "revis",
    "resubmi",
    "borderline",
    "publish",
    "decline",
];

/// "The paper should be accepted" is no grade.
const SENTENCES: &[&str] = &[
    "the", "this", "i", "we", "it", "my", "our", "if", "as", "in", "to", "please", "although",
];

/// The grade in what stands behind a label or its number: "weak accept" of
/// ": weak accept (the paper is fine)".
fn words(rest: &str, needs_verdict: bool) -> String {
    let rest = rest.trim_start_matches(|c: char| !c.is_alphabetic());
    let end = rest.find([':', ';', '.', '(', ')', '[', ']', '|', '\n']);
    let grade = rest[..end.unwrap_or(rest.len())].trim();
    let small = grade.to_lowercase();
    let begins = small.split_whitespace().next().unwrap_or("");
    let is_grade = grade.chars().count() <= LONGEST
        && grade.split_whitespace().count() <= 8
        && !small.starts_with("out of")
        && !SENTENCES.contains(&begins)
        && (!needs_verdict || VERDICTS.iter().any(|verdict| small.contains(verdict)));
    if is_grade {
        grade.to_string()
    } else {
        String::new()
    }
}

/// What a label and the rest of its line, or the next line, say.
fn said(rest: &str, scale: Option<&str>) -> Said {
    let rest = rest.trim();
    if let Some(number) = number_line(rest, scale) {
        let after = NUMBER.captures(rest).map_or("", |found| {
            let after = found.get(3).map_or("", |m| m.as_str());
            &rest[rest.len() - after.len()..]
        });
        return Said {
            number: Some(number),
            words: words(after, false),
        };
    }
    let begins_with_word = rest.starts_with(|c: char| c.is_alphabetic());
    Said {
        number: None,
        words: if begins_with_word {
            words(rest, true)
        } else {
            String::new()
        },
    }
}

/// The lines of a text without the signs of headings.
fn plain_lines(text: &str) -> Vec<String> {
    text.lines()
        .map(|line| line.replace("**", "").replace("__", ""))
        .map(|line| {
            let line = line.trim().trim_start_matches('#').trim();
            // EasyChair: "----------- Overall evaluation -----------"
            let is_ruled = line.starts_with("--");
            let line = if is_ruled {
                line.trim_matches(['-', ' '])
            } else {
                line
            };
            line.to_string()
        })
        .filter(|line| !line.is_empty())
        .collect()
}

/// "Recommendation: Major revision". Only where the label is a verdict's own:
/// "Overall: the paper is accepted by many" is a sentence.
static WORDED: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?i)^(?:[-*•>]\s+|\(?[A-Za-z]?\d{1,2}[.)]\s+)?((?:final |overall |reviewer |preliminary )?(?:recommendation|rating|evaluation|assessment))\s*(?:\([^)]*\))?\s*(?:[:=–—-]\s*(.*))?$",
    )
    .expect("a pattern")
});

/// What is said under each label, in the order of `labels`.
fn all_said(text: &str, labels: &[&str]) -> Vec<Vec<Said>> {
    let mut found = vec![Vec::new(); labels.len()];
    let lines = plain_lines(text);
    let place = |label: &str| {
        let label = label.trim().to_lowercase().replace('’', "'");
        labels.iter().position(|l| *l == label)
    };
    for (i, line) in lines.iter().enumerate() {
        let next = || {
            lines.get(i + 1).map(|next| {
                // At EasyChair the value follows "SCORE:".
                let named = next
                    .get(..6)
                    .is_some_and(|l| l.eq_ignore_ascii_case("score:"));
                if named { &next[6..] } else { next }.trim()
            })
        };
        if let Some(parts) = LINE.captures(line) {
            if let Some(which) = place(&parts["label"]) {
                let scale = parts.name("scale").map(|m| m.as_str());
                let entry = match (parts.name("rest"), parts.name("sign")) {
                    (Some(rest), sign) => {
                        // "Rating -1" and "Rating - 1" are told apart by the sign.
                        let entry = said(rest.as_str(), scale);
                        let is_alone = rest.as_str().len() <= 5;
                        (sign.is_some() || is_alone).then_some(entry)
                    }
                    (None, _) => next().map(|next| said(next, scale)),
                };
                found[which].extend(entry.filter(|entry| *entry != Said::default()));
                continue;
            }
        }
        if let Some(parts) = WORDED.captures(line) {
            let rest = parts.get(2).map_or("", |m| m.as_str());
            if let (Some(which), false) = (place(&parts[1]), rest.is_empty()) {
                let entry = said(rest, None);
                found[which]
                    .extend(Some(entry).filter(|e| e.number.is_none() && !e.words.is_empty()));
            }
        }
    }
    found
}

/// The number that begins a text; the first point of a list does not.
fn number_line(line: &str, scale: Option<&str>) -> Option<Number> {
    let sign = line.trim_start_matches(|c: char| c.is_ascii_digit());
    let is_list =
        sign.len() < line.len() && sign.starts_with([')', '.']) && sign[1..].starts_with(' ');
    number(line, scale).filter(|_| !is_list)
}

/// The number of the first label that has one, if all under it agree.
/// `once`: it may stand there only one time.
fn first(text: &str, labels: &[&str], once: bool) -> Option<Number> {
    let numbers = all_said(text, labels).into_iter().map(|under| {
        let numbers = under.iter().filter_map(|said| said.number);
        numbers.collect::<Vec<_>>()
    });
    let of_label = numbers.into_iter().find(|numbers| !numbers.is_empty())?;
    let number = of_label[0];
    let agree = of_label.iter().all(|n| n.value == number.value);
    (agree && !(once && of_label.len() > 1)).then_some(number)
}

pub fn score(text: &str, once: bool) -> Option<Number> {
    first(text, VERDICT, once)
}

pub fn confidence(text: &str, once: bool) -> Option<Number> {
    first(text, CONFIDENCE, once)
}

/// The verdict in words, "" when there is none or two that differ.
pub fn recommendation(text: &str, once: bool) -> String {
    let words = all_said(text, VERDICT).into_iter().map(|under| {
        let words = under.into_iter().map(|said| said.words);
        words.filter(|words| !words.is_empty()).collect::<Vec<_>>()
    });
    let Some(of_label) = words.into_iter().find(|words| !words.is_empty()) else {
        return String::new();
    };
    let agree = of_label.iter().all(|words| *words == of_label[0]);
    if !agree || once && of_label.len() > 1 {
        return String::new();
    }
    let mut letters = of_label[0].chars();
    letters.next().map_or(String::new(), |first| {
        first.to_uppercase().chain(letters).collect()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn told(text: &str) -> Option<(f64, Option<f64>)> {
        score(text, false).map(|n| (n.value, n.max))
    }

    #[test]
    fn reads_what_venues_write() {
        let cases = [
            (
                "Rating: 6: marginally above the acceptance threshold",
                6.0,
                None,
            ),
            ("**Rating:** 8: accept, good paper", 8.0, None),
            (
                "### Rating\n5: Borderline accept: Technically solid",
                5.0,
                None,
            ),
            ("Overall Recommendation: 4: Accept", 4.0, None),
            ("Overall Assessment: 3.5 = Borderline Conference", 3.5, None),
            ("Overall evaluation: -1 (weak reject)", -1.0, None),
            ("Overall evaluation: 2: accept", 2.0, None),
            ("Score: 7/10", 7.0, Some(10.0)),
            ("Score: 7 / 10", 7.0, Some(10.0)),
            ("Overall score: 6 out of 10.", 6.0, Some(10.0)),
            ("Rating (1-10): 6", 6.0, Some(10.0)),
            ("Overall rating (1 to 5): 4", 4.0, Some(5.0)),
            ("Score (out of 100): 71", 71.0, Some(100.0)),
            ("6. Overall rating: 4 - weak accept", 4.0, None),
            ("Q9. Overall Rating: 3", 3.0, None),
            ("- Recommendation: 5", 5.0, None),
            ("Rating 6", 6.0, None),
            ("Recommendation: 6 weak accept", 6.0, None),
        ];
        for (text, value, max) in cases {
            assert_eq!(told(text), Some((value, max)), "{text}");
        }
    }

    #[test]
    fn never_guesses() {
        for text in [
            "",
            "Recommendation: Major revision",
            "Rating: 7-8",
            "Rating: 6 or 7",
            "Score: 6,5",
            "Overall: 3 of the figures cannot be read",
            "Overall, 3 experiments are missing",
            "Recommendation: 2 more baselines should be added",
            "Overall 3 experiments are missing",
            "Score: 12/10",
            "Soundness: 3: good\nPresentation: 2 fair\nContribution: 3",
            "Rating: 6\nRating: 4", // two reviews?
            "The rating: 6 was given by mistake in the first table of the paper",
            "Rating\n1. The paper is well written",
            "Rating: 2027",
        ] {
            assert_eq!(told(text), None, "{text}");
        }
    }

    #[test]
    fn the_final_one_counts() {
        let text = "Rating: 4: borderline\nConfidence: 3\nFinal rating: 6";
        assert_eq!(told(text), Some((6.0, None)));
        let text = "Preliminary rating: 3\nOverall assessment: 4";
        assert_eq!(told(text), Some((4.0, None)));
        assert_eq!(told("Rating: 6\ntext\nRating: 6"), Some((6.0, None)));
        assert_eq!(score("Rating: 6\ntext\nRating: 6", true), None);
    }

    #[test]
    fn confidence_is_its_own() {
        let of = |text| confidence(text, false).map(|n| (n.value, n.max));
        assert_eq!(of("Confidence: 4: You are confident"), Some((4.0, None)));
        assert_eq!(of("Confidence: 4 = Quite sure"), Some((4.0, None)));
        assert_eq!(of("Reviewer's confidence: 4: (high)"), Some((4.0, None)));
        assert_eq!(of("Confidence (1-5): 3"), Some((3.0, Some(5.0))));
        assert_eq!(of("Confidence Score: 3/5"), Some((3.0, Some(5.0))));
        assert_eq!(of("Confidence: High"), None);
        assert_eq!(of("Confidence intervals: 3 runs are too few"), None);
    }

    #[test]
    fn reads_the_verdict_in_words() {
        let cases = [
            ("Recommendation: Weak Accept", "Weak Accept"),
            ("Rating: 6: weak accept", "Weak accept"),
            (
                "Rating: 6: marginally above the acceptance threshold",
                "Marginally above the acceptance threshold",
            ),
            ("Rating: 8: accept, good paper", "Accept, good paper"),
            (
                "### Rating\n5: Borderline accept: Technically solid",
                "Borderline accept",
            ),
            ("Overall Recommendation: 4: Accept", "Accept"),
            (
                "Overall Assessment: 3.5 = Borderline Conference",
                "Borderline Conference",
            ),
            ("Overall evaluation: -1 (weak reject)", "Weak reject"),
            ("Recommendation: Major Revision", "Major Revision"),
            ("Recommendation\nMinor revision", "Minor revision"),
            (
                "Recommendation: Author Should Prepare A Major Revision For A Second Review",
                "",
            ),
            (
                "Recommendation: Author Should Prepare A Minor Revision",
                "Author Should Prepare A Minor Revision",
            ),
            ("Recommendation: Revise and resubmit", "Revise and resubmit"),
            (
                "Final recommendation: Accept\nRecommendation: Reject",
                "Accept",
            ),
            ("Score: 7/10", ""),
            ("Rating: 6", ""),
            ("Overall: the paper should be accepted", ""),
            ("Recommendation: add two baselines", ""),
            ("Recommendation: accept\nRecommendation: reject", ""),
            (
                "Evaluation: the authors accept too much without proof and that is a problem",
                "",
            ),
            ("Recommendation\nWe accept this paper.", ""),
            ("Good.", ""),
        ];
        for (text, expected) in cases {
            assert_eq!(recommendation(text, false), expected, "{text}");
        }
        assert_eq!(
            score("Rating: 6: weak accept", false).map(|n| n.value),
            Some(6.0)
        );
        assert_eq!(score("Recommendation: Major Revision", false), None);
    }
}
