//! How long 5,000 notes take. Prints; run it on a release build:
//! `cargo test --release notes_speed -- --ignored --nocapture`

use super::*;

#[test]
#[ignore = "a measurement"]
fn notes_speed() {
    let bench = Bench::closed(&[]);
    let line =
        "The loss falls by 3% when the teacher sees 弱增强 images, see [[Note 7]] and $x^2$.\n";
    for n in 0..5000 {
        let text = format!(
            "# Note {n}\n\n{}\n[[Note {}]] ![](../assets/p.png)\n",
            line.repeat(10 + n % 60),
            (n * 31) % 5000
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
    timed("look again, nothing new", &|| notes.look());
    timed("search a word in every note", &|| {
        assert_eq!(notes.search("teacher").total, 5000);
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
    timed("suggest", &|| {
        assert_eq!(notes.suggest("", "note 12").len(), 8)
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
