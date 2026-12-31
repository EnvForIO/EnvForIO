//! A program that looked at a note before our last saves and writes it after
//! them. Whatever the person typed is in the note afterwards, or in a copy
//! that they are told of.

use super::random::Dice;
use super::*;
use crate::domain::notes::merge::merge;
use crate::domain::notes::todos::Said;

/// Every note, after all that is to be noticed was noticed.
fn settled(bench: &Bench) -> Vec<(String, String)> {
    bench.notes.save_now(); // looks at the last saves, as after a while
    bench.notes.look_at_lines();
    let files = bench.files().into_iter();
    let texts = files.map(|(path, bytes)| (path, String::from_utf8(bytes).unwrap()));
    texts.collect()
}

fn count(text: &str, line: &str) -> usize {
    text.split('\n').filter(|l| *l == line).count()
}

fn is_told(bench: &Bench, copy: &str) -> bool {
    bench
        .notes
        .overview()
        .notices
        .iter()
        .any(|notice| matches!(notice, NotesNotice::YourVersion { copy: path, .. } if path == copy))
}

/// The texts of all notes after somebody typed `typed` and a program that
/// did not know of it wrote `theirs`.
fn after(before: &str, typed: &str, theirs: &str) -> Vec<String> {
    let bench = Bench::new(&[("a.md", before)]);
    bench.type_in("a.md", typed);
    bench.put("a.md", theirs.as_bytes());
    let all = settled(&bench);
    for (path, _) in all.iter().filter(|(path, _)| path != "a.md") {
        assert!(is_told(&bench, path));
    }
    all.into_iter().map(|(_, text)| text).collect()
}

#[test]
fn a_line_like_another_one_is_not_lost() {
    for (before, typed, theirs, line, times) in [
        (
            "- [ ] run again\n\nplan B\n",
            "- [ ] run again\n\nplan B\n- [ ] run again\n",
            "- [ ] run again\n\nplan B changed\n",
            "- [ ] run again",
            2,
        ),
        (
            "| a | 1 |\n| b | 2 |\n\nx\n",
            "| a | 1 |\n| b | 2 |\n| a | 1 |\n\nx\n",
            "| a | 1 |\n| b | 22 |\n\nx\n",
            "| a | 1 |",
            2,
        ),
        (
            "yes\nno\nend\n",
            "yes\nyes\nend\n",
            "yes\nnope\nend\n",
            "yes",
            2,
        ),
        // As often as it should be, but the second one is theirs, elsewhere.
        (
            "run\n\nplan B\nend\n",
            "run\n\nplan B\nrun\nend\n",
            "run\nrun\n\nplan B changed\nend\n",
            "run",
            3,
        ),
        // Only blank lines.
        ("a\nb\nc\n", "a\n\n\nb\nc\n", "a\nb changed\nc\n", "", 3),
    ] {
        let all = after(before, typed, theirs);
        let is_whole = |text: &String| count(text, line) >= times || text == typed;
        assert!(all.iter().any(is_whole), "{line:?}: {all:?}");
    }
}

#[test]
fn what_was_only_moved_or_taken_out_is_told() {
    for (typed, theirs) in [
        ("two\none\nthree\nfour\n", "one\ntwo changed\nthree\nfour\n"),
        ("one\nthree\nfour\n", "one\ntwo\nthree changed\nfour\n"),
    ] {
        let all = after("one\ntwo\nthree\nfour\n", typed, theirs);
        assert!(all.iter().any(|text| text == typed), "{all:?}");
    }
}

#[test]
fn a_program_that_knew_makes_no_copy() {
    let typed = "run\n\nplan B\nrun\n";
    let theirs = "run\n\nplan B changed\nrun\n";
    assert_eq!(after("run\n\nplan B\n", typed, theirs), [theirs]);
    let theirs = "one\nthree changed\n";
    assert_eq!(after("one\ntwo\nthree\n", "one\nthree\n", theirs), [theirs]);
}

// ---------------------------------------------------------------------------
// We wrote the file once more, for something else

