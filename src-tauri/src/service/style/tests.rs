use super::*;

const GOOD: &str = ".a { color: red }";

fn open(dir: &Path) -> OwnStyle {
    OwnStyle::open(dir, false, 1)
}

fn write(dir: &Path, css: &str) {
    fs::create_dir_all(dir.join("css")).unwrap();
    fs::write(dir.join("css").join(FILE), css).unwrap();
}

/// On, with this sheet.
fn with(dir: &Path, css: &str) -> OwnStyle {
    write(dir, css);
    let style = open(dir);
    style.turn(true, 1).unwrap();
    style
}

fn why(style: &OwnStyle) -> Option<String> {
    style.state().trouble.map(|said| said.key)
}

fn later(seconds: u64) -> Instant {
    Instant::now() + Duration::from_secs(seconds)
}

#[test]
fn it_is_off_and_there_is_no_file_until_it_is_asked_for() {
    let dir = tempfile::tempdir().unwrap();
    let style = open(dir.path());
    assert!(!style.state().is_on);
    assert!(!dir.path().join("css").exists());
    assert!(!dir.path().join("own-css.json").exists());

    style.turn(true, 5).unwrap();
    let state = style.state();
    assert!(state.is_on);
    assert_eq!(state.css.as_deref(), Some(EXAMPLE));
    assert_eq!((state.read_at, state.left_out), (Some(5), None));
    assert!(open(dir.path()).state().is_on); // the next start too
}

#[test]
fn the_example_changes_nothing_and_each_of_its_rules_is_whole() {
    let bare = |css: &str| tokens::split(css).unwrap().tokens;
    assert!(bare(EXAMPLE).iter().all(|t| t.kind == tokens::Kind::Space));
    let rules = EXAMPLE.split("/* ").skip(1).map(|part| {
        let (_, rule) = part.split_once(".\n").unwrap();
        rule.split_once("*/").unwrap().0
    });
    assert_eq!(rules.map(|rule| check(rule).unwrap()).count(), 3);
}

#[test]
fn a_file_of_the_user_stays() {
    let dir = tempfile::tempdir().unwrap();
    write(dir.path(), GOOD);
    let style = open(dir.path());
    style.make_file().unwrap();
    style.turn(true, 1).unwrap();
    assert_eq!(style.state().css.as_deref(), Some(GOOD));
}

#[test]
fn a_mistake_turns_it_off_until_the_file_is_mended() {
    let dir = tempfile::tempdir().unwrap();
    let style = with(dir.path(), GOOD);
    write(dir.path(), ".a { color: red");
    assert!(!style.look(later(0), 2)); // it may not be written to its end
    assert!(style.look(later(0), 3));
    let state = style.state();
    assert!(!state.is_on);
    assert_eq!((state.css, state.stamp), (None, None));
    assert_eq!(why(&style).as_deref(), Some("look.css.wrong.brace"));
    assert!(!style.look(later(0), 4));

    write(dir.path(), ".a { color: blue }");
    style.look(later(0), 5);
    assert!(style.look(later(0), 6));
    assert!(style.state().is_on);
    assert_eq!(style.state().read_at, Some(6));
}

#[test]
fn a_file_that_goes_or_is_too_large_is_said() {
    let dir = tempfile::tempdir().unwrap();
    let style = with(dir.path(), GOOD);
    fs::remove_file(dir.path().join("css").join(FILE)).unwrap();
    // Some programs take the old one away before they put the new one there.
    assert!(!style.look(later(0), 2));
    assert!(style.look(later(0), 3));
    assert_eq!(why(&style).as_deref(), Some("look.css.missing"));
    write(dir.path(), &" ".repeat(LARGEST as usize + 1));
    style.look(later(0), 4);
    assert!(style.look(later(0), 5));
    assert_eq!(why(&style).as_deref(), Some("look.css.tooLarge"));
}

#[test]
fn a_sheet_no_page_spoke_well_of_is_off_at_the_next_start() {
    let dir = tempfile::tempdir().unwrap();
    let style = with(dir.path(), GOOD);
    style.begin_trial(later(0));
    drop(style); // ended by force

    let style = open(dir.path());
    assert_eq!(why(&style).as_deref(), Some("look.css.notReached"));
    assert!(!style.state().is_on);
    style.begin_trial(later(0)); // there is nothing to try
    drop(style);
    assert!(why(&open(dir.path())).is_some());

    // Another one, or this one once more, is tried again.
    let style = open(dir.path());
    style.turn(true, 1).unwrap();
    assert!(style.state().is_on);
    let stamp = style.state().stamp.unwrap();
    style.begin_trial(later(0));
    style.works("another");
    style.works(&stamp);
    drop(style);
    assert!(open(dir.path()).state().is_on);
}

#[test]
fn a_page_that_hangs_ends_it() {
    let dir = tempfile::tempdir().unwrap();
    let style = with(dir.path(), GOOD);
    style.begin_trial(later(0));
    assert!(!style.look(later(14), 2));
    assert!(style.look(later(16), 3));
    assert_eq!(why(&style).as_deref(), Some("look.css.notReached"));
}

#[test]
fn quitting_early_blames_nothing_but_quitting_a_page_that_hangs_does() {
    for (after, is_fine) in [(2, true), (10, false)] {
        let dir = tempfile::tempdir().unwrap();
        let style = with(dir.path(), GOOD);
        style.begin_trial(later(0));
        style.end(later(after));
        drop(style);
        assert_eq!(open(dir.path()).state().is_on, is_fine, "{after}");
    }
}

#[test]
fn a_page_can_say_what_the_sheet_hides() {
    let dir = tempfile::tempdir().unwrap();
    let style = with(dir.path(), GOOD);
    let stamp = style.state().stamp.unwrap();
    assert!(!style.fails("another", Hidden::Notes));
    assert!(style.fails(&stamp, Hidden::Notes));
    assert_eq!(why(&style).as_deref(), Some("look.css.hides.notes"));
    assert!(why(&open(dir.path())).is_some()); // kept
}

#[test]
fn it_can_be_left_out_of_one_start() {
    let dir = tempfile::tempdir().unwrap();
    let style = with(dir.path(), GOOD);
    style.skip_next();
    let style = open(dir.path());
    assert_eq!(why(&style).as_deref(), Some("look.css.without"));
    assert!(style.state().css.is_none() && style.is_without());
    write(dir.path(), ".b { color: red }");
    assert!(!style.look(later(0), 2) && !style.look(later(0), 3));

    assert!(open(dir.path()).state().is_on);
    let held = OwnStyle::open(dir.path(), true, 1);
    assert!(!held.state().is_on);
    held.turn(true, 1).unwrap();
    assert!(held.state().is_on);
}

#[test]
fn leaving_it_out_does_not_blame_the_sheet_of_the_last_start() {
    let dir = tempfile::tempdir().unwrap();
    let style = with(dir.path(), GOOD);
    style.begin_trial(later(0));
    drop(style);
    drop(OwnStyle::open(dir.path(), true, 1));
    assert!(open(dir.path()).state().is_on);
}

#[test]
fn a_file_from_notepad_is_read() {
    let dir = tempfile::tempdir().unwrap();
    let mut bytes = vec![0xff, 0xfe];
    bytes.extend(GOOD.encode_utf16().flat_map(u16::to_le_bytes));
    fs::create_dir_all(dir.path().join("css")).unwrap();
    fs::write(dir.path().join("css").join(FILE), bytes).unwrap();
    let style = open(dir.path());
    style.turn(true, 1).unwrap();
    assert_eq!(style.state().css.as_deref(), Some(GOOD));
}
