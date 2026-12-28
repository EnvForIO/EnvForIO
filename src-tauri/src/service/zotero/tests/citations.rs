//! Who cites whom, found in the texts during a sync.

use super::*;

/// An item with a PDF whose key is the item's with a P for its last letter.
fn with_pdf(key: &str, title: &str) -> Value {
    let mut item = entry(key, title, json!({}));
    let pdf = format!("http://localhost/api/users/1/items/{}P", &key[..7]);
    item["links"] = json!({ "attachment": { "href": pdf, "attachmentType": "application/pdf" } });
    item
}

fn citations(db: &Mutex<Connection>) -> Vec<(String, String)> {
    let db = db.lock().unwrap();
    let mut stmt = db
        .prepare("SELECT citing, cited FROM zotero_citations")
        .unwrap();
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
    rows.map(Result::unwrap).collect()
}

fn texts_read(zotero: &Zotero) -> usize {
    let asked = std::mem::take(&mut *zotero.asked.lock().unwrap());
    let texts = asked.iter().filter(|r| r.contains("/items/"));
    texts.filter(|r| r.contains("/fulltext")).count()
}

#[test]
fn a_sync_finds_who_cites_whom_and_reads_texts_only_when_they_changed() {
    let zotero = Zotero::start(vec![
        with_pdf("AAAA1111", "Counting tigers in the snow"),
        with_pdf("BBBB1111", "Camera traps for shy animals"),
        entry("CCCC1111", "Tigers: a history of stripes", json!({})),
    ]);
    zotero.change(|l| {
        l.texts = vec![
            // Its own title is no citation.
            (
                "AAAA111P",
                "Counting tigers in the snow. [1] Camera traps for\nshy animals.",
            ),
            ("BBBB111P", "Camera traps for shy animals"),
        ]
    });
    let db = database();
    zotero.refresh(&db);
    let pair = |a: &str, b: &str| (a.to_string(), b.to_string());
    assert_eq!(citations(&db), [pair("AAAA1111", "BBBB1111")]);
    assert_eq!(texts_read(&zotero), 2);

    zotero.refresh(&db);
    assert_eq!(texts_read(&zotero), 0);

    zotero.change(|l| {
        l.version += 1;
        l.items
            .push(with_pdf("DDDD1111", "Stripes and spots compared"));
        l.texts
            .push(("DDDD111P", "[7] Tigers: a history of stripes, 1999"));
    });
    zotero.refresh(&db);
    assert!(citations(&db).contains(&pair("DDDD1111", "CCCC1111")));

    mutation::disconnect(&mut db.lock().unwrap(), &zotero.disconnects).unwrap();
    assert_eq!(citations(&db), []);
}