const NOTE: &str = "The Teacher here, see [[Old]].\n\n- [ ] do it 2026-12-30\n\nmiddle\n\ntail\n";

pub fn tick(bench: &Bench) -> bool {
    let day = "2026-12-30".parse().unwrap();
    let listed = bench.notes.planned(|_| true);
    let shown = listed.iter().map(|l| (l.path.as_str(), &l.body));
    bench.notes.show_lines(shown);
    let Some(listed) = listed.first() else {
        return false;
    };
    let todo = listed.todos.last().unwrap();
    let at = At {
        path: listed.path.clone(),
        version: listed.body.version,
        line: todo.line,
        said: todo.said(&listed.body.text),
    };
    let done = |said: &Said| Said {
        is_done: true,
        ..said.clone()
    };
    let changed = bench.notes.change_todo(&at, day, done).unwrap();
    matches!(changed, LineChange::Done(_))
}

pub fn link(bench: &Bench) -> bool {
    let found = bench.notes.unlinked("Teacher.md", 9);
    let of_a = found.notes.iter().find(|note| note.path == "a.md");
    let Some(mention) = of_a.and_then(|note| note.mentions.first()) else {
        return false;
    };
    let linked = bench
        .notes
        .link_mention("a.md", &mention.place, "Teacher.md");
    linked.is_ok()
}

pub fn rename(bench: &Bench) {
    let is_old = bench.root().join("Old.md").exists();
    let (from, to) = if is_old {
        ("Old.md", "New")
    } else {
        ("New.md", "Old")
    };
    bench.notes.rename(from, to).unwrap();
}

#[test]
fn text_typed_before_a_tick_a_link_or_a_rename_stays() {
    let steps: [(&str, fn(&Bench)); 6] = [
        ("tick", |b| assert!(tick(b))),
        ("link", |b| assert!(link(b))),
        ("rename", rename),
        ("tick, link", |b| assert!(tick(b) && link(b))),
        ("link, rename, tick", |b| {
            assert!(link(b));
            rename(b);
            assert!(tick(b));
        }),
        ("append", |b| {
            b.notes.append("a.md", "added\n").unwrap();
        }),
    ];
    for (name, step) in steps {
        let bench = Bench::new(&[("Teacher.md", "x"), ("Old.md", ""), ("a.md", NOTE)]);
        bench.type_in("a.md", &NOTE.replace("tail", "tail typed"));
        step(&bench);
        let ours = bench.read("a.md");
        assert!(ours.contains("typed"), "{name}");
        // In a place of its own.
        let changed = |text: &str| text.replace("middle", "middle changed");
        bench.put("a.md", changed(NOTE).as_bytes());
        let all = settled(&bench);
        assert_eq!(all.len(), 3, "{name}: {all:?}");
        assert_eq!(bench.read("a.md"), changed(&ours), "{name}");
    }
}

#[test]
fn two_saves_in_a_row_are_both_kept() {
    let bench = Bench::new(&[("a.md", "one\n\ntwo\n\nthree\n")]);
    bench.type_in("a.md", "one typed\n\ntwo\n\nthree\n");
    bench.type_in("a.md", "one typed\n\ntwo typed\n\nthree\n");
    bench.put("a.md", b"one\n\ntwo\n\nthree changed\n");
    settled(&bench);
    assert_eq!(
        bench.read("a.md"),
        "one typed\n\ntwo typed\n\nthree changed\n"
    );
}

#[test]
fn a_program_that_writes_between_the_typing_and_the_tick() {
    let bench = Bench::new(&[("Teacher.md", "x"), ("a.md", NOTE)]);
    bench.type_in("a.md", &NOTE.replace("tail", "tail typed"));
    // Not known to it, and there already when the line is changed.
    let theirs = format!("top\n\n{NOTE}");
    let mut left = 1;
    super::swap::BEFORE_SWAP.set(Some(Box::new(move |path| {
        if std::mem::take(&mut left) == 1 {
            fs::write(path, &theirs).unwrap();
        }
    })));
    let is_ticked = tick(&bench);
    super::swap::BEFORE_SWAP.set(None);
    assert!(is_ticked);
    let all = settled(&bench);
    let now = bench.read("a.md");
    assert!(now.starts_with("top\n") && now.contains("[x]"), "{all:?}");
    assert!(
        all.iter().any(|(_, text)| text.contains("tail typed")),
        "{all:?}"
    );
}

