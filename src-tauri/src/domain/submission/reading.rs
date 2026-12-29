//! Reviewers, scores, recommendations and confidence read out of a pasted text: a page of
//! OpenReview, an EasyChair mail, a journal's decision letter.
//!
//! It only cuts where a line is a reviewer's heading, and loses no words the
//! user may need: what follows a review stays with it, and a decision letter
//! before the first one becomes a draft of its own. A text without headings
//! is one draft. The user checks all of it before anything is kept.

use std::sync::LazyLock;

use regex::Regex;

use super::scores;
use crate::entity::submission::ReviewDraft;

const LETTER: &str = "Decision letter";

/// The heading of a part, and what else is on its line.
#[derive(Debug, Clone, PartialEq)]
struct Heading {
    who: String,
    rest: String,
    is_page: bool, // of OpenReview, where the part before is the paper's own
}

fn pattern(text: &str) -> Regex {
    Regex::new(text).expect("a pattern")
}

/// "Official Review of Submission4182 by Reviewer aB3d01 Nov 2026, 12:00".
/// A reviewer's name there has four signs; the date may follow at once.
static OPENREVIEW: LazyLock<Regex> = LazyLock::new(|| {
    pattern(
        r"^(?i:(?:official |ethics )?review\s*(?:of (?:paper|submission)\s*\d+\s*)?by\s*(?:(?:paper|submission)\s*\d+\s*)?(?:official )?reviewer)[ _]([A-Za-z0-9]{4})(.*)$",
    )
});
static AREA_CHAIR: LazyLock<Regex> = LazyLock::new(|| {
    pattern(
        r"(?i)^(?:meta[ -]?review(?:\s*(?:of|by)\s.*)?|(?:senior )?area chairs?(?: [a-z0-9]{4})?|(?:paper )?decision(?:\s*(?:of|for) .*)?\s*by program chairs?.*)\s*:?$",
    )
});
/// What others wrote under a review. Its numbers are not the review's.
static ANSWER: LazyLock<Regex> = LazyLock::new(|| {
    pattern(
        r"(?i)^(?:(?:official |public )?comment|(?:author )?rebuttal|author response)\s*(?:of (?:paper|submission)\s*\d+\s*)?by\s",
    )
});
/// "Reviewer aB3d", "Reviewer aB3d: Rating: 6 / Confidence: 4".
static NAMED: LazyLock<Regex> =
    LazyLock::new(|| pattern(r"^(?i:reviewer)\s+([A-Za-z0-9]{4})\s*(?::\s*(.*))?$"));
