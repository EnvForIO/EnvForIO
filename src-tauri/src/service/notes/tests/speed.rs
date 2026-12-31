//! How long 5,000 notes take. Prints; run it on a release build:
//! `cargo test --release notes_speed -- --ignored --nocapture`

use super::*;

#[test]
#[ignore = "a measurement"]
fn notes_speed() {
    let bench = Bench::closed(&[]);
    let line =
        "The loss falls by 3% when the teacher sees 弱增强 images, see [[Note 7]] and $x^2$.\n";
    // 20,000 of them, some for today, some from before, some to come.
    let todos = |n: usize| -> String {
        let day = |i: usize| ["2026-12-30", "2026-12-29", "2027-02-01"][(n * 4 + i) % 3];
        (0..4)
            .map(|i| format!("- [ ] see **run** {n}.{i} again {}\n", day(i)))
            .collect()
    };
    for n in 0..5000 {
        let text = format!(
            "---\ntags: [method, area{}/part{}]\nstatus: open\n---\n# Note {n}\n\n\
             #reading {}\n[[Note {}]] ![](../assets/p.png)\n\n{}",
            n % 40,
            n % 300,
            line.repeat(10 + n % 60),
            (n * 31) % 5000,
            todos(n)
        );
        bench.put(&format!("Folder {}/Note {n}.md", n % 100), text.as_bytes());
    }
    let timed = |what: &str, work: &dyn Fn()| {
        let started = Instant::now();
        work();
        println!("{what}: {:.1} ms", started.elapsed().as_secs_f64() * 1000.0);
    };
    let notes = &bench.notes;
    timed("open (names)", &|| {
        notes.use_folder(&bench.root().to_string_lossy()).unwrap();
    });
    timed("read all texts", &|| notes.look());
    timed("of that, all their to-dos, one after the other", &|| {
        let state = notes.state();
        let bodies = state.folder.iter().flat_map(|f| f.notes.values());
        let texts = bodies.filter_map(|entry| entry.body.as_ref());
        let found: usize = texts
            .map(|body| crate::domain::notes::todos::planned(&body.text).len())
            .sum();
        assert_eq!(found, 20_000);
    });
    timed("look again, nothing new", &|| notes.look());
    timed("search a word in every note", &|| {
        assert_eq!(notes.search("teacher").total, 5000);
    });
    timed("search a tag in every note", &|| {
        assert_eq!(notes.search("#method").total, 5000);
    });
    timed("search a tag and a word", &|| {
        assert_eq!(notes.search("#area7 teacher").total, 125);
    });
    timed("all tags", &|| assert_eq!(notes.tags().len(), 602));
    timed("all properties", &|| {
        assert_eq!(notes.properties().len(), 2)
    });
    timed("search two words", &|| {
        assert!(notes.search("弱增强 4321").total >= 1);
    });
    timed("search a word in no note", &|| {
        assert_eq!(notes.search("nowhere").total, 0);
    });
    timed("linked from", &|| {
        assert!(!notes.linked_from("Folder 7/Note 7.md").is_empty());
    });
    timed("unlinked, a name in no other note", &|| {
        assert!(notes.unlinked("Folder 7/Note 7.md", 50).notes.is_empty());
    });
    fs::write(bench.root().join("teacher.md"), "").unwrap();
    fs::write(bench.root().join("Loss falls.md"), "").unwrap();
    fs::write(bench.root().join("x^2$.md"), "").unwrap();
    fs::write(bench.root().join("assets.md"), "").unwrap();
    notes.look();
    timed("unlinked, a name in every note", &|| {
        assert!(notes.unlinked("teacher.md", 50).has_more);
    });
    timed("unlinked, in every note but never one", &|| {
        assert!(notes.unlinked("assets.md", 50).notes.is_empty());
    });
    timed("headings", &|| {
        assert_eq!(notes.suggest_headings("", "Note 12#").unwrap().len(), 0);
    });
    timed("suggest", &|| {
        assert_eq!(notes.suggest("", "note 12").len(), 8)
    });
    let today = "2026-12-30".parse().unwrap();
    timed("to-dos for today", &|| {
        let all = crate::service::note_todos::query::list(notes, today);
        println!("  {} and {}", all.now_count, all.earlier_count);
        assert_eq!(all.now_count + all.earlier_count, 13_334);
    });
    let open = notes.open("Folder 1/Note 1.md").unwrap();
    notes.edit(open.session, "changed".into()).unwrap();
    timed("save", &|| bench.rest());
    timed("rename, one link", &|| {
        notes.rename("Folder 31/Note 31.md", "Other").unwrap();
    });
    timed("rename, 5,000 links", &|| {
        let moved = notes.rename("Folder 7/Note 7.md", "Seven").unwrap();
        println!("  {} notes updated", moved.relinked);
    });
}
