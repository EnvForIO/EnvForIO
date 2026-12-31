use serde::Deserialize;

use super::*;

/// Read by the editor too: `src/components/note-editor/todos/read.test.ts`.
const CASES: &str = include_str!("../todo_cases.json");

#[derive(Deserialize)]
struct Case {
    words: String,
    title: Option<String>, // None: it has no day
    day: Option<String>,
    due: Option<bool>,
}

fn days(text: &str) -> Vec<(usize, String)> {
    let todos = planned(text);
    let day = |todo: &Todo| todo.day.unwrap().date.to_string();
    todos.iter().map(|todo| (todo.line, day(todo))).collect()
}

fn open(words: &str) -> Said {
    Said {
        is_done: false,
        words: words.into(),
    }
}

/// What `new` says where the to-do in `line` of `old` is by now.
fn located(old: &str, line: usize, new: &str) -> (&'static str, String) {
    let todos = find(old);
    let todo = todos.iter().find(|todo| todo.line == line).unwrap();
    let (what, todo) = match locate(old, line, &todo.said(old), new) {
        Found::Same(todo) => ("same", todo),
        Found::Turned(todo) => ("turned", todo),
        Found::Reworded(todo) => ("reworded", todo),
        Found::Gone => return ("gone", String::new()),
    };
    let line = new.split('\n').nth(todo.line).unwrap();
    (what, format!("{} {line}", todo.line))
}

#[test]
fn a_day_stands_at_the_end() {
    for case in serde_json::from_str::<Vec<Case>>(CASES).unwrap() {
        let text = format!("- [ ] {}\n", case.words);
        let day = find(&text)[0].day;
        assert_eq!(
            day.map(|day| (day.date.to_string(), day.is_due)),
            case.day.map(|day| (day, case.due.unwrap_or(false))),
            "{}",
            case.words
        );
        if let Some(title) = case.title {
            assert_eq!(with_day(&case.words, None), title);
        }
    }
}

#[test]
fn every_kind_of_list_has_them() {
    let text = "\
- [ ] a 2027-01-02
  * [ ] b due 2027-01-03
+ [x] done 2027-01-04
1. [ ] c 2027-01-05
> - [ ] d 2027-01-06
";
    let found: Vec<_> = days(text).into_iter().map(|(line, _)| line).collect();
    assert_eq!(found, [0, 1, 3, 4]);
}

#[test]
fn none_in_code_or_comments() {
    let text = "\
---
todo: - [ ] top 2027-01-02
---
```
- [ ] code 2027-01-02
```

    - [ ] code too 2027-01-02

<!--
- [ ] comment 2027-01-02
-->

%%
- [ ] comment too 2027-01-02
%%

`- [ ] no 2027-01-02`

- [ ] yes 2027-01-02
";
    assert_eq!(days(text), [(19, "2027-01-02".to_string())]);
}

#[test]
fn a_heading_names_the_section_but_not_the_title() {
    let text = "---\na: b\n---\n\n# Run 14\n- [ ] a 2027-01-02\n\n## The *next* [[run:3|run]] ##\n- [ ] b 2027-01-02\n";
    let sections: Vec<_> = planned(text).into_iter().map(|t| t.section).collect();
    assert_eq!(sections, ["", "The next run"]);
}

#[test]
fn a_title_is_what_a_reader_sees() {
    for (words, title) in [
        (
            "**rerun** seed `3`, see [[Lab/Run 14|the run]] due 2027-01-02",
            "rerun seed 3, see the run",
        ),
        ("ask [Ann](a.md) about $x^2$[^1]", "ask Ann about x^2"),
        ("1. is no list 2027-01-02", "1. is no list"),
        ("==写== 引言 2027-01-02", "写 引言"),
        ("a_b_c # 2 * 3", "a_b_c # 2 * 3"),
    ] {
        assert_eq!(title_of(words), title);
    }
}

#[test]
fn only_the_day_changes() {
    let date = |text: &str| Some(text.parse().unwrap());
    let moved = |words: &str| with_day(words, date("2027-01-03"));
    assert_eq!(moved("a  due 2027-01-02"), "a  due 2027-01-03");
    assert_eq!(moved("a"), "a 2027-01-03");
    assert_eq!(with_day("a  due 2027-01-02", None), "a");
    // Obsidian's sign stays before the day, and goes with it.
    assert_eq!(moved("a 📅  2027-01-02"), "a 📅  2027-01-03");
    assert_eq!(with_day("a 📅  2027-01-02", None), "a");
    let text = "x\n  *  [ ]  a **b** 2027-01-02  \ny";
    let todo = &find(text)[0];
    let done = Said {
        is_done: true,
        ..todo.said(text)
    };
    assert_eq!(
        todo.saying(text, &done),
        "x\n  *  [x]  a **b** 2027-01-02  \ny"
    );
}

