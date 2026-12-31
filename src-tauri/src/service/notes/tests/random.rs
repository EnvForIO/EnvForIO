//! Thousands of random operations on a folder of odd files, comparing every
//! byte of every file after each one with what it should be:
//! - what an operation is not about keeps all its bytes
//! - a rename changes nothing in a note but the targets of links, and every
//!   link that led somewhere leads to the same file as before

use std::collections::BTreeSet;

use super::*;
use crate::domain::notes::links::{find, parse};
use crate::domain::notes::moves::{relink, Move};
use crate::domain::notes::places::Places;
use crate::domain::notes::text::decode;
use crate::domain::notes::{join, note_name, without_md};

type Files = BTreeMap<String, Vec<u8>>;

/// xorshift64: the same run for the same seed.
pub struct Dice(pub u64);

impl Dice {
    pub fn roll(&mut self, sides: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % sides as u64) as usize
    }

    fn pick<T: Clone>(&mut self, from: &[T]) -> Option<T> {
        (!from.is_empty()).then(|| from[self.roll(from.len())].clone())
    }
}

const NAMES: &[&str] = &[
    "Plan",
    "plan b",
    "注意力",
    "Loss (v1.2)",
    "x",
    "50% done",
    "é",
];
const FOLDERS: &[&str] = &["a", "b c", "论文", "Plan"];

fn is_note(path: &str) -> bool {
    without_md(path).is_some() && !path.starts_with('.') && !path.starts_with("assets/")
}

fn places(files: &Files) -> Places {
    let shown = files.keys().filter(|p| !p.starts_with('.'));
    let (notes, others): (Vec<_>, Vec<_>) = shown.cloned().partition(|p| is_note(p));
    Places::new(notes.iter(), others.iter())
}

/// Where each link in a note leads.
fn led_to(files: &Files, places: &Places, path: &str) -> Vec<Option<String>> {
    let text = decode(&files[path]).unwrap_or_default();
    let links = parse(&text);
    let to = |link| places.resolve(path, link).map(str::to_string);
    links.iter().map(to).collect()
}

/// The bytes without the targets of links.
fn without_targets(bytes: &[u8]) -> Vec<u8> {
    let Ok(text) = std::str::from_utf8(bytes) else {
        return bytes.to_vec();
    };
    let bare = text.trim_start_matches('\u{feff}'); // it would hide a ``` after it
    if bare.len() < text.len() {
        return without_targets(bare.as_bytes());
    }
    let mut out = String::new();
    let mut at = 0;
    for link in parse(text) {
        out.push_str(&text[at..link.at.start]);
        out.push('@');
        at = link.at.end;
    }
    (out + &text[at..]).into_bytes()
}

fn some_text(dice: &mut Dice, notes: &[String]) -> String {
    let mut lines = Vec::new();
    for _ in 0..dice.roll(6) {
        let other = dice.pick(notes).unwrap_or_else(|| "none.md".into());
        let name = note_name(&other);
        let path = other
            .replace(' ', "%20")
            .replace('(', "%28")
            .replace(')', "%29");
        lines.push(match dice.roll(9) {
            0 => format!("see [[{name}]] and [[{name}#part|标签]]"),
            1 => format!("- [[{}]]", without_md(&other).unwrap()),
            2 => format!("[text]({path}#x) ![](assets/p%20q.png)"),
            3 => format!("`[[{name}]]` ![[p q.png]] ![]({path})"),
            4 => "```\n[[x]]\n```".into(),
            5 => format!("| [[{name}\\|cell]] | $a_1$ |"),
            6 => "[[Not there]] [web](https://example.org/a.md)".into(),
            7 => "\u{1f600} 中文 text \t ".into(),
            _ => String::new(),
        });
    }
    lines.join("\n")
}

