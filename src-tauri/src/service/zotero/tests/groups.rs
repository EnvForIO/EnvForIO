//! Group libraries, papers in several libraries, and files without details.

use super::*;
use crate::db::updated_from;
use crate::entity::note::LinkTarget;
use crate::entity::zotero::ZoteroItem;
use crate::service::notes::refs;

/// My Library with A and B, and two groups: Lab has A again (as a preprint,
/// known by both ids), and something else under the key of B.
fn with_groups() -> Zotero {
    let zotero = Zotero::start(vec![
        entry("AAAA1111", "A", json!({ "DOI": "10.1000/a" })),
        entry("BBBB1111", "B", json!({})),
    ]);
    let both = json!({ "DOI": "10.1000/A", "archiveID": "arXiv:2001.00001" });
    zotero.change(|l| {
        l.groups = vec![
            group(
                7,
                "Lab",
                vec![
                    entry("CCCC1111", "A too", both),
                    entry("BBBB1111", "Not B", json!({})),
                ],
            ),
            group(5, "Course", vec![entry("DDDD1111", "D", json!({}))]),
        ]
    });
    zotero
}

fn all(db: &Mutex<Connection>) -> Vec<ZoteroItem> {
    query::list(&db.lock().unwrap(), &LibraryFilter::default()).unwrap()
}

/// Of all libraries: name, count, whether the last sync could not read it.
fn libraries(db: &Mutex<Connection>) -> Vec<(String, i64, bool)> {
    let all = query::libraries(&db.lock().unwrap()).unwrap();
    all.into_iter()
        .map(|l| (l.name, l.item_count, l.is_behind))
        .collect()
}

fn library(name: &str, count: i64) -> (String, i64, bool) {
    (name.into(), count, false)
}

fn note(db: &Mutex<Connection>, id: i64) {
    let sql = "UPDATE papers SET notes = 'mine' WHERE id = ?1";
    db.lock().unwrap().execute(sql, [id]).unwrap();
}

#[test]
fn one_sync_reads_every_library_and_asks_each_what_changed() {
    let zotero = with_groups();
    let db = database();
    let status = zotero.refresh(&db);
    assert_eq!((status.item_count, status.groups_missing), (4, false)); // A once
    assert_eq!(status.changes.unwrap().added, 5);
    assert!(status.behind.is_empty());
    let expected = [library("", 2), library("Course", 1), library("Lab", 2)];
    assert_eq!(libraries(&db), expected);

    // The same key in two libraries is two papers.
    let title = |key: &str| query::get(&db.lock().unwrap(), key).unwrap().item.title;
    assert_eq!(
        (title("BBBB1111"), title("7/BBBB1111")),
        ("B".into(), "Not B".into())
    );
    // So are the collections, which have the same keys here.
    assert_eq!(titles(&db, "", Some("7/SUBB1111")).len(), 2);
    assert_eq!(titles(&db, "", Some("SUBB1111")).len(), 2);

    zotero.requests();
    zotero.refresh(&db);
    assert_eq!(zotero.requests(), 4); // three "nothing new" and the list
    zotero.change(|l| {
        l.groups[1].version = 4;
        l.groups[1].items.push(entry("EEEE1111", "E", json!({})));
    });
    let changes = zotero.refresh(&db).changes.unwrap();
    assert_eq!((changes.added, changes.updated, changes.removed), (1, 0, 0));
    assert_eq!(zotero.requests(), 5); // and the items of that one group
}

#[test]
fn a_paper_in_two_libraries_is_one_paper_here() {
    let zotero = with_groups();
    let db = database();
    let typed = paper(&db, "by its arXiv id", None, Some("2001.00001"));
    zotero.refresh(&db);
    // Only the copy has the arXiv id; the paper is My Library's all the same.
    assert_eq!(get(&db, typed).zotero_key.as_deref(), Some("AAAA1111"));
    let items = all(&db);
    let copy = items.iter().find(|i| i.key == "7/CCCC1111").unwrap();
    assert_eq!(copy.copy_of.as_deref(), Some("AAAA1111"));
    let same: Vec<_> = items.iter().filter(|i| i.paper_id == Some(typed)).collect();
    assert_eq!(same.len(), 2);
    let detail = query::get(&db.lock().unwrap(), "7/CCCC1111").unwrap();
    assert_eq!(detail.libraries, ["", "Lab"]);
    assert_eq!(detail.paper.unwrap().id, typed);

    // Kept from the group, it is made from My Library's too.
    let db = database();
    zotero.refresh(&db);
    let kept = mutation::keep(&mut db.lock().unwrap(), "7/CCCC1111").unwrap();
    assert_eq!(
        (kept.title.as_str(), kept.zotero_key.as_deref()),
        ("A", Some("AAAA1111"))
    );
    let doi = PaperRef::Arxiv("2001.00001".into());
    let found = mutation::keep_known(&mut db.lock().unwrap(), &doi).unwrap();
    assert_eq!(found.unwrap().id, kept.id);
}