const OLD: &str = "\
# List
- [ ] order the pump 2027-01-02

- [ ] rerun seed 3 2027-01-02
- [ ] rerun seed 4 2027-01-02
text
";

#[test]
fn a_line_is_found_where_it_was_moved_to() {
    let same = |new: &str| located(OLD, 3, new);
    let at = |line: usize| ("same", format!("{line} - [ ] rerun seed 3 2027-01-02"));
    assert_eq!(same(OLD), at(3));
    assert_eq!(same(&format!("new\n\nlines\n{OLD}")), at(6));
    assert_eq!(
        same("- [ ] rerun seed 4 2027-01-02\ntext\n\n# Later\n- [ ] rerun seed 3 2027-01-02\n"),
        at(4)
    );
    // Under another sign it is the same to-do.
    let (what, line) = same(&OLD.replace("- [ ] rerun seed 3", "  * [ ] rerun seed 3"));
    assert_eq!(
        (what, line.as_str()),
        ("same", "3   * [ ] rerun seed 3 2027-01-02")
    );
}

#[test]
fn another_one_is_never_taken_for_it() {
    let line = "- [ ] rerun seed 3 2027-01-02\n";
    // Its neighbour says nearly the same.
    assert_eq!(located(OLD, 3, &OLD.replace(line, "")).0, "gone");
    assert_eq!(located(OLD, 3, "").0, "gone");
    assert_eq!(located(OLD, 3, "- [ ] water the plants\n").0, "gone");
    // In a comment it is no to-do.
    let commented = OLD.replace("# List\n", "<!--\n") + "-->\n";
    assert_eq!(located(OLD, 3, &commented).0, "gone");
}

#[test]
fn a_reworded_line_is_told_from_one_that_is_gone() {
    let new = |to: &str| OLD.replace("rerun seed 3 2027-01-02", to);
    for to in [
        "rerun seed 3 with the new split 2027-01-02",
        "rerun seed 3 2027-01-05",
        "rerun seed 3",
        "ask Ann", // in its place, between the same lines
    ] {
        let (what, line) = located(OLD, 3, &new(to));
        assert_eq!((what, line), ("reworded", format!("3 - [ ] {to}")));
    }
    let above = format!("one\n\n{}", new("rerun seed 3 twice 2027-01-02"));
    assert_eq!(located(OLD, 3, &above).0, "reworded");
}

#[test]
fn one_that_was_ticked_is_known() {
    let ticked = OLD.replace("[ ] rerun seed 3", "[x] rerun seed 3");
    assert_eq!(located(OLD, 3, &ticked).0, "turned");
    // Moved to a list of what is done.
    let moved = OLD.replace("- [ ] rerun seed 3 2027-01-02\n", "")
        + "\n## Done\n- [X] rerun seed 3 2027-01-02\n";
    assert_eq!(located(OLD, 3, &moved).0, "turned");
}

#[test]
fn of_two_that_say_the_same_it_is_the_nearest() {
    let old = "- [ ] a 2027-01-02\nb\nc\nd\n- [ ] a 2027-01-02\ne\nf\n- [ ] a 2027-01-02\n";
    // Unchanged, each is itself.
    for line in [0, 4, 7] {
        assert!(located(old, line, old).1.starts_with(&line.to_string()));
        let below = located(old, line, &format!("new\n{old}")).1;
        assert!(below.starts_with(&(line + 1).to_string()));
    }
    // The one in the middle is gone: the last one is nearer than the first.
    let without = "- [ ] a 2027-01-02\nb\nc\nd\ne\nf\n- [ ] a 2027-01-02\n";
    assert!(located(old, 4, without).1.starts_with('6'));
    assert_eq!(
        locate_words(&open("a 2027-01-02"), 5, old),
        Found::Same(find(old)[1].clone())
    );
}

#[test]
fn a_to_do_between_two_rules_counts() {
    let text =
        "---\na: b\n---\n# T\n\n---\n## Next\n- [ ] do 2027-01-02\n---\n\n- [ ] later 2027-01-03\n";
    let todos = planned(text);
    let said: Vec<_> = todos
        .iter()
        .map(|todo| (todo.line, &text[todo.words.clone()], todo.section.as_str()))
        .collect();
    assert_eq!(
        said,
        [
            (7, "do 2027-01-02", "Next"),
            (10, "later 2027-01-03", "Next")
        ]
    );
}