fn run(seed: u64, rounds: usize) {
    let mut dice = Dice(seed);
    let bench = Bench::closed(&[
        ("assets/p q.png", "image"),
        (".git/config", "[core]"),
        (".obsidian/app.json", "{}"),
        ("data.csv", "1,2\r\n"),
    ]);
    bench.put("legacy.md", b"\xb9\xab [[x]]");
    bench.put("utf16.md", b"\xff\xfe[\0[\0x\0]\0]\0");
    bench
        .notes
        .use_folder(&bench.root().to_string_lossy())
        .unwrap();
    bench.notes.look();
    let mut files = bench.files();
    let mut folders: BTreeSet<String> = BTreeSet::new();

    for round in 0..rounds {
        let all: Vec<String> = files.keys().filter(|p| is_note(p)).cloned().collect();
        let texts: Vec<String> = all
            .iter()
            .filter(|p| decode(&files[*p]).is_some())
            .cloned()
            .collect();
        let mut places_to_be: Vec<String> = folders.iter().cloned().collect();
        places_to_be.push(String::new());
        let folder = dice.pick(&places_to_be).unwrap();
        let name = dice.pick(NAMES).unwrap();
        let context = format!("seed {seed}, round {round}");

        match dice.roll(12) {
            // Another program writes a note, with whatever line ends.
            0..=2 => {
                let path = match dice.roll(2) {
                    0 => join(&folder, &format!("{name}.md")),
                    _ => dice.pick(&texts).unwrap_or_else(|| "x.md".into()),
                };
                let mut text = some_text(&mut dice, &texts);
                match dice.roll(4) {
                    0 => text = text.replace('\n', "\r\n"),
                    1 => text = format!("\u{feff}{text}").replacen('\n', "\r\n", 2),
                    _ => {}
                }
                bench.put(&path, text.as_bytes());
                files.insert(path, text.into_bytes());
                if dice.roll(2) == 0 {
                    bench.notes.look();
                }
            }
            // Typing in one, now and then with a change outside meanwhile.
            3..=5 => {
                let Some(path) = dice.pick(&texts) else {
                    continue;
                };
                let open = bench.notes.open(&path).unwrap();
                assert_eq!(
                    open.text,
                    decode(&files[&path]).unwrap(),
                    "{context}: {path}"
                );
                let text = match dice.roll(3) {
                    0 => format!("{}\n{}", open.text, some_text(&mut dice, &texts)),
                    1 => open.text.replacen('e', "E\n", 1),
                    _ => open.text.clone(),
                };
                let outside = dice.roll(5) == 0 && files[&path] != b"outside\r\n";
                if outside {
                    bench.put(&path, b"outside\r\n");
                    files.insert(path.clone(), b"outside\r\n".to_vec());
                }
                bench.notes.edit(open.session, text.clone()).unwrap();
                bench.rest();
                let status = bench.notes.status(open.session).unwrap();
                let now = fs::read(bench.root().join(&status.path)).unwrap();
                if text == open.text {
                    assert_eq!(now, files[&path], "{context}");
                    continue;
                }
                bench.notes.forget_last_saves();
                if outside && status.path == path {
                    // Both in one text.
                    assert!(decode(&now).unwrap().contains("outside"), "{context}");
                    files.insert(path, now);
                    continue;
                }
                assert_eq!(decode(&now).unwrap(), text, "{context}");
                if !outside {
                    assert_eq!(status.path, path, "{context}");
                    let bom = |bytes: &[u8]| bytes.starts_with(b"\xef\xbb\xbf");
                    assert_eq!(bom(&now), bom(&files[&path]), "{context}");
                }
                files.insert(status.path, now);
            }
            6 => {
                if let Ok(path) = bench.notes.create(&folder, Some(name)) {
                    assert!(!files.contains_key(&path), "{context}");
                    files.insert(path, Vec::new());
                }
            }
            7 => {
                let name = dice.pick(FOLDERS).unwrap();
                if let Ok(path) = bench.notes.create_folder(&folder, Some(name)) {
                    folders.insert(path);
                }
            }
            8 => {
                let from: Vec<String> = all.iter().chain(&folders).cloned().collect();
                let Some(path) = dice.pick(&from).filter(|_| dice.roll(3) == 0) else {
                    continue;
                };
                bench.notes.delete(&path).unwrap();
                let gone = |p: &String| *p == path || p.starts_with(&format!("{path}/"));
                files.retain(|p, _| !gone(p));
                folders.retain(|p| !gone(p));
            }
            // A rename or move, of a note or a folder.
            _ => {
                let from: Vec<String> = all.iter().chain(&folders).cloned().collect();
                let Some(path) = dice.pick(&from) else {
                    continue;
                };
                let result = match dice.roll(2) {
                    0 => bench.notes.rename(&path, name),
                    _ => bench.notes.move_to(&path, &folder),
                };
                let Ok(result) = result else {
                    assert!(
                        bench.files() == files,
                        "{context}: a refusal changed a file"
                    );
                    continue;
                };
                let moved = Move {
                    from: path.clone(),
                    to: result.path.clone(),
                };
                let now = bench.files();
                // Left to the user: what is not UTF-8, and links between %% signs
                // ("50%%20done.md" has one). One just emptied counts as half saved.
                for left in &result.not_relinked {
                    let text = decode(&now[left]);
                    let is_unsure = text.is_none_or(|text| text.contains("%%") || text.is_empty());
                    assert!(
                        is_unsure,
                        "{context}: {moved:?} left {left}: {:?}",
                        decode(&now[left])
                    );
                }
                let mut expected = Files::new();
                for (path, bytes) in &files {
                    expected.insert(moved.apply(path), bytes.clone());
                }
                assert_eq!(expected.len(), files.len(), "{context}");
                assert!(now.keys().eq(expected.keys()), "{context}");
                let (old_places, new_places) = (places(&files), places(&now));
                let mut rewritten = 0;
                for path in files.keys() {
                    let here = moved.apply(path);
                    rewritten += u32::from(now[&here] != expected[&here]);
                    let same = without_targets(&now[&here]) == without_targets(&expected[&here]);
                    assert!(
                        same,
                        "{context}: {moved:?} changed more than targets in {path}, from {:?} to {:?}",
                        String::from_utf8_lossy(&expected[&here]),
                        String::from_utf8_lossy(&now[&here]),
                    );
                    if !is_note(path) {
                        assert_eq!(now[&here], files[path], "{context}: {path}");
                        continue;
                    }
                    if result.not_relinked.contains(&here) {
                        continue;
                    }
                    let before = led_to(&files, &old_places, path);
                    let after = led_to(&now, &new_places, &here);
                    assert_eq!(before.len(), after.len(), "{context}: {path}");
                    for (before, after) in before.iter().zip(&after) {
                        if let Some(before) = before {
                            let before = moved.apply(before);
                            assert_eq!(Some(&before), after.as_ref(), "{context}: {path}");
                        }
                    }
                }
                assert_eq!(rewritten, result.relinked, "{context}");
                bench.notes.forget_last_saves();
                files = now;
                folders = folders.iter().map(|p| moved.apply(p)).collect();
            }
        }
        let now = bench.files();
        if now != files {
            let differ = |p: &&String| now.get(*p) != files.get(*p);
            let paths: BTreeSet<_> = now.keys().chain(files.keys()).filter(differ).collect();
            panic!("{context}: {paths:?} are not as they should be");
        }
        if round % 20 == 0 {
            bench.notes.look();
            assert!(bench
                .notes
                .tree()
                .notes
                .iter()
                .eq(files.keys().filter(|p| is_note(p))));
        }
    }
}

