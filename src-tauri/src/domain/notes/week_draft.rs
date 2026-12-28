//! The text of the week's note, from what was collected (`service::week_note`),
//! and what of it a note that is there already does not have.
//!
//! A line is new when it was not written into the note before, which is
//! remembered by its `key`, and does not stand there in the user's own way
//! either. What the user deleted from the note is not offered again.

use std::collections::HashSet;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Line {
    /// What it says, in few words: "run 12 answered".
    pub key: String,
    /// What was said of the same thing before: "run 12 open". When that is in
    /// the note, this is news, though the note has the run already.
    pub before: Option<String>,
    /// The link that shows the note has it, "run:20261227-...". Without one
    /// it is looked for as it is.
    pub reference: Option<String>,
    pub text: String,
}

/// Lines under one bullet, such as an idea's; without a title on their own.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Group {
    pub title: String,
    pub lines: Vec<Line>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Section {
    pub title: &'static str,
    pub most: usize, // lines, the rest is only counted: the note stays short
    pub groups: Vec<Group>,
}

impl Section {
    fn lines(&self) -> impl Iterator<Item = &Line> {
        self.groups.iter().flat_map(|group| &group.lines)
    }
}

/// Puts `line` with the others of `title`.
pub fn add(groups: &mut Vec<Group>, title: &str, line: Line) {
    match groups.iter_mut().find(|group| group.title == title) {
        Some(group) => group.lines.push(line),
        None => groups.push(Group {
            title: title.into(),
            lines: vec![line],
        }),
    }
}

pub fn count(sections: &[Section]) -> usize {
    sections.iter().map(|section| section.lines().count()).sum()
}

pub fn keys(sections: &[Section]) -> impl Iterator<Item = &str> {
    let lines = sections.iter().flat_map(Section::lines);
    lines.map(|line| line.key.as_str())
}

// ---------------------------------------------------------------------------
// Writing

/// A whole note: its days, then every section that has something.
pub fn note(days: &str, sections: &[Section]) -> String {
    format!("{days}\n\n{}", written(sections, "##"))
}

/// What goes below a note that is there: `sections` hold only what is new.
pub fn addition(day: &str, sections: &[Section]) -> String {
    format!("## Added on {day}\n\n{}", written(sections, "###"))
}

fn written(sections: &[Section], mark: &str) -> String {
    let full = sections.iter().filter(|section| count_of(section) > 0);
    let parts = full.map(|section| format!("{mark} {}\n\n{}", section.title, list(section)));
    parts.collect::<Vec<_>>().join("\n")
}

fn count_of(section: &Section) -> usize {
    section.lines().count()
}

fn list(section: &Section) -> String {
    let mut out = String::new();
    let mut left = section.most;
    // Those without a title last: after a nested list they would seem to be
    // part of it otherwise.
    let (titled, plain): (Vec<_>, Vec<_>) = section
        .groups
        .iter()
        .partition(|group| !group.title.is_empty());
    for group in titled.into_iter().chain(plain) {
        let shown = &group.lines[..group.lines.len().min(left)];
        left -= shown.len();
        if shown.is_empty() {
            continue;
        }
        let indent = match group.title.is_empty() {
            true => "",
            false => {
                out += &format!("- {}\n", group.title);
                "  "
            }
        };
        for line in shown {
            out += &format!("{indent}- {}\n", line.text);
        }
    }
    let more = count_of(section).saturating_sub(section.most);
    if more > 0 {
        out += &format!("- and {more} more\n");
    }
    out
}

// ---------------------------------------------------------------------------
// What is new

/// `sections` without what is in a note of `text`, into which the lines of
/// the keys `known` were written before.
pub fn unwritten(sections: &[Section], known: &HashSet<String>, text: &str) -> Vec<Section> {
    let is_new = |line: &Line| {
        if known.contains(&line.key) {
            return false;
        }
        if line.before.as_ref().is_some_and(|key| known.contains(key)) {
            return true;
        }
        let is_there = match &line.reference {
            Some(reference) => text.contains(&format!("[[{reference}")),
            None => text
                .lines()
                .any(|l| l.trim_start_matches([' ', '-']) == line.text),
        };
        !is_there
    };
    let rest = |group: &Group| Group {
        title: group.title.clone(),
        lines: group.lines.iter().filter(|l| is_new(l)).cloned().collect(),
    };
    let sections = sections.iter().map(|section| Section {
        groups: section.groups.iter().map(rest).collect(),
        ..section.clone()
    });
    sections.filter(|section| count_of(section) > 0).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(key: &str, before: Option<&str>, reference: Option<&str>, text: &str) -> Line {
        Line {
            key: key.into(),
            before: before.map(String::from),
            reference: reference.map(String::from),
            text: text.into(),
        }
    }

    fn sections() -> Vec<Section> {
        let mut runs = Vec::new();
        let run = |id: u32, text: &str| {
            let reference = format!("run:a-{id}");
            let open = format!("run {id} open");
            let text = format!("[[{reference}|{text}]]");
            line(&format!("run {id}"), Some(&open), Some(&reference), &text)
        };
        add(&mut runs, "", run(1, "no idea"));
        add(&mut runs, "[[idea:b|Organs]]", run(2, "EMA"));
        add(&mut runs, "[[idea:b|Organs]]", run(3, "No EMA"));
        let mut done = Vec::new();
        for i in 0..4 {
            add(
                &mut done,
                "",
                line(&format!("done {i}"), None, None, &format!("Task {i}")),
            );
        }
        vec![
            Section {
                title: "Runs",
                most: 100,
                groups: runs,
            },
            Section {
                title: "Papers",
                most: 9,
                groups: Vec::new(),
            },
            Section {
                title: "Done",
                most: 3,
                groups: done,
            },
        ]
    }

    #[test]
    fn a_note_is_short_and_has_no_empty_parts() {
        let text = "Days\n\n## Runs\n\n- [[idea:b|Organs]]\n  - [[run:a-2|EMA]]\n  \
                    - [[run:a-3|No EMA]]\n- [[run:a-1|no idea]]\n\n## Done\n\n- Task 0\n- Task 1\n\
                    - Task 2\n- and 1 more\n";
        assert_eq!(note("Days", &sections()), text);
    }

    #[test]
    fn a_group_past_the_most_leaves_no_title_behind() {
        let mut section = sections().remove(0);
        section.most = 0;
        assert_eq!(list(&section), "- and 3 more\n");
    }

    #[test]
    fn only_what_the_note_never_had_is_new() {
        let all = sections();
        let known = |keys: &[&str]| keys.iter().map(|k| String::from(*k)).collect();
        let new = |keys: &[&str], text: &str| -> Vec<String> {
            let found = unwritten(&all, &known(keys), text);
            super::keys(&found).map(String::from).collect()
        };
        let every: Vec<&str> = super::keys(&all).collect();
        // The user deleted all of it: still nothing new.
        assert!(new(&every, "").is_empty());
        // Answered since, in the user's own words, and written there before.
        let text = "As [[run:a-1|72.9]] shows\n- [[run:a-2|EMA]]\n  - Task 0\n- Task 11\nTask 2";
        assert_eq!(
            new(&["run 2 open", "done 3"], text),
            ["run 2", "run 3", "done 1"]
        );
        let found = unwritten(&all, &known(&every[1..]), "");
        assert_eq!(
            addition("December 30", &found),
            "## Added on December 30\n\n### Runs\n\n- [[run:a-1|no idea]]\n"
        );
    }
}
