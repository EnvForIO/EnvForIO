//! Which note the user stopped in, and where.

use std::time::SystemTime;

use super::*;

const DAY: Duration = Duration::from_secs(24 * 3600);

fn ms(time: SystemTime) -> i64 {
    time.duration_since(SystemTime::UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64
}

fn today() -> chrono::NaiveDate {
    "2026-12-28".parse().unwrap()
}

impl Bench {
    /// As if `path` was last changed `ago`.
    fn age(&self, path: &str, ago: Duration) {
        let file = fs::File::options()
            .write(true)
            .open(self.root().join(path))
            .unwrap();
        file.set_modified(SystemTime::now() - ago).unwrap();
        self.notes.look();
    }

    fn left(&self) -> Option<(String, String)> {
        // Work began a minute ago.
        let began = ms(SystemTime::now()) - 60_000;
        let left = self.notes.left(began, today())?;
        Some((left.path, left.words))
    }
}

#[test]
fn where_typing_stopped_also_after_a_restart() {
    let mut bench = Bench::new(&[
        ("Draft.md", "# Method\n\nThe weight falls.\n\nThe end.\n"),
        ("Old.md", "Old text"),
    ]);
    bench.age("Old.md", 3 * DAY);
    bench.type_in(
        "Draft.md",
        "# Method\n\nThe weight falls. So we\n\nThe end.\n",
    );
    assert_eq!(bench.left(), None); // written in just now: nothing to go back to

    bench.crash();
    bench.age("Draft.md", DAY);
    let said = (
        "Draft.md".to_string(),
        "The weight falls. So we".to_string(),
    );
    assert_eq!(bench.left(), Some(said));
}

#[test]
fn a_template_is_not_gone_on_with() {
    let bench = Bench::new(&[("Draft.md", "One"), ("Templates/Run.md", "{{date}}")]);
    bench.age("Draft.md", 2 * DAY);
    bench.age("Templates/Run.md", DAY);
    assert_eq!(bench.left(), Some(("Draft.md".into(), "One".into())));
}

#[test]
fn another_programs_change_counts_with_the_end_of_the_note() {
    let bench = Bench::new(&[("Draft.md", "One"), ("Obsidian.md", "First\n\n- last\n")]);
    bench.age("Draft.md", 2 * DAY);
    bench.age("Obsidian.md", DAY);
    assert_eq!(bench.left(), Some(("Obsidian.md".into(), "last".into())));
    // Today's note, just made, is not going on; writing elsewhere is.
    bench.put("Daily/2026-12-28.md", b"Today");
    bench.notes.look();
    assert!(bench.left().is_some());
    bench.put("New.md", b"New");
    bench.notes.look();
    assert_eq!(bench.left(), None);
}

#[test]
fn nothing_from_more_than_a_week_ago() {
    let bench = Bench::new(&[("Draft.md", "One")]);
    bench.age("Draft.md", 8 * DAY);
    assert_eq!(bench.left(), None);
}

#[test]
fn a_template_is_no_place_to_go_back_to() {
    let bench = Bench::new(&[
        ("Draft.md", "One"),
        ("Templates/Run.md", "What the run {{run}} showed"),
    ]);
    bench.age("Draft.md", 2 * DAY);
    bench.age("Templates/Run.md", DAY);
    assert_eq!(bench.left(), Some(("Draft.md".into(), "One".into())));
    // Nor is changing one going on with the work.
    bench.age("Templates/Run.md", Duration::ZERO);
    assert_eq!(bench.left(), Some(("Draft.md".into(), "One".into())));
}

#[test]
fn a_template_has_no_sentences_of_the_user() {
    let bench = Bench::new(&[
        ("Draft.md", "the threshold"),
        ("Templates/Run.md", "the threshold of {{run}}"),
    ]);
    let found = bench.notes.texts_with(|text| text.contains("threshold"));
    let paths: Vec<_> = found.iter().map(|(path, _)| path.as_str()).collect();
    assert_eq!(paths, ["Draft.md"]);
}
