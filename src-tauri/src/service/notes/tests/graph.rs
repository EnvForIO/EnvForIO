//! The graph of a notes folder.

use std::time::Instant;

use super::Bench;
use crate::db::open_in_memory;
use crate::service::notes::graph::graph;

/// "from > to" by id, sorted.
fn lines(bench: &Bench, conn: &rusqlite::Connection) -> Vec<String> {
    let graph = graph(conn, bench.notes.web()).unwrap();
    let id = |place: u32| graph.nodes[place as usize].id.replace("note:", "");
    let lines = graph.links.iter();
    let mut lines: Vec<_> = lines
        .map(|[a, b]| format!("{} > {}", id(*a), id(*b)))
        .collect();
    lines.sort();
    lines
}

#[test]
fn a_thing_is_one_dot_however_it_is_linked() {
    let conn = open_in_memory();
    conn.execute_batch(
        "INSERT INTO ideas (id, title, created_at, updated_at) VALUES
             (7, 'Pseudo labels', '2026-12-27T10:15:02.123456+00:00', 'u');
         INSERT INTO papers (id, title, authors, doi, arxiv_id, created_at, updated_at) VALUES
             (3, 'Deep learning', 'Yann LeCun', '10.1038/Nature14539', '1505.1', '2026-12-01T00:00:00Z', 'u');
         INSERT INTO jobs (id, machine_kind, machine_name, pid, name, gpus, started_at,
                           last_seen_at, ended_at, aim, result) VALUES
             (4, 'ssh', 'lab', 41, 'train.py', '0', 1798362900000, 1798370000000,
              1798370000000, 'EMA', '72.9');",
    )
    .unwrap();
    let bench = Bench::new(&[
        ("a/One.md", "[[Two]] [[two]] [2](../Two.md) [[One]] [[Later]] ![[plot.png]] [[lost.pdf]]"),
        ("Two.md", "[[later]] [[idea:20261227-101502-123|x]] [[idea:20200101-000000-000|gone]]"),
        ("Three.md", "[[paper:10.1038/nature14539|a]] [[paper:arXiv:1505.1|b]] [[run:20261227-091500-000-41|72.9]] [web](https://a.b)"),
        ("Four.md", "`[[Two]]`"),
    ]);
    assert_eq!(
        lines(&bench, &conn),
        [
            "Three.md > paper:3",
            "Three.md > run:4",
            "Two.md > idea:7",
            "Two.md > missing:later",
            "a/One.md > Two.md",
            "a/One.md > missing:later",
        ]
    );
    let graph = graph(&conn, bench.notes.web()).unwrap();
    let names: Vec<_> = graph.nodes.iter().map(|n| n.name.as_str()).collect();
    let things = ["Deep learning", "EMA", "Pseudo labels", "later"];
    assert_eq!(names[..4], ["Four", "Three", "Two", "One"]);
    for thing in things {
        assert!(names.contains(&thing), "{thing}");
    }
    assert_eq!(names.len(), 8);
}

#[test]
fn a_citation_is_a_link_to_its_paper() {
    use crate::entity::note::LinkTarget;
    use crate::service::notes::refs::leads_to;
    let conn = open_in_memory();
    conn.execute_batch(
        "INSERT INTO papers (id, title, authors, year, created_at, updated_at) VALUES
             (3, 'Deep learning', 'Yann LeCun', 2015, '2026-12-01T00:00:00Z', 'u');",
    )
    .unwrap();
    let bench = Bench::new(&[
        (
            "One.md",
            "It was said [@lecun2015deep, p. 4] twice. @lecun2015deep [p. 5]",
        ),
        (
            "Two.md",
            "Ask @someone, or `[@lecun2015deep]`, a@lecun2015deep, @eq:limit",
        ),
    ]);
    assert_eq!(lines(&bench, &conn), ["One.md > paper:3"]);
    let leads = leads_to(&conn, &LinkTarget::Paper { id: 3 }).unwrap();
    let from = bench.notes.referring(leads);
    assert_eq!(from.len(), 1);
    let said = from[0].sentences[0].iter().map(|part| part.text.as_str());
    assert_eq!(
        said.collect::<String>(),
        "It was said [@lecun2015deep, p. 4] twice."
    );
}

#[test]
fn a_reference_leads_where_a_click_on_it_leads() {
    use crate::service::notes::refs::{follow, suggest};
    let conn = open_in_memory();
    conn.execute_batch(
        "INSERT INTO projects (id, name, created_at, updated_at) VALUES
             (1, 'Thesis on x', '2026-11-03T17:00:00.007+08:00', 'u');
         INSERT INTO papers (id, title, created_at, updated_at) VALUES
             (2, 'By hand x', '2026-12-02T00:00:00Z', 'u');
         INSERT INTO zotero_items (key, title, authors, year, venue, kind, arxiv_id, url, summary, added_at) VALUES
             ('ABCD2345', 'Attention x', '', 2017, '', 'misc', '1706.03762', '', '', 'a');",
    )
    .unwrap();
    for offered in suggest(&conn, "x").unwrap() {
        let bench = Bench::new(&[("n.md", &format!("[[{}]]", offered.insert))]);
        let graph = graph(&conn, bench.notes.web()).unwrap();
        let target = follow(&conn, &offered.insert).unwrap();
        assert_eq!(Some(&graph.nodes[1].target), target.as_ref());
    }
}

#[test]
fn without_a_folder_there_is_nothing() {
    let bench = Bench::closed(&[]);
    let graph = graph(&open_in_memory(), bench.notes.web()).unwrap();
    assert!(graph.nodes.is_empty() && graph.links.is_empty());
}

/// `cargo test --release graph_speed -- --ignored --nocapture`
#[test]
#[ignore = "a measurement"]
fn graph_speed() {
    let texts: Vec<_> = (0..2000)
        .map(|i| {
            let to = |k: usize| (i * k + 7) % 2000;
            let text = format!("[[n{}]] [[n{}]] [[n{}]]", to(3), to(11), to(17));
            (format!("f{}/n{i}.md", i % 20), text)
        })
        .collect();
    let files: Vec<_> = texts
        .iter()
        .map(|(p, t)| (p.as_str(), t.as_str()))
        .collect();
    let bench = Bench::new(&files);
    let started = Instant::now();
    let graph = graph(&open_in_memory(), bench.notes.web()).unwrap();
    println!(
        "2,000 notes, {} links: {:?}",
        graph.links.len(),
        started.elapsed()
    );
}
