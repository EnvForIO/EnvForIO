//! Tags and properties over a folder of notes.

use super::*;

fn bench() -> Bench {
    Bench::new(&[
        ("A.md", "#method/loss and the teacher"),
        (
            "B.md",
            "---\ntags: [Method, draft]\nstatus: open\n---\nteacher",
        ),
        ("C.md", "#method and #methods, issue #12\n"),
        ("D.md", "---\nstatus: done\nseed: 3\n---\n`#method`"),
        ("Templates/T.md", "---\nstatus: x\n---\n#method #only"),
    ])
}

fn found(bench: &Bench, search: &str) -> Vec<String> {
    let hits = bench.notes.search(search).hits;
    let mut paths: Vec<_> = hits.into_iter().map(|hit| hit.path).collect();
    paths.sort();
    paths
}

#[test]
fn a_tag_finds_its_notes_and_those_below_it() {
    let bench = bench();
    assert_eq!(found(&bench, "#method"), ["A.md", "B.md", "C.md"]);
    assert_eq!(found(&bench, "#METHOD teacher"), ["A.md", "B.md"]);
    assert_eq!(found(&bench, "#method/loss"), ["A.md"]);
    assert_eq!(found(&bench, "#method #draft"), ["B.md"]);
    // Still being typed.
    assert_eq!(found(&bench, "#dra"), ["B.md"]);
    // No tag: a word.
    assert_eq!(found(&bench, "#12"), ["C.md"]);
    assert_eq!(found(&bench, "#only"), ["Templates/T.md"]);
    let line = |hits: crate::entity::note::NoteHits| -> String {
        let parts = hits.hits[0].line.iter();
        parts.map(|p| p.text.as_str()).collect()
    };
    assert_eq!(
        line(bench.notes.search("#method/loss")),
        "#method/loss and the teacher"
    );
}

#[test]
fn what_is_in_use_comes_most_used_first() {
    let bench = bench();
    let tags: Vec<_> = bench.notes.tags();
    let tags: Vec<_> = tags.iter().map(|t| (t.name.as_str(), t.count)).collect();
    assert_eq!(
        tags,
        [
            ("Method", 3),
            ("draft", 1),
            ("method/loss", 1),
            ("methods", 1)
        ]
    );
    let used = bench.notes.properties();
    let used: Vec<_> = used
        .iter()
        .map(|p| format!("{} {:?} {}", p.name, p.kind, p.values.join("|")))
        .collect();
    assert_eq!(
        used,
        [
            "status Some(Text) done|open",
            "seed Some(Number) ",
            "tags Some(List) Method|draft",
        ]
    );
}

#[test]
fn a_tag_just_saved_is_known() {
    let bench = bench();
    bench.type_in("D.md", "#fresh");
    assert_eq!(found(&bench, "#fresh"), ["D.md"]);
}
