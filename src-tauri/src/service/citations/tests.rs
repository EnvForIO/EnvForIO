//! Which paper a key means, and that it goes on meaning it. All papers are
//! made up.

use rusqlite::{params, Connection};

use super::*;
use crate::db::{open_in_memory, updated_from};
use crate::entity::citation::Citation;
use crate::entity::note::LinkTarget;
use crate::service::undo::UndoStack;
use crate::service::zotero::mutation::disconnect;
use crate::service::{notes::refs, papers, zotero};

struct Item<'a> {
    key: &'a str,
    library: i64,
    title: &'a str,
    author: &'a str,
    doi: Option<&'a str>,
    cite: Option<&'a str>,
}

const ITEM: Item = Item {
    key: "AAAA1111",
    library: 0,
    title: "Silence as a signal",
    author: "Maya Rivera",
    doi: None,
    cite: None,
};

/// As after a sync that read these items and nothing else.
fn sync(conn: &Connection, items: &[Item]) {
    conn.execute_batch(
        "DELETE FROM zotero_items;
         INSERT OR IGNORE INTO zotero_state (id, server_id, read_at) VALUES (1, 'one', 'r');
         INSERT OR IGNORE INTO zotero_libraries (id, name, position, version) VALUES
             (0, '', 0, 1), (7, 'Group', 1, 1);",
    )
    .unwrap();
    for (n, i) in items.iter().enumerate() {
        conn.execute(
            "INSERT INTO zotero_items (key, library, title, authors, year, venue, kind, doi, url,
                                       summary, citation_key, added_at, work)
             VALUES (?1, ?2, ?3, ?4, 2025, 'JAIR', 'article', ?5, '', '', ?6, ?7,
                     coalesce((SELECT key FROM zotero_items WHERE doi = ?5), ?1))",
            params![
                i.key,
                i.library,
                i.title,
                i.author,
                i.doi,
                i.cite,
                format!("a{n:05}")
            ],
        )
        .unwrap();
    }
    remember(conn).unwrap();
}

fn library(conn: &Connection) -> Library {
    Library::load(conn).unwrap()
}

fn read(conn: &Connection, key: &str) -> Citation {
    library(conn).citation(key)
}

/// The reference of the paper a key means.
fn leads(conn: &Connection, key: &str) -> Option<String> {
    read(conn, key).paper.map(|p| p.reference)
}

/// Puts it into a note with the key it is offered with.
fn cite(conn: &Connection, search: &str) -> String {
    let hits = library(conn).suggest(search, &[]);
    assert_eq!(hits.total, 1, "{search}");
    let key = hits.papers[0].key.clone();
    keep(conn, &library(conn), std::slice::from_ref(&key)).unwrap();
    key
}

fn rows(conn: &Connection) -> i64 {
    let sql = "SELECT count(*) FROM citation_keys";
    conn.query_row(sql, [], |r| r.get(0)).unwrap()
}

#[test]
fn a_made_key_stays_when_the_name_is_corrected() {
    let conn = open_in_memory();
    sync(&conn, &[ITEM]);
    let key = cite(&conn, "silence");
    assert_eq!(key, "rivera2025silence");
    let corrected = Item {
        author: "Maya Riviera",
        title: "On silence",
        ..ITEM
    };
    sync(&conn, &[corrected]);
    assert_eq!(leads(&conn, &key).unwrap(), "paper:zotero:AAAA1111");
    assert_eq!(library(&conn).suggest("riviera", &[]).papers[0].key, key);
    // And no other paper gets it, not even one that differs in case only.
    let other = Item {
        key: "BBBB1111",
        doi: Some("10.1/other"),
        ..ITEM
    };
    sync(&conn, &[ITEM, other]);
    let keys = library(&conn).suggest("silence", &[]).papers;
    assert_eq!(keys[1].key, "rivera2025silence-2");
}

#[test]
fn showing_and_searching_write_nothing() {
    let conn = open_in_memory();
    sync(&conn, &[ITEM]);
    library(&conn).suggest("", &[]);
    read(&conn, "rivera2025silence");
    let list = bibliography(&conn, &["rivera2025silence".into(), "gone".into()]).unwrap();
    assert!(list.bibtex.starts_with("@article{rivera2025silence,\n"));
    assert_eq!(
        (list.found.len(), list.missing),
        (1, vec!["gone".to_string()])
    );
    assert_eq!(rows(&conn), 0);
    // A copy is another matter: the key goes out into the world.
    zotero::bibtex::bibtex(&conn, &["AAAA1111".into()], &[]).unwrap();
    assert_eq!(rows(&conn), 1);
}

