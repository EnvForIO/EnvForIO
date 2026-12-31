use super::*;

fn watch(texts: &[&str]) -> Watch {
    let mut watch = Watch::new(texts[0].into());
    for pair in texts.windows(2) {
        watch.wrote(pair[0], pair[1], Ours::Mark);
    }
    watch
}

fn missed(goal: &str) -> Found {
    Found::Missed(goal.into())
}

#[test]
fn a_text_is_told_from_the_one_it_was_made_from() {
    let watch = watch(&["a\n\nb\n", "a x\n\nb\n", "a\n\nb\n", "a y\n\nb\n"]);
    let of = |text: &str| watch.judge(text, clock::now());
    for from in ["a\n\nb new\n", "a x\n\nb new\n"] {
        assert_eq!(of(from), missed("a y\n\nb new\n"), "{from:?}");
    }
    assert_eq!(of("a y\n\nb new\n"), Found::Knew);
    assert_eq!(of("a x\n\nb\n"), Found::Knew); // taken back
    assert_eq!(of("a z\n\nb\n"), Found::Apart); // near to all of them
    let late = clock::now() + 2 * RACE_AGAIN;
    assert_eq!(watch.judge("a\n\nb new\n", late), Found::Knew);
}

#[test]
fn words_that_are_written_over_are_kept_and_ticks_are_not() {
    for (ours, found) in [
        (Ours::Mark, Found::Knew),
        (Ours::Added, Found::Apart),
        (Ours::Typed(1), Found::Apart),
    ] {
        let mut watch = Watch::new("a\n".into());
        watch.wrote("a\n", "a\nb\n", ours);
        assert_eq!(watch.judge("a\n", clock::now()), found);
        // Only the tick after them is taken back.
        watch.wrote("a\nb\n", "a\nB\n", Ours::Mark);
        assert_eq!(watch.judge("a\nb\n", clock::now()), Found::Knew);
        assert_eq!(watch.ours, ours);
    }
}

/// Lines that are nearly the same and change places make a text look nearer to
/// ours than to the one it was made from.
#[test]
fn a_moved_line_hides_nothing() {
    let start =
        "A\n- [ ] do 0 2026-12-30\n- [ ] run again\n- [ ] run again\n\nb\n- [ ] run again\n";
    let mut one = Watch::new(start.into());
    one.wrote(start, &format!("{start}\nadded\n"), Ours::Added);
    let theirs =
        "x\nA\n- [ ] run again\n- [ ] do 0 2026-12-30\n- [ ] run again\n\nb\n- [ ] run again\n";
    assert_ne!(one.judge(theirs, clock::now()), Found::Knew);

    let day = |i: u32| format!("- [ ] do {i} 2026-12-30");
    let (a, b, c) = (day(1), day(3), day(5));
    let start = format!("T\n\n{a}\n\n{b}\n- [ ] run again\n{c}");
    let mut two = Watch::new(start.clone());
    two.wrote(&start, &format!("{start}\n\nadded\n"), Ours::Added);
    two.saw(
        &format!("T\n\n\n{a}\n{b}\n- [ ] run again\n{c}"),
        clock::now(),
    );
    let goal = two.goal.clone();
    assert!(goal.contains("added"));
    two.is_there(&goal, clock::now(), Ours::Added.into());
    let theirs = format!("T\n{c}\n\n\n{a}\n{b}\n- [ ] run again");
    match two.judge(&theirs, clock::now()) {
        Found::Knew => panic!("the added text is lost"),
        Found::Missed(goal) => assert!(goal.contains("added")),
        Found::Apart => {}
    }
}

#[test]
fn who_missed_something_goes_on_from_its_own_text() {
    let mut watch = watch(&["a\n\nb\n\nc\n", "a typed\n\nb\n\nc\n"]);
    let mut writes = |text: &str| {
        watch.saw(text, clock::now());
        let goal = watch.goal.clone();
        watch.is_there(&goal, clock::now(), Ours::Mark.into()); // made again
        goal
    };
    assert_eq!(writes("a\n\nb 1\n\nc\n"), "a typed\n\nb 1\n\nc\n");
    assert_eq!(writes("a\n\nb 1\n\nc 2\n"), "a typed\n\nb 1\n\nc 2\n");
    // The very same once more.
    assert_eq!(writes("a\n\nb 1\n\nc 2\n"), "a typed\n\nb 1\n\nc 2\n");
}

#[test]
fn the_texts_take_little_room() {
    let texts: Vec<String> = (0..40).map(|i| format!("{i}\n\nend\n")).collect();
    let watch_all = watch(&texts.iter().map(String::as_str).collect::<Vec<_>>());
    assert_eq!(watch_all.before.len(), MOST_TEXTS);
    // The oldest is still known.
    let found = watch_all.judge("0\n\nend new\n", clock::now());
    assert_eq!(found, missed("39\n\nend new\n"));
    let large = "x".repeat(MOST_BYTES / 3);
    let texts: Vec<String> = (0..9).map(|i| format!("{i}{large}")).collect();
    let watch = watch(&texts.iter().map(String::as_str).collect::<Vec<_>>());
    assert!(watch.before.len() <= 3);
}

#[test]
fn a_large_text_that_is_all_new_is_kept_apart_at_once() {
    let line = |i: usize| format!("line {i} with some words\n");
    let text: String = (0..60_000).map(line).collect();
    let typed = text.replacen("words", "words typed", 1);
    let watch = watch(&[&text, &typed]);
    let started = Instant::now();
    let found = watch.judge(&text.replace("line", "* line"), clock::now());
    assert_eq!(found, Found::Apart);
    assert!(started.elapsed().as_secs() < 5);
}
