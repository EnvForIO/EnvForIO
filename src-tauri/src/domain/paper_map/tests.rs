//! Small made-up literatures, as worked examples of the rules.

use super::*;

fn work(id: &str, cited: i64, refs: &[&str]) -> Work {
    Work {
        id: id.into(),
        title: format!("Paper {id}"),
        year: Some(2020),
        cited,
        refs: refs.iter().map(|r| r.to_string()).collect(),
    }
}

fn ids(list: &[(&Work, f64)]) -> Vec<String> {
    list.iter().map(|(w, _)| w.id.clone()).collect()
}

#[test]
fn shared_references_beat_a_direct_citation() {
    let centre = work("C", 10, &["r1", "r2", "r3", "tool"]);
    let pool = [
        work("tool", 90_000, &["x", "y"]), // cited by the centre, about something else
        work("twin", 5, &["r1", "r2", "r3"]),
        work("half", 5, &["r1", "r2", "x", "y", "z"]),
        work("one", 5, &["r1", "x"]), // one shared reference is chance
    ];
    let near = choose(&centre, &pool, &[]);
    assert_eq!(ids(&near), ["twin", "half", "tool"]);
    assert_eq!(near[0].1, 1.0);
    assert!(near[1].1 < 1.0 && near[2].1 < 0.1);
}

#[test]
fn cited_together_counts_unless_everybody_cites_it() {
    let centre = work("C", 1000, &[]);
    let pool = [work("peer", 1000, &[]), work("famous", 100_000, &[])];
    let citers: Vec<Work> = (0..20)
        .map(|i| work(&format!("q{i}"), 0, &["C", "peer", "famous"]))
        .collect();
    let near = choose(&centre, &pool, &citers);
    assert_eq!(ids(&near), ["peer", "famous"]);
    assert!(near[1].1 < 0.2);
    // Two citing papers are thin evidence, one is none.
    assert_eq!(choose(&centre, &pool, &citers[..1]), []);
}

#[test]
fn a_second_copy_of_a_paper_is_left_out_and_the_order_is_fixed() {
    let centre = work("C", 10, &["r1", "r2"]);
    let mut copy = work("C2", 9, &["r1", "r2"]);
    copy.title = "PAPER  c.".into();
    let mut untitled = work("U", 9, &["r1", "r2"]);
    untitled.title = String::new();
    let mut pool = vec![
        copy,
        untitled,
        work("b", 5, &["r1", "r2"]),
        work("a", 5, &["r1", "r2"]),
    ];
    assert_eq!(ids(&choose(&centre, &pool, &[])), ["a", "b"]);
    pool.reverse();
    assert_eq!(ids(&choose(&centre, &pool, &[])), ["a", "b"]);
}

#[test]
fn a_map_has_at_most_36_papers_around_the_centre() {
    let centre = work("C", 10, &["r1", "r2"]);
    let pool: Vec<Work> = (0..80)
        .map(|i| work(&format!("p{i}"), i, &["r1", "r2"]))
        .collect();
    assert_eq!(choose(&centre, &pool, &[]).len(), 36);
}

#[test]
fn what_to_read_next() {
    let centre = work("C", 10, &["textbook", "niche", "new"]);
    let pool = [
        work("textbook", 9000, &[]),
        work("niche", 12, &[]),
        work("new", 1, &[]), // cited by the centre alone: leads nowhere
        work("other", 3, &[]),
    ];
    assert_eq!(rare_refs(&centre, &pool), ["niche", "textbook"]);

    let citers = [
        work("q1", 0, &["C", "x", "niche", "once"]),
        work("q2", 0, &["C", "x", "niche", "y"]),
        work("q3", 0, &["C", "x", "y"]),
    ];
    assert_eq!(unread_co_cited(&centre, &citers, &pool, 9), ["x", "y"]);
    assert_eq!(unread_co_cited(&centre, &citers, &pool, 1), ["x"]);
}

#[test]
fn earlier_and_later_works() {
    let centre = work("C", 10, &["root", "a"]);
    let a = work("a", 5, &["root", "C"]);
    let b = work("b", 5, &["root", "C"]);
    let d = work("d", 5, &["C", "x"]);
    let on_map = [&centre, &a, &b, &d];
    assert_eq!(earlier(&centre, &on_map), [("root".to_string(), 3)]);

    let survey = work("survey", 1, &["C", "a", "b", "d"]);
    let mut old = work("old", 1, &["C", "a", "b"]);
    old.year = Some(2019); // a database error, or a later edition cited
    let few = work("few", 1, &["C", "a"]);
    assert_eq!(
        later(&centre, &on_map, &[few, survey, old, a.clone()]),
        [("survey".to_string(), 4)]
    );
}

#[test]
fn lines_join_like_papers_and_leave_nobody_alone() {
    let centre = work("C", 9, &["r1", "r2"]);
    let a = work("a", 9, &["r1", "r2"]);
    let b = work("b", 9, &["s1", "s2"]);
    let d = work("d", 9, &["s1", "s2"]);
    let lone = work("lone", 9, &[]);
    let pair = |l: &(String, String, f64)| format!("{}-{}", l.0, l.1);

    let found = links(&[&centre, &a, &b, &d, &lone], &[]);
    let names: Vec<String> = found.iter().map(pair).collect();
    assert_eq!(names, ["C-a", "C-lone", "b-d"]);
    assert!(found[0].2 > found[1].2);

    // Papers that cite a and b together tie the two groups.
    let pool = [work("q1", 0, &["a", "b"]), work("q2", 0, &["a", "b"])];
    let found = links(&[&centre, &a, &b, &d, &lone], &pool);
    assert!(found.iter().map(pair).any(|p| p == "a-b"));
}