#[test]
fn an_old_key_of_zotero_still_finds_its_paper() {
    let conn = open_in_memory();
    let with = |cite| Item {
        cite: Some(cite),
        ..ITEM
    };
    sync(&conn, &[with("riveraSilence25")]);
    assert_eq!(cite(&conn, "silence"), "riveraSilence25");
    sync(&conn, &[with("rivera_silence_2025")]);
    let old = read(&conn, "riveraSilence25");
    assert_eq!(old.paper.unwrap().key, "rivera_silence_2025");
    assert!(!old.is_unsure);
    // The file has the entry under the key that the text has.
    let list = bibliography(&conn, &["riveraSilence25".into()]).unwrap();
    assert!(list.bibtex.starts_with("@article{riveraSilence25,\n"));
}

#[test]
fn a_key_of_two_papers_is_unsure_until_someone_chooses() {
    let conn = open_in_memory();
    let mine = Item {
        cite: Some("li2025"),
        ..ITEM
    };
    let theirs = || Item {
        key: "7/BBBB1111",
        library: 7,
        title: "Gates",
        cite: Some("li2025"),
        ..ITEM
    };
    // My Library first, however they come.
    sync(&conn, &[theirs(), mine]);
    for _ in 0..3 {
        let found = read(&conn, "li2025");
        assert!(found.is_unsure);
        assert_eq!(found.paper.unwrap().title, "Silence as a signal");
        assert_eq!(found.others.len(), 1);
    }
    // Each has a key of its own to choose, so one note says nothing of others.
    let other = read(&conn, "li2025").others.remove(0);
    keep_given(&conn, &library(&conn), &other.key, &other.reference).unwrap();
    assert_eq!(other.key, "li2025-2");
    assert_eq!(read(&conn, "li2025-2").paper.unwrap().title, "Gates");
    assert!(read(&conn, "li2025").is_unsure);
    // The first one has the key itself: choosing it settles the matter.
    let first = read(&conn, "li2025").paper.unwrap();
    keep_given(&conn, &library(&conn), "li2025", &first.reference).unwrap();
    assert!(!read(&conn, "li2025").is_unsure);
    keep_given(&conn, &library(&conn), "li2025", &other.reference).unwrap_err();
}

#[test]
fn a_key_that_went_to_another_paper_is_unsure() {
    let conn = open_in_memory();
    let of = |key, title, cite| Item {
        key,
        title,
        cite: Some(cite),
        ..ITEM
    };
    sync(
        &conn,
        &[
            of("AAAA1111", "One", "li2025"),
            of("BBBB1111", "Two", "li2025a"),
        ],
    );
    sync(
        &conn,
        &[
            of("AAAA1111", "One", "li2025b"),
            of("BBBB1111", "Two", "li2025"),
        ],
    );
    let found = read(&conn, "li2025");
    assert_eq!(found.paper.unwrap().title, "Two"); // as in Zotero now
    assert_eq!(found.others[0].title, "One");
}

#[test]
fn copies_in_two_libraries_are_one_paper() {
    let conn = open_in_memory();
    let copy = |key, library, cite| Item {
        key,
        library,
        doi: Some("10.1/x"),
        cite: Some(cite),
        ..ITEM
    };
    sync(
        &conn,
        &[copy("AAAA1111", 0, "mine"), copy("7/BBBB1111", 7, "theirs")],
    );
    let hits = library(&conn).suggest("silence", &[]);
    assert_eq!((hits.total, hits.papers[0].key.as_str()), (1, "mine"));
    assert_eq!(leads(&conn, "theirs"), leads(&conn, "mine"));
    assert!(!read(&conn, "theirs").is_unsure);
}

#[test]
fn a_made_key_never_differs_in_case_only() {
    let conn = open_in_memory();
    let theirs = Item {
        cite: Some("Rivera2025Silence"),
        ..ITEM
    };
    let without = Item {
        key: "BBBB1111",
        ..ITEM
    };
    sync(&conn, &[theirs, without]);
    let keys = library(&conn).suggest("silence", &[]).papers;
    let keys: Vec<_> = keys.iter().map(|p| p.key.as_str()).collect();
    assert_eq!(keys, ["Rivera2025Silence", "rivera2025silence-2"]);
    assert_eq!(leads(&conn, "rivera2025silence"), None);
}