#[test]
fn what_was_taken_out_again_does_not_come_back() {
    let base = "one\n\ntwo\n\nthree\n\nfour\n";
    let two = |to: &str| base.replace("two", to);
    for (first, second) in [
        (two("two\nsecret line"), base.to_string()),
        (two("two secret"), base.to_string()),
        (two("two foo"), two("two bar")),
        (two("two foo"), two("two foo bar")),
        (
            base.replace("two\n\n", ""),
            base.replace("two\n\n", "").replace("one", "one more"),
        ),
    ] {
        let bench = Bench::new(&[("a.md", base)]);
        let session = bench.type_in("a.md", &first);
        bench.notes.edit(session, second.clone()).unwrap();
        bench.rest();
        // It had read the file between the two.
        bench.put("a.md", first.replace("four", "four theirs").as_bytes());
        let all = settled(&bench);
        assert_eq!(all.len(), 1, "{all:?}");
        assert_eq!(all[0].1, second.replace("four", "four theirs"));
    }
}

/// Made-up notes full of repeated lines; somebody types, takes out, ticks,
/// links and renames, and then a program writes that had read the file at any
/// moment of that. What must come out is known: as if it had known all.
#[test]
fn a_program_may_have_read_any_of_our_texts() {
    const SAME: [&str; 5] = ["- [ ] run again", "yes", "| a | 1 |", "text", ""];
    let play = |seed: u64| -> Option<(usize, usize)> {
        let mut dice = Dice(20_261_230 + seed * 7919);
        let mut lines: Vec<String> = Vec::new();
        for i in 0..3 + dice.roll(8) {
            lines.push(match dice.roll(8) {
                0..=3 => SAME[dice.roll(SAME.len())].to_string(),
                4 => format!("- [ ] do {i} 2026-12-30"),
                5 => format!("A Teacher {i} and [[Old]]"),
                _ => format!("plan {i}"),
            });
        }
        let start = lines.join("\n");
        let files = [
            ("Teacher.md", "x"),
            ("Old.md", ""),
            ("a.md", start.as_str()),
        ];
        let bench = Bench::new(&files);
        // What the file held, and when that was written over.
        let mut seen: Vec<(String, Instant)> = Vec::new();
        let mut typed: Vec<String> = Vec::new();
        let mut log = Vec::new();
        for step in 0..1 + dice.roll(6) {
            let (now, began) = (bench.read("a.md"), Instant::now());
            let mut lines: Vec<&str> = now.split('\n').collect();
            let at = dice.roll(lines.len());
            let own = lines.iter().position(|l| typed.iter().any(|t| t == l));
            let changed;
            match dice.roll(9) {
                0..=2 => {
                    let line = match dice.roll(3) {
                        0 => format!("typed {step}"),
                        _ => SAME[dice.roll(4)].to_string(),
                    };
                    typed.push(line);
                    lines.insert(dice.roll(lines.len() + 1), typed.last().unwrap());
                    bench.type_in("a.md", &lines.join("\n"));
                }
                3 if own.is_some() => {
                    lines.remove(own.unwrap());
                    bench.type_in("a.md", &lines.join("\n"));
                }
                4 => {
                    lines.remove(at);
                    bench.type_in("a.md", &lines.join("\n"));
                }
                5 => {
                    let line = lines[at];
                    changed = format!("{line} word{step}");
                    lines[at] = match line.rsplit_once(" word") {
                        Some((less, _)) => less, // taken out again
                        None => &changed,
                    };
                    bench.type_in("a.md", &lines.join("\n"));
                }
                6 => drop(tick(&bench)),
                7 => drop(link(&bench)),
                _ => rename(&bench),
            }
            let after = bench.read("a.md");
            if after != now {
                log.push(after);
                seen.push((now, began)); // written over after that
            }
        }
        let mine = bench.read("a.md");
        let k = dice.roll(seen.len() + 1);
        let read = seen.get(k).map_or(&mine, |(text, _)| text);
        let mut theirs: Vec<String> = read.split('\n').map(str::to_string).collect();
        let at = dice.roll(theirs.len() + 1);
        let plan = theirs.iter().position(|line| line.starts_with("plan"));
        let kind = dice.roll(4);
        match (kind, plan) {
            // As one of ours: nobody can tell whose it is.
            (0, _) => theirs.insert(at, SAME[dice.roll(4)].into()),
            (1, _) | (_, None) => theirs.insert(at, "theirs".into()),
            (_, Some(at)) => theirs[at].push_str(" changed"),
        }
        let theirs = theirs.join("\n");
        // Too late for a program that did not know? Or just as one of ours?
        let is_late = |(_, until): &(String, Instant)| until.elapsed().as_millis() > 900;
        bench.put("a.md", theirs.as_bytes());
        if seen.get(k).is_some_and(is_late) || seen.iter().any(|(t, _)| *t == theirs) {
            return None;
        }
        let all = settled(&bench);
        let now = bench.read("a.md");
        let notes: Vec<_> = all.iter().filter(|(p, _)| p.starts_with("a")).collect();
        let context =
            format!("{seed}\nstart {start:?}\n{log:#?}\nread {k}\ntheirs {theirs:?}\n{notes:#?}");
        for (path, _) in notes.iter().filter(|(path, _)| path != "a.md") {
            assert!(is_told(&bench, path), "nobody was told\n{context}");
        }
        // Elsewhere than all we changed: nothing is lost, nothing comes back,
        // and there is no copy.
        let copies = notes.len() - 1;
        let is_elsewhere = |text: &str| merge(read, text, &theirs).is_some();
        let is_elsewhere = seen.iter().all(|(text, _)| is_elsewhere(text));
        if let (true, Some(both)) = (is_elsewhere, merge(read, &mine, &theirs)) {
            if kind != 0 {
                assert_eq!((copies, &now), (0, &both), "{context}");
                return Some((1, 0));
            }
            // They added the very line we did: one of the two can be enough,
            // but none of ours is missing (below).
        }
        // At the same place: ours is whole, here or in the copy.
        let typed = typed.iter().filter(|line| *line != "- [ ] run again");
        let mut typed = typed.filter(|line| count(&mine, line) > 0);
        let is_whole = typed.all(|line| {
            let is_in = |(_, text): &&&(String, String)| count(text, line) >= count(&mine, line);
            notes.iter().find(is_in).is_some()
        });
        assert!(is_whole, "lost\n{context}");
        Some((0, copies))
    };
    let (mut played, mut clean, mut copies) = (0, 0, 0);
    let mut wrong = Vec::new();
    std::thread::scope(|scope| {
        let parts = (0..16).map(|part| {
            let seeds = (0..GAMES).filter(move |seed| seed % 16 == part);
            scope.spawn(move || {
                let play = |seed| std::panic::catch_unwind(|| play(seed));
                seeds.map(play).collect::<Vec<_>>()
            })
        });
        for part in parts.collect::<Vec<_>>() {
            for one in part.join().unwrap() {
                match one {
                    Ok(Some((is_clean, copy))) => {
                        played += 1;
                        clean += is_clean;
                        copies += copy;
                    }
                    Ok(None) => {}
                    Err(_) => wrong.push(1),
                }
            }
        }
    });
    println!(
        "{played} played, {clean} elsewhere, {copies} copies, {} wrong",
        wrong.len()
    );
    assert!(wrong.is_empty() && played > GAMES as usize / 2);
}

const GAMES: u64 = 400;