#[test]
fn no_operation_touches_what_it_is_not_about() {
    for seed in 1..=12 {
        run(seed * 7919, 250);
    }
}

/// A panic ends the whole app, so nothing in a note may cause one.
#[test]
fn no_text_is_too_odd() {
    use crate::domain::notes::context::sentence;
    use crate::domain::notes::heading_links::{retitle, Retitled};
    use crate::domain::notes::headings::{self, link_to, Heading};
    use crate::domain::notes::moves::swap_targets;
    use crate::domain::notes::search::Query;
    use crate::domain::notes::text::encode;
    use crate::domain::notes::unlinked::{mentions, with_link, MentionPlace, Name};
    let parts = [
        "[[",
        "]]",
        "[",
        "](",
        ")",
        "|",
        "#",
        "^",
        "!",
        "\\",
        "`",
        "```\n",
        "~~~",
        "$",
        "$$",
        "%%",
        "\n",
        "\r\n",
        "\r",
        "> ",
        "- ",
        "1. ",
        "    ",
        "\t",
        "<!--",
        "-->",
        "<pre>",
        "<img src=\"",
        "\"",
        "---\n",
        "[^1]: ",
        "[a]: ",
        "%E4",
        "%",
        "注",
        "é",
        "e\u{301}",
        "\u{1f600}",
        "\u{feff}",
        "İ",
        "ß",
        ".",
        "。",
        " ",
        "al",
        "x",
        "Old",
        "../",
        "/",
        "https://",
        "\u{202e}",
        "\u{0}",
        "# ",
        "\n## ",
        "[[x#",
    ];
    let names = ["Old注", "xxOld", "注é注"].map(|name| Name::of(name).unwrap());
    let moved = Move {
        from: "Old.md".into(),
        to: "a/Neu İ.md".into(),
    };
    let notes = ["Old.md", "x.md", "注.md"].map(String::from);
    let old = Places::new(notes.iter(), [].iter());
    let new = Places::new(notes.map(|p| moved.apply(&p)).iter(), [].iter());
    let mut dice = Dice(42);
    for _ in 0..60_000 {
        let text: String = (0..dice.roll(24))
            .map(|_| dice.pick(&parts).unwrap())
            .collect();
        let found = find(&text);
        for i in 0..found.links.len() {
            sentence(&text, &found.links, i);
        }
        let relinked = relink(&moved, &old, &new, "x.md", &text, &found);
        encode(text.as_bytes(), &relinked.text.unwrap_or_default());

        let all = headings::read(&text);
        let words: Vec<Heading> = all.iter().map(|(heading, _)| heading.clone()).collect();
        for i in 0..all.len() {
            headings::section(&text, &all, i);
            // What is written for a heading leads to it.
            if let Some(link) = link_to(&words, i) {
                assert_eq!(
                    headings::find(&words, &link),
                    Some(i),
                    "{link:?} in {text:?}"
                );
            }
            let mut after = words.clone();
            after[i].words = "Neu | x".into();
            let change = Retitled {
                before: &words,
                after: &after,
                now: (0..words.len()).map(Some).collect(),
            };
            let made = retitle(&change, &text, &found, |_| true);
            swap_targets(&text, &made.swaps);
        }
        for name in &names {
            let found = mentions(
                &text,
                &found.links,
                &found.unsure,
                name,
                &["注old注"],
                |_| true,
            );
            for at in found {
                let Some(linked) = with_link(&text, &at, "x") else {
                    continue;
                };
                // Only these words change, and the line can be put back.
                let place = MentionPlace::of(&linked, &(at.start..at.start));
                let line = place.line_in(&linked).unwrap();
                let before = MentionPlace::of(&text, &at).line;
                let back = format!("{}{before}{}", &linked[..line.start], &linked[line.end..]);
                assert_eq!(back, text);
            }
        }
        let query = Query::new(dice.pick(&parts).unwrap());
        query.map(|query| {
            (
                query.matches(&text, &text),
                query.line(&text),
                query.marked(&text),
            )
        });
    }
}

/// `cargo test notes_random_long -- --ignored`
#[test]
#[ignore = "takes minutes"]
fn notes_random_long() {
    for seed in 100..=160 {
        run(seed * 104_729, 400);
    }
}
