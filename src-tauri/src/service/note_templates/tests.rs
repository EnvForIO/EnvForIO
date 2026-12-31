//! Notes from templates, on real folders in the temp directory.

use super::*;
use crate::db::open_in_memory;
use crate::entity::note::LinkTarget;
use crate::service::citations::Library;
use crate::service::notes::tests::Bench;
use crate::service::notes::{graph, refs};

const RUN: LinkTarget = LinkTarget::Run { id: 1 };
const PAPER: LinkTarget = LinkTarget::Paper { id: 1 };
const IDEA: LinkTarget = LinkTarget::Idea { id: 1 };

fn lab() -> Connection {
    let conn = open_in_memory();
    conn.execute_batch(
        "INSERT INTO ideas (id, title, created_at, updated_at)
             VALUES (1, 'One threshold: per class', '2026-11-04T09:30:00.120Z', 'u');
         INSERT INTO papers (id, title, authors, year, doi, created_at, updated_at)
             VALUES (1, 'BERT: Is $O(n)$ [[enough|]]?', 'Jacob Devlin
Ming-Wei Chang', 2019, '10.1/bert', 'c', 'u');
         INSERT INTO jobs (id, machine_kind, machine_name, pid, name, gpus, started_at,
                           last_seen_at, ended_at, aim, result, outcome, idea_id) VALUES
             (1, 'ssh', 'atlas', 72, 'train.py', '2', 1798618444000, 1798640764000,
              1798640764000, 'Threshold: 0.5 | seed #3', 'Dice 72.4
$up$ from *70.9*', 'Worked', 1),
             (2, 'local', '', 71, 'eval.py', '0', 1798532280000, 1798533300000,
              1798533300000, '', '', NULL, NULL);",
    )
    .unwrap();
    conn
}

fn of(conn: &Connection, about: &LinkTarget) -> Thing {
    read(conn, &Library::load(conn).unwrap(), about, now()).unwrap()
}

/// As one click on the thing's page does.
fn write(bench: &Bench, conn: &Connection, about: &LinkTarget) -> (WrittenNote, String) {
    let thing = of(conn, about);
    let wish = wish_for(&bench.notes, &thing);
    let (note, text) = create(&bench.notes, &wish, Some(&thing), false).unwrap();
    if note.is_new {
        remember(conn, &thing).unwrap();
    }
    (note, text)
}

fn wish(template: &str, title: &str) -> TemplatedNote {
    TemplatedNote {
        template: template.into(),
        title: title.into(),
        about: None,
        folder: "Work".into(),
    }
}

fn found(bench: &Bench, conn: &Connection, about: &LinkTarget) -> Option<String> {
    bench.notes.note_about(refs::leads_to(conn, about).unwrap())
}

#[test]
fn looking_writes_nothing_and_the_first_ones_come_when_asked_for() {
    let bench = Bench::new(&[("a.md", "a")]);
    let before = bench.files();
    let offered = list(&bench.notes);
    let names: Vec<_> = offered
        .templates
        .iter()
        .map(|t| (&*t.name, t.is_first))
        .collect();
    assert_eq!(
        names,
        [
            ("Experiment", true),
            ("Paper", true),
            ("Idea", true),
            ("Group meeting", true)
        ]
    );
    let meeting = offered.templates[3].note_name.clone().unwrap();
    assert_eq!(meeting, format!("{} Group meeting", today()));
    let shown = draft(&bench.notes, &wish("Templates/Paper.md", "A: b"), None).unwrap();
    assert_eq!(shown.path.as_deref(), Some("Papers/A - b.md"));
    assert_eq!(bench.files(), before);

    let written = write_first(&bench.notes).unwrap();
    assert!(written.templates.iter().all(|t| !t.is_first));
    assert_eq!(bench.files().len(), 5);
    assert_eq!(bench.read("Templates/Idea.md"), FIRST[2].1);
    // One that was deleted stays away, and is not written again by itself.
    bench.notes.delete("Templates/Idea.md").unwrap();
    assert_eq!(list(&bench.notes).templates.len(), 3);
}

#[test]
fn own_templates_stay_as_they_are() {
    let bench = Bench::new(&[
        ("Templates/paper.md", "mine"),
        ("Templates/Data set.md", "# {{title}}\n"),
    ]);
    let names = |all: NoteTemplates| {
        all.templates
            .into_iter()
            .map(|t| t.name)
            .collect::<Vec<_>>()
    };
    // `paper` is one of the four, so the others are not offered.
    assert_eq!(names(list(&bench.notes)), ["Data set", "paper"]);
    write_first(&bench.notes).unwrap();
    assert_eq!(bench.read("Templates/paper.md"), "mine");
}

#[test]
fn a_vault_of_obsidian_has_its_own_folder() {
    let bench = Bench::new(&[
        (".obsidian/templates.json", r#"{"folder":"Extra/Forms"}"#),
        (
            "Extra/Forms/Daily.md",
            "---\nday: {{date}}\n---\n# {{title}}\n{{time:HH}}h {{date:YYYY}}",
        ),
    ]);
    let all = list(&bench.notes);
    assert_eq!(all.folder, "Extra/Forms");
    assert_eq!(all.templates[0].path, "Extra/Forms/Daily.md");
    let (note, text) = create(
        &bench.notes,
        &wish("Extra/Forms/Daily.md", "Hello"),
        None,
        true,
    )
    .unwrap();
    assert_eq!(note.path, "Work/Hello.md");
    let day = today();
    assert!(
        text.starts_with(&format!("---\nday: {day}\n---\n# Hello\n")),
        "{text}"
    );
    assert!(text.ends_with(&format!("h {}", &day[..4])), "{text}");
}

#[test]
fn a_run_gets_its_note_with_one_click() {
    let (bench, conn) = (Bench::new(&[]), lab());
    let (note, text) = write(&bench, &conn, &RUN);
    assert_eq!(note.path, "Experiments/Threshold - 0.5 - seed 3.md");
    assert!(note.is_new && note.template == "Experiment");
    assert_eq!(bench.read(&note.path), text);
    // No template was written by it.
    assert_eq!(bench.files().len(), 1);
    let tomorrow = now().date() + chrono::Days::new(1);
    assert_eq!(
        text,
        format!(
            "# Threshold - 0.5 - seed 3\n\n- Date: {}\n\
             - Run: [[run:20261230-081404-000-72|Threshold: 0.5 / seed #3]]\n\
             - Idea: [[idea:20261104-093000-120|One threshold: per class]]\n\
             - Machine: atlas\n- Time: 6h 12m\n- Commit:\n\n\
             ## What it tested\n\nThreshold: 0.5 \\| seed \\#3\n\n\
             ## What it showed\n\nWorked: Dice 72.4 \\$up\\$ from \\*70.9\\*\n\n\
             ## What it means\n\n\n\n## Next\n\n- [ ] look at the worst five cases {tomorrow}\n",
            today()
        )
    );
    assert!(note.after.unwrap().ends_with("## What it means\n\n"));

    // From now on it is that one, and nothing in it changes.
    let (again, _) = write(&bench, &conn, &RUN);
    assert_eq!(
        (again.path.clone(), again.is_new),
        (note.path.clone(), false)
    );
    assert_eq!(bench.read(&note.path), text);
    assert_eq!(found(&bench, &conn, &RUN), Some(note.path));
    assert_eq!(found(&bench, &conn, &IDEA), None); // only named in it
    assert_eq!(found(&bench, &conn, &LinkTarget::Run { id: 2 }), None);
}

#[test]
fn a_run_without_a_word_a_paper_and_an_idea() {
    let (bench, conn) = (Bench::new(&[]), lab());
    let (run, text) = write(&bench, &conn, &LinkTarget::Run { id: 2 });
    assert!(
        run.path.starts_with("Experiments/eval.py 2026-12-"),
        "{}",
        run.path
    );
    assert!(text.contains("- Machine: this PC\n- Time: 17m\n"), "{text}");
    assert!(run.after.unwrap().ends_with("## What it tested\n\n"));

    let (paper, text) = write(&bench, &conn, &PAPER);
    assert_eq!(paper.path, "Papers/BERT - Is $O(n)$ ((enough-)).md");
    assert!(
        text.contains("Cite as [@devlin2019bert]. Jacob Devlin, Ming-Wei Chang\n"),
        "{text}"
    );
    assert!(
        text.contains("- Paper: [[paper:10.1/bert|Devlin 2019, BERT: Is O(n) ((enough/))?]]\n"),
        "{text}"
    );
    let (idea, _) = write(&bench, &conn, &IDEA);
    assert_eq!(idea.path, "Ideas/One threshold - per class.md");
    for (about, note) in [(&PAPER, paper), (&IDEA, idea)] {
        assert_eq!(found(&bench, &conn, about), Some(note.path));
    }
}

#[test]
fn a_taken_name_gets_a_number_and_a_moved_note_is_found() {
    let (bench, conn) = (
        Bench::new(&[("experiments/threshold - 0.5 - SEED 3.md", "other")]),
        lab(),
    );
    let (note, text) = write(&bench, &conn, &RUN);
    assert_eq!(note.path, "experiments/Threshold - 0.5 - seed 3 2.md");
    assert!(text.starts_with("# Threshold - 0.5 - seed 3 2\n"));
    let moved = bench.notes.rename(&note.path, "Mine").unwrap().path;
    let moved = bench.notes.move_to(&moved, "").unwrap().path;
    let (again, _) = write(&bench, &conn, &RUN);
    assert_eq!((again.path, again.is_new), (moved.clone(), false));
    // Deleted, it can be written again.
    bench.notes.delete(&moved).unwrap();
    assert!(write(&bench, &conn, &RUN).0.is_new);
}

#[test]
fn a_note_written_a_moment_ago_by_another_program_is_seen() {
    let (bench, conn) = (Bench::new(&[]), lab());
    let link = of(&conn, &RUN).insert;
    bench.put("Mine.md", format!("Run: [[{link}]]\r\n").as_bytes());
    let (note, _) = write(&bench, &conn, &RUN);
    assert_eq!((note.path.as_str(), note.is_new), ("Mine.md", false));
}

#[test]
fn a_changed_result_is_offered_and_added_at_the_end() {
    let (bench, conn) = (Bench::new(&[]), lab());
    let (note, text) = write(&bench, &conn, &RUN);
    let news = |text: &str| has_news(&conn, &of(&conn, &RUN), text).unwrap();
    assert!(!news(&text));
    // Said in the user's own words: no news.
    assert!(!news("# T\n\n- Run: ...\n\n72.4!"));

    conn.execute(
        "UPDATE jobs SET result = 'Dice 71.0, [re]counted' WHERE id = 1",
        [],
    )
    .unwrap();
    assert!(news(&text));
    // Something is typed and not saved yet.
    let open = bench.notes.open(&note.path).unwrap();
    bench
        .notes
        .edit(open.session, text.replace("## Next", "My words\n\n## Next"))
        .unwrap();
    let thing = of(&conn, &RUN);
    assert_eq!(add_news(&bench.notes, &thing).unwrap(), note.path);
    remember(&conn, &thing).unwrap();
    let now_there = bench.read(&note.path);
    let day = month_day(now().date(), now().date());
    let added = format!("\n\n{day}, what it showed: Worked: Dice 71.0, \\[re\\]counted\n");
    assert!(
        now_there.contains("My words") && now_there.ends_with(&added),
        "{now_there}"
    );
    assert!(!news(&now_there) && !news("deleted by the user"));
    // The window reads it again and has it all.
    let shown = bench
        .notes
        .open_again(&note.path, Some(open.session))
        .unwrap();
    assert_eq!(shown.text, now_there);

    // Written on another PC: only the words tell.
    conn.execute("DELETE FROM settings", []).unwrap();
    assert!(!news(&now_there) && news("nothing of it"));
}

#[test]
fn templates_with_windows_line_ends_give_such_notes() {
    let bench = Bench::new(&[(
        "Templates/A.md",
        "\u{feff}Name: {{title}}\r\nFolder:\r\n\r\n# {{title}}\r\n",
    )]);
    let (note, _) = create(&bench.notes, &wish("Templates/A.md", "x"), None, true).unwrap();
    assert_eq!(bench.read(&note.path), "\u{feff}# x\r\n");
    assert_eq!(note.path, "x.md");
}

#[test]
fn what_was_just_typed_in_the_template_counts() {
    let bench = Bench::new(&[("Templates/A.md", "old")]);
    let open = bench.notes.open("Templates/A.md").unwrap();
    bench
        .notes
        .edit(open.session, "new {{title}}".into())
        .unwrap();
    let (_, text) = create(&bench.notes, &wish("Templates/A.md", "x"), None, true).unwrap();
    assert_eq!(text, "new x");
}

#[test]
fn a_name_that_is_there_is_opened_and_one_that_is_none_refused() {
    let bench = Bench::new(&[("Papers/Mine.md", "text")]);
    let asked = wish("Templates/Paper.md", "mine");
    let shown = draft(&bench.notes, &asked, None).unwrap();
    assert_eq!(
        (shown.there.as_deref(), shown.text.as_str()),
        (Some("Papers/Mine.md"), "text")
    );
    let (note, _) = create(&bench.notes, &asked, None, true).unwrap();
    assert!(!note.is_new && bench.read("Papers/Mine.md") == "text");
    for title in ["", " ", "???"] {
        let asked = wish("Templates/Paper.md", title);
        assert_eq!(draft(&bench.notes, &asked, None).unwrap().path, None);
        assert!(create(&bench.notes, &asked, None, true).is_err());
    }
    assert!(create(&bench.notes, &wish("Templates/Gone.md", "a"), None, true).is_err());
    bench.put("Templates/B.md", b"Name: x\nFolder: assets/a\n");
    bench.look();
    assert!(create(&bench.notes, &wish("Templates/B.md", "a"), None, true).is_err());
    assert_eq!(bench.files().len(), 2);
}

#[cfg(unix)]
#[test]
fn a_drive_that_cannot_be_written_says_so_and_keeps_nothing() {
    use std::fs::{metadata, set_permissions, Permissions};
    use std::os::unix::fs::PermissionsExt;
    let (bench, conn) = (Bench::new(&[("a.md", "a")]), lab());
    set_permissions(bench.root(), Permissions::from_mode(0o555)).unwrap();
    let is_root = std::fs::write(bench.root().join("probe"), "").is_ok();
    let thing = of(&conn, &RUN);
    let asked = wish_for(&bench.notes, &thing);
    let failed = create(&bench.notes, &asked, Some(&thing), false);
    let first = write_first(&bench.notes);
    let mode = metadata(bench.root()).unwrap().permissions().mode() & 0o777;
    set_permissions(bench.root(), Permissions::from_mode(0o755)).unwrap();
    if !is_root {
        assert_eq!(mode, 0o555);
        assert!(failed
            .unwrap_err()
            .message()
            .starts_with("Could not create"));
        assert!(first.is_err());
        assert_eq!(bench.files().len(), 1);
    }
}

#[test]
fn links_in_templates_count_nowhere() {
    let conn = lab();
    let link = of(&conn, &IDEA).insert;
    let bench = Bench::new(&[
        ("a.md", ""),
        ("b.md", "[[a]]"),
        (
            "Templates/T.md",
            &format!("Idea: [[{link}]]\n[[a]] [[Nowhere]]"),
        ),
    ]);
    let linking: Vec<_> = bench
        .notes
        .linked_from("a.md")
        .into_iter()
        .map(|n| n.path)
        .collect();
    assert_eq!(linking, ["b.md"]);
    let leads = refs::leads_to(&conn, &IDEA).unwrap();
    assert!(bench.notes.referring(&leads).is_empty());
    assert_eq!(bench.notes.note_about(&leads), None);
    let offered = bench.notes.suggest("b.md", "");
    assert_eq!(offered.len(), 1);
    let graph = graph::graph(&conn, bench.notes.web()).unwrap();
    assert_eq!((graph.nodes.len(), graph.links.len()), (2, 1));
    // A rename is followed in a template all the same.
    bench.notes.rename("a.md", "c").unwrap();
    assert!(bench.read("Templates/T.md").contains("[[c]]"));
}

#[test]
fn a_folder_that_is_not_open_says_so() {
    let (bench, conn) = (Bench::closed(&[]), lab());
    let thing = of(&conn, &RUN);
    assert_eq!(found(&bench, &conn, &RUN), None);
    let asked = wish_for(&bench.notes, &thing);
    assert!(create(&bench.notes, &asked, Some(&thing), false).is_err());
    assert_eq!(list(&bench.notes).templates.len(), 4);
}

#[test]
fn what_to_fill_from_is_searched() {
    let conn = lab();
    let library = Library::load(&conn).unwrap();
    let titles = |kind, search: &str| {
        let all = choices(&conn, &library, kind, search).unwrap();
        all.into_iter().map(|c| c.target).collect::<Vec<_>>()
    };
    assert_eq!(titles(TemplateKind::Run, "").len(), 2);
    assert_eq!(titles(TemplateKind::Run, "SEED dec"), [RUN]);
    assert_eq!(titles(TemplateKind::Paper, "devlin 2019"), [PAPER]);
    assert_eq!(titles(TemplateKind::Idea, "class"), [IDEA]);
    assert!(titles(TemplateKind::Idea, "class other").is_empty());
}

/// Not run with the others: `cargo test --release a_large -- --ignored`.
#[test]
#[ignore]
fn a_large_folder_stays_quick() {
    let conn = lab();
    let texts: Vec<(String, String)> = (0..5000)
        .map(|i| {
            let link = format!("[[Note {}]]", (i * 7) % 5000);
            (
                format!("F{}/Note {i}.md", i % 50),
                format!("# Note {i}\n\n{link} {}\n", "words ".repeat(300)),
            )
        })
        .collect();
    let files: Vec<_> = texts
        .iter()
        .map(|(p, t)| (p.as_str(), t.as_str()))
        .collect();
    let bench = Bench::new(&files);
    let time = |what: &str, run: &mut dyn FnMut()| {
        let start = std::time::Instant::now();
        run();
        println!("{what}: {:?}", start.elapsed());
    };
    time("find", &mut || drop(found(&bench, &conn, &RUN)));
    time("list", &mut || drop(list(&bench.notes)));
    time("write", &mut || drop(write(&bench, &conn, &RUN)));
    time("open", &mut || drop(write(&bench, &conn, &RUN)));
    time("linked from", &mut || {
        drop(bench.notes.linked_from("F0/Note 0.md"))
    });
}