#[test]
fn added_again_without_an_identifier_it_is_another_paper() {
    let conn = open_in_memory();
    sync(&conn, &[ITEM]);
    let key = cite(&conn, "silence");
    let again = Item {
        key: "CCCC1111",
        ..ITEM
    };
    sync(&conn, &[again]);
    let found = read(&conn, &key);
    assert_eq!((found.paper, found.was_known), (None, true));
    assert_eq!(cite(&conn, "silence"), "rivera2025silence-2");

    // With one it is the same.
    let with = |key| Item {
        key,
        doi: Some("10.1/x"),
        title: "Gates",
        ..ITEM
    };
    sync(&conn, &[with("DDDD1111")]);
    let key = cite(&conn, "gates");
    sync(&conn, &[with("EEEE1111")]);
    assert_eq!(leads(&conn, &key).unwrap(), "paper:10.1/x");
}

#[test]
fn an_empty_sync_and_a_disconnect_keep_the_rows() {
    let mut conn = open_in_memory();
    let items = || {
        let with = Item {
            key: "BBBB1111",
            title: "Gates",
            cite: Some("gates25"),
            ..ITEM
        };
        [ITEM, with]
    };
    sync(&conn, &items());
    let key = cite(&conn, "silence");
    assert_eq!(rows(&conn), 2);
    sync(&conn, &[]);
    assert_eq!(rows(&conn), 2);
    disconnect(&mut conn, &Default::default()).unwrap();
    assert_eq!(rows(&conn), 2);
    assert_eq!(leads(&conn, &key), None);
    sync(&conn, &items());
    assert_eq!(rows(&conn), 2);
    assert!(leads(&conn, &key).is_some() && leads(&conn, "gates25").is_some());
}

#[test]
fn a_paper_here_keeps_its_key_when_zotero_gets_it() {
    let mut conn = open_in_memory();
    conn.execute_batch(
        "INSERT INTO papers (id, title, authors, year, doi, created_at, updated_at) VALUES
             (1, 'Silence as a signal', 'Maya Rivera', 2025, '10.1/x', '2026-12-01T00:00:00Z', 'u');",
    )
    .unwrap();
    let key = cite(&conn, "silence");
    let in_zotero = Item {
        doi: Some("10.1/x"),
        cite: Some("riveraSilence25"),
        ..ITEM
    };
    sync(&conn, &[in_zotero]);
    let hits = library(&conn).suggest("silence", &[]);
    assert_eq!(
        (hits.total, hits.papers[0].key.as_str()),
        (1, "riveraSilence25")
    );
    assert_eq!(leads(&conn, &key), Some("paper:10.1/x".into()));

    // Undo knows nothing of keys: the paper comes back to its own.
    conn.execute_batch("DELETE FROM zotero_items; UPDATE papers SET doi = NULL")
        .unwrap();
    let before = rows(&conn);
    let mut stack = UndoStack::default();
    let delete = |db: &Connection| papers::mutation::delete(db, 1);
    stack
        .remove(&mut conn, "Delete paper", "papers", 1, delete)
        .unwrap();
    assert_eq!((leads(&conn, &key), rows(&conn)), (None, before));
    stack.undo(&mut conn).unwrap();
    assert_eq!((leads(&conn, &key).is_some(), rows(&conn)), (true, before));
}

#[test]
fn a_citation_is_a_link_to_the_paper() {
    let conn = open_in_memory();
    sync(&conn, &[ITEM]);
    let target = LinkTarget::ZoteroItem {
        key: "AAAA1111".into(),
    };
    let leads = refs::leads_to(&conn, &target).unwrap();
    assert!(leads("cite:rivera2025silence"));
    assert!(!leads("cite:rivera"));
}

#[test]
fn the_search_knows_names_years_keys_and_chinese() {
    let conn = open_in_memory();
    let chinese = Item {
        key: "BBBB1111",
        title: "多智能体协作",
        author: "晓明 陈\nJörg Müller",
        cite: Some("chen25"),
        ..ITEM
    };
    sync(&conn, &[ITEM, chinese]);
    let find = |search: &str| -> Vec<String> {
        let hits = library(&conn).suggest(search, &[]).papers;
        hits.into_iter().map(|p| p.key).collect()
    };
    for search in ["智能体", "陈晓明", "陈", "muller 2025", "CHEN25"] {
        assert_eq!(find(search), ["chen25"], "{search}");
    }
    assert_eq!(find("rivera 2025 sig"), ["rivera2025silence"]);
    assert!(find("rivera 2024").is_empty());
    // What the note cites already comes first.
    let used = library(&conn).suggest("", &["chen25".into()]);
    assert_eq!(used.papers[0].key, "chen25");
}

