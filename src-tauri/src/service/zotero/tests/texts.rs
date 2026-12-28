//! Texts and highlights on their way into the index of sentences.

use super::*;
use crate::service::find::index::Marked;

fn with_pdf(key: &str, title: &str, doi: &str) -> Value {
    let mut item = entry(key, title, json!({ "DOI": doi }));
    let pdf = format!("http://localhost/api/users/1/items/{}P", &key[..7]);
    item["links"] = json!({ "attachment": { "href": pdf, "attachmentType": "application/pdf" } });
    item
}

fn highlight(key: &str, pdf: &str, by: Option<i64>) -> Value {
    json!({
        "key": key,
        "library": { "type": "user", "id": 42 },
        "meta": { "createdByUser": { "id": by } },
        "data": {
            "key": key, "itemType": "annotation", "parentItem": pdf,
            "annotationText": "small organs", "annotationComment": "",
            "annotationPosition": "{\"pageIndex\":0}", "dateAdded": "2026-11-12T08:00:00Z"
        }
    })
}

fn texts_read(zotero: &Zotero) -> usize {
    let asked = std::mem::take(&mut *zotero.asked.lock().unwrap());
    let texts = asked.iter().filter(|r| r.contains("/items/"));
    texts.filter(|r| r.contains("/fulltext")).count()
}

fn found(zotero: &Zotero, word: &str) -> usize {
    zotero.index.matching(word, 100).unwrap().0
}

#[test]
fn only_new_texts_are_read_and_those_gone_are_dropped() {
    let tigers = with_pdf("AAAA1111", "Tigers", "10.1000/a");
    let traps = with_pdf("BBBB1111", "Traps", "10.1000/b");
    let zotero = Zotero::start(vec![tigers.clone(), traps]);
    zotero.change(|l| {
        l.texts = vec![
            ("AAAA111P", "A tiger sleeps."),
            ("BBBB111P", "A trap waits."),
        ];
        // The same paper as the first, in a group.
        l.groups = vec![group(7, "Club", vec![tigers.clone()])];
        l.highlights = vec![highlight("HIGH1111", "AAAA111P", None)];
    });
    let db = database();
    zotero.refresh(&db);
    assert_eq!((found(&zotero, "tiger"), found(&zotero, "trap")), (1, 1));
    assert_eq!(texts_read(&zotero), 2);
    let marked = zotero.index.highlights().unwrap();
    let mine: Vec<(&str, bool)> = marked.iter().map(of).collect();
    // The group does not say who made it, so it is not said to be mine.
    assert_eq!(mine, [("AAAA1111", true), ("7/AAAA1111", false)]);

    zotero.refresh(&db);
    assert_eq!(texts_read(&zotero), 0);

    zotero.change(|l| {
        l.version += 1;
        l.groups[0].version += 1;
        l.items.pop();
        l.texts[0].1 = "A lion sleeps.\u{c}A tiger wakes.";
        l.text_version = 2;
        l.highlights.clear();
    });
    zotero.refresh(&db);
    assert_eq!(texts_read(&zotero), 1);
    assert_eq!(
        zotero.index.matching("wakes", 1).unwrap().1[0].page,
        Some(2)
    );
    assert_eq!((found(&zotero, "wakes"), found(&zotero, "trap")), (1, 0));
    assert_eq!(zotero.index.highlights().unwrap(), []);
}

fn of(mark: &Marked) -> (&str, bool) {
    (&mark.item_key, mark.is_mine)
}

#[test]
fn a_disconnect_meanwhile_leaves_nothing() {
    let zotero = Zotero::start(vec![with_pdf("AAAA1111", "Tigers", "")]);
    zotero.change(|l| l.texts = vec![("AAAA111P", "A tiger sleeps.")]);
    let db = database();
    zotero.refresh(&db);
    zotero.change(|l| l.text_version = 2);
    let disconnects = zotero.disconnects.clone();
    let state = {
        let count = || disconnects.fetch_add(1, Ordering::SeqCst);
        block_on(super::super::texts::update(
            || db.lock().unwrap(),
            &zotero.index,
            &zotero.base,
            "one",
            || disconnects.load(Ordering::SeqCst) == 0,
            |_| {
                count();
            },
        ))
    };
    assert!(!state.unwrap());
    assert_eq!(found(&zotero, "tiger"), 0);
}