/// "Reviewer #1: ...", "Referee: 2", "REVIEW 1", "Comments from Reviewer 3".
static NUMBERED: LazyLock<Regex> = LazyLock::new(|| {
    pattern(
        r"(?x)^(?i:(?:(?:comments|report|review)\s+(?:from|of|by)\s+)?(?:the\s+)?
          (?:reviewer|referee|review))\s*
          (?P<colon>:\s*)?(?i:no\.?\s*|number\s*)?(?:\#\s*)?
          (?P<name>\d{1,2}|[A-H])\b(?P<rest>.*)$",
    )
});
static EDITOR: LazyLock<Regex> = LazyLock::new(|| {
    pattern(
        r"(?ix)^(?:comments\ (?:from|of|by)\ (?:the\ )?)?
          (?P<who>(?:associate|handling|academic|guest|area|action)\ editor|editor)(?:'s|’s)?
          (?P<comments>\s*comments?)?(?:\s+to\ (?:the\ )?authors?)?
          \s*(?P<colon>:)?\s*\d{0,2}\s*(?P<rest>.*)$",
    )
});
/// The end of a letter; what follows is a signature.
static CLOSING: LazyLock<Regex> = LazyLock::new(|| {
    pattern(
        r"(?i)^(?:yours (?:sincerely|faithfully|truly)|sincerely(?: yours)?|(?:with )?(?:best|kind|warm)(?:est)? (?:regards|wishes)|regards|on behalf of the (?:editors?|editorial (?:board|office)|program (?:committee|chairs)).{0,40})\s*[,.]?$",
    )
});
/// What may follow "Reviewer 1" on a heading without a colon.
static AFTER_NUMBER: LazyLock<Regex> = LazyLock::new(|| {
    pattern(
        r"(?i)^[(\[]?(?:comments?|report|evaluation|review|remarks|required|general comments|of [a-z-]{2,20} submission)\b[^.]{0,60}$",
    )
});
/// "Reviewers' comments:" and the like, which say nothing themselves.
static TITLE_ONLY: LazyLock<Regex> = LazyLock::new(|| {
    pattern(
        r"(?i)^(?:editors? and )?(?:reviewers?(?:\(s\))?['’]?s?['’]?|referees?(?:\(s\))?['’]?s?['’]?)?\s*(?:comments?|reports?|reviews?)?(?:\(s\))?\s*(?:to (?:the )?authors?)?\s*:?$",
    )
});

/// A line without the signs around a heading: "** Reviewer 1 **", "--- REVIEW 1 ---".
fn bare(line: &str) -> &str {
    line.trim()
        .trim_matches(|c: char| matches!(c, '*' | '=' | '_' | '-' | '~') || c.is_whitespace())
        .trim_start_matches(|c: char| c == '#' || c.is_whitespace())
}

/// Names of OpenReview are random; a word of a sentence is not.
fn is_random(name: &str) -> bool {
    let later_capital = name.chars().skip(1).any(|c| c.is_ascii_uppercase());
    let has_digit = name.chars().any(|c| c.is_ascii_digit());
    let has_letter = name.chars().any(|c| c.is_ascii_alphabetic());
    has_letter && (has_digit || later_capital) && name != "ONLY"
}

fn heading(line: &str) -> Option<Heading> {
    let line = bare(line);
    if line.len() > 2000 && !line.contains(':') {
        return None;
    }
    if let Some(found) = OPENREVIEW.captures(line) {
        return Some(Heading {
            who: format!("Reviewer {}", &found[1]),
            rest: String::new(), // the date and who may read it
            is_page: true,
        });
    }
    if AREA_CHAIR.is_match(line) {
        return Some(Heading {
            who: "Area chair".into(),
            rest: String::new(),
            is_page: true,
        });
    }
    if let Some(found) = NUMBERED.captures(line) {
        let after = found["rest"].trim();
        let after = after.trim_start_matches(['*', '_']).trim_start();
        let is_heading = after.is_empty()
            || after.starts_with([':', '–', '—'])
            || (after.starts_with(['-', '.', ')']) && !after.starts_with("-)"))
            || AFTER_NUMBER.is_match(after);
        let rest = match AFTER_NUMBER.is_match(after) {
            true => "", // "(Comments to the author):"
            false => after.trim_start_matches([':', '–', '—', '-', '.', ')', '*', ' ']),
        };
        // "Review: 5" may be a mark; "Reviewer: 1" is a heading.
        let is_mark = found.name("colon").is_some() && !starts_with_person(line);
        return (is_heading && !is_mark).then(|| Heading {
            who: format!("Reviewer {}", &found["name"]),
            rest: rest.to_string(),
            is_page: false,
        });
    }
    if let Some(found) = NAMED.captures(line).filter(|f| is_random(&f[1])) {
        return Some(Heading {
            who: format!("Reviewer {}", &found[1]),
            rest: found.get(2).map_or("", |m| m.as_str()).to_string(),
            is_page: true,
        });
    }
    let found = EDITOR.captures(line)?;
    let rest = found["rest"].trim();
    // "Associate Editor" is a signature, "Associate Editor: Jane Doe" a name.
    // Comments follow a colon, on the next line or as a sentence.
    let is_said = found.name("colon").is_some() || found.name("comments").is_some();
    let is_sentence = rest.ends_with(['.', '!', '?', ':']) && rest.contains(' ');
    if !is_said || !(rest.is_empty() || is_sentence) {
        return None;
    }
    let mut who = found["who"].to_lowercase();
    who[..1].make_ascii_uppercase();
    Some(Heading {
        who,
        rest: rest.to_string(),
        is_page: false,
    })
}

fn starts_with_person(line: &str) -> bool {
    let line = line.to_lowercase();
    line.contains("reviewer") || line.contains("referee")
}

// ---------------------------------------------------------------------------
// Parts

struct Part {
    who: String,
    lines: Vec<String>,
}

struct Parts {
    before: Vec<String>, // the first heading
    all: Vec<Part>,
    is_page: bool,
}

fn split(text: &str) -> Parts {
    let mut parts = Parts {
        before: Vec::new(),
        all: Vec::new(),
        is_page: false,
    };
    for line in text.lines() {
        let Some(found) = heading(line) else {
            match parts.all.last_mut() {
                Some(part) => part.lines.push(line.to_string()),
                None => parts.before.push(line.to_string()),
            }
            continue;
        };
        parts.is_page |= found.is_page;
        let rest = found.rest.trim().to_string();
        match parts.all.last_mut() {
            // Its heading in two lines, or repeated over the page.
            Some(part) if part.who == found.who => part.lines.push(rest),
            _ => parts.all.push(Part {
                who: found.who,
                lines: vec![rest],
            }),
        }
    }
    parts
}

/// Takes a letter's end off the last review: "Sincerely, Jane Doe, Associate
/// Editor" and what stands below it.
fn take_signature(lines: &mut Vec<String>) -> Vec<String> {
    match lines.iter().rposition(|line| CLOSING.is_match(bare(line))) {
        Some(from) => lines.split_off(from),
        None => Vec::new(),
    }
}

/// Is there more than headings such as "Reviewer(s)' Comments to Author:"?
fn says_something(lines: &[String]) -> bool {
    lines.iter().any(|line| !TITLE_ONLY.is_match(bare(line)))
}

fn is_reviewer(who: &str) -> bool {
    who.starts_with("Reviewer")
}

fn is_blank(line: &str) -> bool {
    line.trim().is_empty()
}

/// Takes the last paragraph off when it is a question of the journal's form:
/// "2. Is the method sound?"
fn take_question(lines: &mut Vec<String>) -> Option<String> {
    while lines.last().is_some_and(|line| is_blank(line)) {
        lines.pop();
    }
    let start = lines.iter().rposition(|l| is_blank(l)).map_or(0, |i| i + 1);
    let question = lines[start..].join("\n").trim().to_string();
    let is_question = question.ends_with('?')
        || question
            .split_once(['.', ')'])
            .is_some_and(|(n, _)| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()));
    (is_question && question.len() < 600).then(|| {
        lines.truncate(start);
        question
    })
}