#[test]
fn a_group_that_fails_keeps_its_copy_and_is_named() {
    let zotero = with_groups();
    let db = database();
    zotero.refresh(&db);
    zotero.change(|l| {
        (l.version, l.items) = (
            6,
            vec![entry("AAAA1111", "A2", json!({ "DOI": "10.1000/a" }))],
        );
        l.groups[0].fails = true;
        let mut new = group(9, "New", vec![]);
        new.fails = true;
        l.groups.push(new);
    });
    let status = zotero.refresh(&db);
    assert_eq!(status.state, ZoteroState::Ready);
    assert_eq!(status.behind, ["Lab", "New"]);
    assert_eq!(titles(&db, "A2", None), ["A2"]);
    let behind = |name: &str, count| (name.to_string(), count, true);
    let expected = [
        library("", 1),
        library("Course", 1),
        behind("Lab", 2),
        behind("New", 0),
    ];
    assert_eq!(libraries(&db), expected);

    zotero.change(|l| l.groups.iter_mut().for_each(|g| g.fails = false));
    assert!(zotero.refresh(&db).behind.is_empty());
}

#[test]
fn leaving_a_group_keeps_what_is_the_users() {
    let zotero = with_groups();
    let db = database();
    zotero.refresh(&db);
    let kept = mutation::keep(&mut db.lock().unwrap(), "5/DDDD1111")
        .unwrap()
        .id;
    note(&db, kept);
    let groups = zotero.library.lock().unwrap().groups.clone();
    zotero.change(|l| l.groups.truncate(1));
    let changes = zotero.refresh(&db).changes.unwrap();
    assert_eq!((changes.added, changes.removed), (0, 1));
    assert_eq!(libraries(&db), [library("", 2), library("Lab", 2)]);
    let paper = get(&db, kept);
    assert_eq!((paper.notes.as_str(), paper.zotero_key), ("mine", None));

    // Deleted and undone meanwhile, it still finds its item.
    let mut undo = UndoStack::default();
    let delete = |db: &Connection| papers::mutation::delete(db, kept);
    undo.remove(
        &mut db.lock().unwrap(),
        "Delete paper",
        "papers",
        kept,
        delete,
    )
    .unwrap();
    undo.undo(&mut db.lock().unwrap()).unwrap();
    zotero.change(|l| l.groups = groups);
    zotero.refresh(&db);
    assert_eq!(get(&db, kept).zotero_key.as_deref(), Some("5/DDDD1111"));
}

#[test]
fn the_update_keeps_papers_and_asks_for_one_sync() {
    let zotero = with_groups();
    let old = updated_from(
        25,
        "INSERT INTO zotero_items (key, title, authors, venue, kind, url, summary, added_at)
             VALUES ('BBBB1111', 'B', '', '', 'article', '', '', 'c');
         INSERT INTO zotero_collections (key, name) VALUES ('TOPP1111', 'Thesis');
         INSERT INTO zotero_item_collections VALUES ('TOPP1111', 'BBBB1111');
         INSERT INTO zotero_state (id, server_id, version, read_at) VALUES (1, 'one', 5, 'then');
         INSERT INTO papers (id, title, notes, zotero_key, created_at, updated_at)
             VALUES (1, 'B', 'mine', 'BBBB1111', 'c', 'u');",
    );
    let db = Mutex::new(old);
    let status = zotero.status(&db);
    assert_eq!((status.state, status.item_count), (ZoteroState::Ready, 1));
    assert_eq!(status.read_at.as_deref(), Some("then"));
    assert!(status.groups_missing && status.behind.is_empty());
    assert_eq!(libraries(&db), [library("", 1)]);
    assert_eq!(all(&db)[0].paper_id, Some(1));

    // Version 5 is what Zotero still has, but not all of it was read then.
    let status = zotero.refresh(&db);
    assert_eq!((status.item_count, status.groups_missing), (4, false));
    let paper = get(&db, 1);
    assert_eq!(
        (paper.notes.as_str(), paper.zotero_key.as_deref()),
        ("mine", Some("BBBB1111"))
    );
}

