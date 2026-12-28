use rusqlite::params;

use super::*;
use crate::db::open_in_memory;

/// A and B are about antennas and A cites B; C is about bread. B is also in
/// group 7. The user added a paper on antennas by hand. The rest is about
/// something else each.
fn library() -> Connection {
    let conn = open_in_memory();
    conn.execute_batch(
        "INSERT INTO zotero_state (id, server_id, read_at, texts) VALUES (1, 'one', 'now', 'x');
         INSERT INTO zotero_citations VALUES ('A', '7/B'), ('A', 'gone');",
    )
    .unwrap();
    for (key, title, work, library) in [
        ("A", "Movable antenna arrays", "A", 0),
        ("B", "Capacity of antenna arrays", "B", 0),
        ("7/B", "Capacity of antenna arrays", "B", 7),
        ("C", "On sourdough", "C", 0),
        ("D", "Snow leopards", "D", 0),
        ("E", "Roman roads", "E", 0),
        ("F", "Quiet volcanoes", "F", 0),
    ] {
        conn.execute(
            "INSERT INTO zotero_items (key, title, authors, venue, kind, url, summary, added_at,
                                       work, library)
             VALUES (?1, ?2, 'Ada Lovelace', '', 'misc', '', '', 'now', ?3, ?4)",
            params![key, title, work, library],
        )
        .unwrap();
    }
    conn.execute(
        "INSERT INTO papers (title, authors, venue, kind, url, summary, notes, created_at, updated_at)
         VALUES ('Antenna arrays that move', '', '', 'misc', '', '', 'read twice', 'now', 'now')",
        [],
    )
    .unwrap();
    conn
}

fn ids(map: &LibraryMap) -> Vec<&str> {
    map.papers.iter().map(|p| p.id.as_str()).collect()
}

#[test]
fn a_folder_shows_its_papers_under_the_names_of_the_list() {
    let papers = Papers::read(&library()).unwrap();
    let map = papers.map(&LibraryMapRequest {
        keys: ["A", "7/B", "C", "gone"].map(String::from).to_vec(),
        paper_ids: vec![1],
    });
    assert_eq!(map.papers.len(), 4);
    assert_eq!(ids(&map).last(), Some(&"C")); // tied to none
    assert!(map
        .links
        .iter()
        .any(|l| l.cites && l.a == "A" && l.b == "7/B"));
    assert!(map.links.iter().any(|l| !l.cites && l.b == "paper-1"));
    let of = |id: &str| map.papers.iter().find(|p| p.id == id).unwrap();
    assert_eq!((of("7/B").cited_here, of("A").cited_here), (1, 0));
    assert_eq!((of("paper-1").has_notes, of("A").has_notes), (true, false));
}

#[test]
fn a_large_folder_shows_the_papers_with_the_most_ties() {
    let conn = library();
    for i in 0..700 {
        conn.execute(
            "INSERT INTO zotero_items (key, title, authors, venue, kind, url, summary, added_at,
                                       work, library)
             VALUES (?1, ?1, '', '', 'misc', '', '', 'now', ?1, 0)",
            params![format!("alone{i}")],
        )
        .unwrap();
    }
    let keys = (0..700).map(|i| format!("alone{i}"));
    let map = Papers::read(&conn).unwrap().map(&LibraryMapRequest {
        keys: keys.chain(["A".into(), "B".into()]).collect(),
        paper_ids: vec![],
    });
    assert_eq!((map.total, map.papers.len()), (702, MOST));
    assert_eq!(ids(&map)[..2], ["A", "B"]);
    assert_eq!(map.links.len(), 1);
}

#[test]
fn around_a_paper_are_only_those_tied_to_it() {
    let papers = Papers::read(&library()).unwrap();
    let map = papers.around(&MapTarget::Item("7/B".into())).unwrap();
    assert_eq!(map.centre.as_deref(), Some("B"));
    assert_eq!(ids(&map), ["B", "A", "paper-1"]);
    let alone = papers.around(&MapTarget::Item("C".into())).unwrap();
    assert_eq!(ids(&alone), ["C"]);
    assert_eq!(papers.around(&MapTarget::Paper(9)), None);
}

#[test]
fn citations_nobody_looked_for_are_not_none() {
    let has = |conn: &Connection| {
        let papers = Papers::read(conn).unwrap();
        papers.has_citations
    };
    assert!(!has(&open_in_memory())); // no Zotero
    let conn = library();
    assert!(has(&conn));
    conn.execute("UPDATE zotero_state SET texts = NULL", [])
        .unwrap();
    assert!(!has(&conn));
}