/// A form where every question has the answers of all reviewers: puts each
/// reviewer's together, under the questions. None when it is no such form.
fn by_reviewer(parts: Parts) -> Option<Parts> {
    let Parts {
        mut before,
        all,
        is_page,
    } = parts;
    let mut together: Vec<Part> = Vec::new();
    let mut question = take_question(&mut before);
    let mut answered: Vec<String> = Vec::new(); // this question
    for mut part in all {
        if answered.contains(&part.who) {
            question = Some(take_question(&mut together.last_mut()?.lines)?);
            answered.clear();
            // The question stood at the end of the last answer.
        }
        answered.push(part.who.clone());
        let mut lines: Vec<String> = question.iter().cloned().collect();
        lines.append(&mut part.lines);
        lines.push(String::new());
        match together.iter().position(|t| t.who == part.who) {
            // The last one written is the last in the list: see `last_mut`.
            Some(i) => {
                let mut known = together.remove(i);
                known.lines.append(&mut lines);
                together.push(known);
            }
            None => together.push(Part {
                who: part.who,
                lines,
            }),
        }
    }
    together.sort_by(|a, b| a.who.cmp(&b.who));
    Some(Parts {
        before,
        all: together,
        is_page,
    })
}

fn has_repeats(parts: &[Part]) -> bool {
    let names = parts.iter().map(|part| part.who.as_str());
    let mut seen = std::collections::HashSet::new();
    !names.into_iter().all(|name| seen.insert(name))
}

// ---------------------------------------------------------------------------
// Drafts

fn draft(who: &str, lines: &[String], once: bool) -> ReviewDraft {
    let text = lines.join("\n").trim().to_string();
    let end = lines.iter().position(|line| ANSWER.is_match(bare(line)));
    // The overview of OpenReview: "Rating: 6 / Confidence: 4".
    let own = lines[..end.unwrap_or(lines.len())].join("\n");
    let own = match own.contains(" / Confidence") {
        true => own.replace(" / ", "\n"),
        false => own,
    };
    let score = scores::score(&own, once);
    let confidence = scores::confidence(&own, once);
    ReviewDraft {
        reviewer: who.to_string(),
        is_meta: !who.is_empty() && !is_reviewer(who),
        recommendation: scores::recommendation(&own, once),
        score: score.map(|n| n.value),
        score_max: score.and_then(|n| n.max),
        confidence: confidence.map(|n| n.value),
        confidence_max: confidence.and_then(|n| n.max),
        text,
    }
}

/// The reviews in a pasted text, in its order.
pub fn read(pasted: &str) -> Vec<ReviewDraft> {
    let text = pasted
        .replace("\r\n", "\n")
        .replace(['\r', '\u{2028}'], "\n");
    let text = text
        .replace('\u{a0}', " ")
        .replace(['\u{200b}', '\u{feff}'], "");
    if text.trim().is_empty() {
        return Vec::new();
    }
    let whole = || {
        let lines: Vec<String> = text.lines().map(str::to_string).collect();
        vec![draft("", &lines, true)]
    };
    let mut parts = split(&text);
    if has_repeats(&parts.all) {
        match by_reviewer(parts) {
            Some(sorted) => parts = sorted,
            None => return whole(),
        }
    }
    if !parts.is_page && !parts.all.iter().any(|part| is_reviewer(&part.who)) {
        return whole();
    }
    if let Some(last) = parts.all.last_mut().filter(|_| !parts.is_page) {
        let mut signature = take_signature(&mut last.lines);
        parts.before.append(&mut signature); // a part of the letter
    }
    let mut drafts = Vec::new();
    if !parts.is_page && says_something(&parts.before) {
        drafts.push(without_scores(draft(LETTER, &parts.before, true)));
    }
    for part in parts.all.iter().filter(|p| says_something(&p.lines)) {
        let draft = draft(&part.who, &part.lines, false);
        let is_editor = part.who.to_lowercase().ends_with("editor");
        drafts.push(if is_editor {
            without_scores(draft)
        } else {
            draft
        });
    }
    match drafts
        .iter()
        .any(|draft| is_reviewer(&draft.reviewer) || parts.is_page)
    {
        true => drafts,
        false => whole(), // headings alone
    }
}

/// A letter and its editor give no scores: a number there is another's.
fn without_scores(draft: ReviewDraft) -> ReviewDraft {
    ReviewDraft {
        recommendation: String::new(),
        score: None,
        score_max: None,
        confidence: None,
        confidence_max: None,
        ..draft
    }
}

#[cfg(test)]
mod tests;

#[cfg(test)]
mod letters;