#[test]
fn files_without_details_count_as_in_zotero() {
    let file = |key: &str, title: &str| {
        json!({ "key": key, "data": { "itemType": "attachment", "linkMode": "imported_file",
            "contentType": "application/pdf", "title": title, "collections": ["TOPP1111"],
            "dateAdded": "2026-01-01T00:00:00Z" } })
    };
    let zotero = Zotero::start(vec![
        entry("AAAA1111", "Book", json!({ "collections": ["TOPP1111"] })),
        entry("BBBB1111", "Chapter", json!({})), // in the collection below
        file("FILE1111", "Murphy 2012.pdf"),
        file("FILE2222", "Scan.pdf"),
    ]);
    let db = database();
    zotero.refresh(&db);
    assert_eq!(libraries(&db), [library("", 4)]);
    let books = titles(&db, "", Some("TOPP1111"));
    assert_eq!(books, ["Book", "Murphy 2012", "Scan"]);
    let keys = ["AAAA1111", "FILE1111", "FILE2222"].map(String::from);
    let copied = bibtex::bibtex(&db.lock().unwrap(), &keys, &[]).unwrap();
    assert_eq!((copied.text.matches('@').count(), copied.left_out), (1, 2));
    let pdf = query::pdf_key(&db.lock().unwrap(), "FILE1111").unwrap();
    assert_eq!(pdf, "FILE1111");

    let kept = mutation::keep(&mut db.lock().unwrap(), "FILE1111").unwrap();
    assert_eq!(kept.title, "Murphy 2012");
    note(&db, kept.id);
    // Zotero found its details: the file is now the PDF of a new item.
    let mut found = entry("NEWW1111", "Machine Learning", json!({}));
    found["links"] = json!({ "attachment": { "attachmentType": "application/pdf",
        "href": "http://localhost:23119/api/users/0/items/FILE1111" } });
    zotero.change(|l| (l.version, l.items) = (6, vec![found]));
    zotero.refresh(&db);
    let paper = get(&db, kept.id);
    assert_eq!(
        (paper.title.as_str(), paper.notes.as_str()),
        ("Machine Learning", "mine")
    );
    assert_eq!(paper.zotero_key.as_deref(), Some("NEWW1111"));
}

#[test]
fn links_in_notes_lead_to_group_papers_also_after_they_are_copied() {
    let zotero = with_groups();
    let db = database();
    zotero.refresh(&db);
    let offered = |search: &str| {
        let found = refs::suggest(&db.lock().unwrap(), search).unwrap();
        found.into_iter().map(|s| s.insert).collect::<Vec<_>>()
    };
    let follow = |link: &str| refs::follow(&db.lock().unwrap(), link).unwrap().unwrap();
    let link = "paper:zotero:7/BBBB1111|M\u{fc}ller 2020, Not B";
    assert_eq!(offered("not b"), [link]);
    let item = LinkTarget::ZoteroItem {
        key: "7/BBBB1111".into(),
    };
    assert_eq!(follow(link), item);
    assert_eq!(offered("2020, a").len(), 1); // once, though two libraries have it

    let id = mutation::keep(&mut db.lock().unwrap(), "7/BBBB1111")
        .unwrap()
        .id;
    assert_eq!(follow(link), LinkTarget::Paper { id });
    assert_eq!(offered("not b"), [link]);
    // A link by a copy's key leads to the one paper, too.
    let id = mutation::keep(&mut db.lock().unwrap(), "AAAA1111")
        .unwrap()
        .id;
    assert_eq!(follow("paper:zotero:7/CCCC1111"), LinkTarget::Paper { id });
}
