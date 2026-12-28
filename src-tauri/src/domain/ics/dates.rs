//! From an event as written to its dates: which version of it counts, its
//! repeats without what was skipped, moved or cancelled, and the key each
//! date is known by.

use std::collections::{HashMap, HashSet};

use super::component::Written;
use super::repeat::{is_endless, repeats, Budget, Refused};
use super::time::Time;
use super::{feed_url, links, Event, Feed, IcsProblem, IcsProblemKind, Occurrence, Todo};

/// A file can hold an event in several versions, or twice. Of one UID (and
/// one changed date) the highest SEQUENCE counts. Timetables made by scripts
/// give one UID to all lessons, so what differs in its start stays.
pub fn latest(list: Vec<Written>) -> Vec<Written> {
    let what = |e: &Written| (e.uid.clone(), e.instead_of.and_then(Time::ms));
    let mut highest = HashMap::new();
    for e in list.iter().filter(|e| !e.uid.is_empty()) {
        let highest = highest.entry(what(e)).or_insert(e.sequence);
        *highest = e.sequence.max(*highest);
    }
    let mut seen = HashSet::new();
    let mut list: Vec<Written> = list
        .into_iter()
        .rev() // the later one of two equal ones
        .filter(|e| {
            e.uid.is_empty()
                || (highest.get(&what(e)) == Some(&e.sequence)
                    && seen.insert((what(e), e.start.and_then(Time::ms))))
        })
        .collect();
    list.reverse();
    list
}

fn title(written: &Written) -> String {
    match written.title.as_str() {
        "" => "(no title)".into(),
        title => title.into(),
    }
}

/// `uid`, or without one what else tells an event from the others.
fn key_of(written: &Written) -> String {
    match written.uid.as_str() {
        "" => format!(
            "{}@{}",
            written.title,
            written.start.and_then(Time::ms).unwrap_or(0)
        ),
        uid => uid.to_string(),
    }
}

pub fn todo(written: &Written) -> Option<Todo> {
    (!written.is_done && !written.is_cancelled).then(|| Todo {
        key: key_of(written),
        title: title(written),
        description: written.description.clone(),
        start_ms: written.start.and_then(Time::ms),
        due_ms: written.end.and_then(Time::ms),
        has_time: written.start.is_some_and(|t| !t.is_date()),
    })
}

impl Feed {
    fn problem(&mut self, kind: IcsProblemKind, written: &Written, detail: &str) {
        self.problems.push(IcsProblem {
            kind,
            title: title(written),
            detail: detail.to_string(),
        });
    }

    /// Adds an event with its dates between `from` and `to`.
    pub fn add(
        &mut self,
        written: &Written,
        changed: &HashSet<(&str, i64)>,
        (from, to): (i64, i64),
        budget: &mut Budget,
    ) {
        let Some((start, start_ms)) = written.start.and_then(|t| Some((t, t.ms()?))) else {
            return match &written.bad_date {
                Some(text) => self.problem(IcsProblemKind::BadDate, written, text),
                None if written.is_cut_off => self.problem(IcsProblemKind::CutOff, written, ""),
                None => self.problem(IcsProblemKind::NoDate, written, ""),
            };
        };
        if written.is_cut_off {
            self.problem(IcsProblemKind::CutOff, written, "");
        }

        // A changed date stands for itself; its rule, if any, is a copy.
        let rule = written
            .rule
            .as_deref()
            .filter(|_| written.instead_of.is_none());
        let mut starts = vec![start_ms];
        if let Some(rule) = rule {
            match repeats(start, rule, from, to, budget) {
                Ok(dates) => {
                    starts = dates.into_iter().filter_map(Time::ms).collect();
                    self.is_endless |= is_endless(rule);
                }
                Err(why) => {
                    let kind = match why {
                        Refused::NotRead => IcsProblemKind::BadRepeat,
                        Refused::TooOften => IcsProblemKind::TooOften,
                        Refused::OutOfTime => IcsProblemKind::OutOfTime,
                    };
                    self.problem(kind, written, rule);
                }
            }
        }
        starts.extend(written.extra.iter().filter_map(|t| t.ms()));
        starts.sort_unstable();
        starts.dedup();
        let is_repeating = rule.is_some() || !written.extra.is_empty();
        if is_repeating {
            // Some programs skip a day by its date alone.
            let skipped: HashSet<i64> = written.skipped.iter().filter_map(|t| t.ms()).collect();
            let days: HashSet<_> = written
                .skipped
                .iter()
                .filter(|t| t.is_date() && !start.is_date())
                .map(|t| t.naive().date())
                .collect();
            starts.retain(|ms| {
                !skipped.contains(ms)
                    && !changed.contains(&(written.uid.as_str(), *ms))
                    && (days.is_empty() || !days.contains(&local_day(*ms)))
            });
        }

        let length = written.length_ms(start);
        let event = self.events.len();
        let key = key_of(written);
        // One date of several is known by when it was first planned.
        let planned = written.instead_of.and_then(Time::ms);
        for start_ms in starts {
            let end_ms = start_ms + length;
            if end_ms.max(start_ms + 1) > from && start_ms < to {
                self.dates.push(Occurrence {
                    event,
                    key: match planned.or(is_repeating.then_some(start_ms)) {
                        Some(planned) => format!("{key}@{planned}"),
                        None => key.clone(),
                    },
                    start_ms,
                    end_ms,
                });
            }
        }
        self.events.push(Event {
            title: title(written),
            location: written.location.clone(),
            description: written.description.clone(),
            organizer: written.organizer.clone(),
            meeting: links::meeting(&[
                &written.meeting,
                &written.location,
                &written.url,
                &written.description,
            ]),
            page: feed_url(&written.url).filter(|page| !page.contains(char::is_whitespace)),
            zone: start.zone_name(),
            all_day: start.is_date(),
            is_free: written.is_free,
            is_repeating,
        });
    }
}

pub fn local_day(ms: i64) -> chrono::NaiveDate {
    chrono::DateTime::from_timestamp_millis(ms)
        .unwrap_or_default()
        .with_timezone(&chrono::Local)
        .date_naive()
}