#[test]
fn the_update_knows_the_keys_zotero_had() {
    let conn = updated_from(
        39,
        "INSERT INTO zotero_items (key, title, authors, year, venue, kind, doi, url, summary,
                                   citation_key, added_at, work)
             VALUES ('AAAA1111', 'Roots', 'A B', 2020, '', 'misc', '10.1/r', '', '', 'roots20', 'a', 'AAAA1111'),
                    ('BBBB1111', 'Stems', 'A B', 2020, '', 'misc', NULL, '', '', NULL, 'b', 'BBBB1111');
         INSERT INTO zotero_libraries (id, name, position, version) VALUES (0, '', 0, 9);
         INSERT INTO papers (id, title, notes, zotero_key, created_at, updated_at)
             VALUES (1, 'Roots', 'mine', 'AAAA1111', 'c', 'u');",
    );
    assert_eq!(rows(&conn), 1);
    assert_eq!(leads(&conn, "roots20").unwrap(), "paper:zotero:AAAA1111");
    let notes: String = conn
        .query_row("SELECT notes FROM papers", [], |r| r.get(0))
        .unwrap();
    assert_eq!(notes, "mine");
    // The next sync reads all once more, for the names of organisations.
    let sql = "SELECT version FROM zotero_libraries";
    let version: i64 = conn.query_row(sql, [], |r| r.get(0)).unwrap();
    assert_eq!(version, 0);
}

#[test]
fn an_organisation_has_no_family_name() {
    let conn = open_in_memory();
    let who = "World Health Organization";
    sync(
        &conn,
        &[Item {
            author: who,
            title: "Report",
            ..ITEM
        }],
    );
    conn.execute("UPDATE zotero_items SET whole_names = authors", [])
        .unwrap();
    let hits = library(&conn).suggest("world", &[]).papers;
    assert_eq!(hits[0].key, "worldhealthorganization2025report");
    assert_eq!(hits[0].whole_names, [who]);
    let list = bibliography(&conn, &[hits[0].key.clone()]).unwrap();
    assert!(list
        .bibtex
        .contains("author = {{World Health Organization}}"));
    let links = refs::suggest(&conn, "world").unwrap();
    assert_eq!(links[0].label, "World Health Organization 2025, Report");
}

/// Run with `--ignored --nocapture`.
#[test]
#[ignore = "a measurement"]
fn how_long_twenty_thousand_papers_take() {
    let conn = open_in_memory();
    conn.execute_batch(
        "WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 20000)
         INSERT INTO zotero_items (key, title, authors, year, venue, kind, url, summary, added_at, work)
         SELECT printf('K%07d', i), 'A study of number ' || i || ' in many words that go on',
                'Ann Author' || (i % 900) || char(10) || 'Jörg Müller', 1990 + i % 35, 'JAIR',
                'article', '', '', printf('a%07d', i), printf('K%07d', i) FROM n;",
    )
    .unwrap();
    let time = |what: &str, work: &mut dyn FnMut()| {
        let start = std::time::Instant::now();
        work();
        println!("{what}: {:?}", start.elapsed());
    };
    let cache = Cache::default();
    time("first read", &mut || drop(cache.get(&conn).unwrap()));
    let library = cache.get(&conn).unwrap();
    time("first search", &mut || {
        drop(library.suggest("author7", &[]))
    });
    time("next search", &mut || {
        drop(library.suggest("author77 study", &[]))
    });
    time("without a word", &mut || drop(library.suggest("", &[])));
    let keys: Vec<String> = (0..300).map(|i| library.cited(i).key).collect();
    time("300 keys", &mut || {
        for key in &keys {
            library.citation(key).paper.unwrap();
        }
    });
    time("their BibTeX", &mut || {
        drop(bibliography(&conn, &keys).unwrap())
    });
    time("a sync", &mut || {
        conn.execute("UPDATE zotero_items SET citation_key = key", [])
            .unwrap();
        remember(&conn).unwrap();
    });
}
