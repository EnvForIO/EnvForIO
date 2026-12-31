//! Reading a library from a small server that answers like Zotero 10.
//! All papers are made up. Groups and files without details are in `groups`.

mod citations;
mod groups;
mod texts;

use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::atomic::AtomicU64;
use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::{json, Value};
use tauri::async_runtime::block_on;

use super::*;
use crate::db::open_in_memory;
use crate::domain::paper_ref::{PaperMeta, PaperRef};
use crate::entity::paper::{Paper, PaperRelation, ReadingStatus};
use crate::entity::zotero::{LibraryChanges, LibraryFilter};
use crate::service::undo::UndoStack;
use crate::service::{ideas, papers};

/// What the fake Zotero has right now.
#[derive(Clone)]
struct Library {
    server_id: &'static str,
    version: i64,
    items: Vec<Value>,
    raw: Option<String>, // sent instead, whatever is asked
    groups: Vec<Group>,
    texts: Vec<(&'static str, &'static str)>, // of attachments
    text_version: i64,
    highlights: Vec<Value>,
}

#[derive(Clone)]
struct Group {
    id: i64,
    name: &'static str,
    version: i64,
    items: Vec<Value>,
    fails: bool,
}

fn group(id: i64, name: &'static str, items: Vec<Value>) -> Group {
    Group {
        id,
        name,
        version: 3,
        items,
        fails: false,
    }
}

/// Something that happens once, while Zotero is being asked.
type During = Box<dyn FnOnce() + Send>;

struct Zotero {
    base: String,
    library: Arc<Mutex<Library>>,
    asked: Arc<Mutex<Vec<String>>>, // the requests, in small letters
    during: Arc<Mutex<Option<During>>>,
    disconnects: Arc<AtomicU64>,
    index: Index,
}

fn answer(library: &Library, request: &str) -> String {
    if let Some(raw) = &library.raw {
        return raw.clone();
    }
    let of_group = library
        .groups
        .iter()
        .find(|g| request.contains(&format!("/api/groups/{}/", g.id)));
    let (version, items) = match of_group {
        Some(g) if g.fails => {
            let head = "X-Zotero-Version: 10.0.11\r\nZotero-Server-ID: one";
            return format!("HTTP/1.0 500 Internal Server Error\r\n{head}\r\n\r\n");
        }
        Some(g) => (g.version, &g.items),
        None => (library.version, &library.items),
    };
    let mut head = format!(
        "X-Zotero-Version: 10.0.11\r\nZotero-API-Version: 3\r\nZotero-Server-ID: {}\r\n",
        library.server_id
    );
    if request.contains("/groups ") {
        // As in 10.0.11: this list has no version.
        let entry = |g: &Group| json!({ "id": g.id, "data": { "id": g.id, "name": g.name } });
        let groups: Vec<Value> = library.groups.iter().map(entry).collect();
        return format!("HTTP/1.0 200 OK\r\n{head}\r\n{}", Value::Array(groups));
    }
    head += &format!("Last-Modified-Version: {version}\r\n");
    let known: Option<i64> = request
        .lines()
        .find_map(|l| l.strip_prefix("if-modified-since-version: "))
        .map(|v| v.trim().parse().unwrap());
    if known.is_some_and(|k| k != 0 && version <= k) {
        return format!("HTTP/1.0 304 Not Modified\r\n{head}Content-Length: 0\r\n\r\n");
    }
    if request.contains("/fulltext") {
        // Each item is its own attachment here, see `with_text`.
        let texts = &library.texts;
        let body = match request.split("/items/").nth(1) {
            None => json!(texts
                .iter()
                .map(|(k, _)| (k.to_string(), json!(library.text_version)))
                .collect::<serde_json::Map<_, _>>()),
            Some(rest) => {
                let text = texts
                    .iter()
                    .find(|(k, _)| rest.starts_with(&k.to_lowercase()));
                let text = text.map(|t| t.1).unwrap_or_default();
                json!({ "content": text, "indexedPages": text.split('\u{c}').count() })
            }
        };
        return format!("HTTP/1.0 200 OK\r\n{head}\r\n{body}");
    }
    let body = if request.contains("itemtype=annotation") {
        Value::Array(library.highlights.clone())
    } else if request.contains("/items/top") {
        Value::Array(items.clone())
    } else {
        json!([
            { "key": "TOPP1111", "data": { "name": "Thesis", "parentCollection": false } },
            { "key": "SUBB1111", "data": { "name": "Ch. 1", "parentCollection": "TOPP1111" } }
        ])
    };
    format!("HTTP/1.0 200 OK\r\n{head}\r\n{body}")
}

impl Zotero {
    fn start(items: Vec<Value>) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let zotero = Self {
            base: format!("http://{}", listener.local_addr().unwrap()),
            library: Arc::new(Mutex::new(Library {
                server_id: "one",
                version: 5,
                items,
                raw: None,
                groups: Vec::new(),
                texts: Vec::new(),
                text_version: 1,
                highlights: Vec::new(),
            })),
            asked: Arc::default(),
            during: Arc::default(),
            disconnects: Arc::default(),
            index: Index::in_memory(),
        };
        let (library, asked) = (zotero.library.clone(), zotero.asked.clone());
        let during = zotero.during.clone();
        thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut request = Vec::new();
                let mut byte = [0];
                while !request.ends_with(b"\r\n\r\n") && stream.read(&mut byte).unwrap_or(0) == 1 {
                    request.push(byte[0]);
                }
                let request = String::from_utf8(request).unwrap().to_lowercase();
                let now = during.lock().unwrap().take();
                if let Some(during) = now {
                    during();
                }
                let reply = answer(&library.lock().unwrap(), &request);
                asked.lock().unwrap().push(request);
                let _ = stream.write_all(reply.as_bytes());
            }
        });
        zotero
    }

    fn change(&self, change: impl FnOnce(&mut Library)) {
        change(&mut self.library.lock().unwrap());
    }

    fn refresh(&self, db: &Mutex<Connection>) -> ZoteroStatus {
        block_on(refresh(
            || db.lock().unwrap(),
            &self.disconnects,
            &self.base,
            &self.index,
            |_| {},
        ))
        .unwrap()
    }

    fn status(&self, db: &Mutex<Connection>) -> ZoteroStatus {
        status(&db.lock().unwrap()).unwrap()
    }

    /// Runs `what` during the next request. It takes the database's lock, so
    /// the refresh must not be holding it.
    fn during(&self, what: impl FnOnce() + Send + 'static) {
        *self.during.lock().unwrap() = Some(Box::new(what));
    }

    /// Since the last call, without those for texts and highlights: those
    /// are counted in `texts`.
    fn requests(&self) -> usize {
        let asked = std::mem::take(&mut *self.asked.lock().unwrap());
        let is_text = |r: &&String| r.contains("/fulltext") || r.contains("annotation");
        asked.iter().filter(|r| !is_text(r)).count()
    }
}

fn entry(key: &str, title: &str, ids: Value) -> Value {
    let mut data = json!({ "itemType": "journalArticle", "title": title, "date": "2020",
        "creators": [{ "creatorType": "author", "firstName": "Ada", "lastName": "Müller" }],
        "publicationTitle": "Leaves", "dateAdded": "2026-01-01T00:00:00Z", "collections": ["SUBB1111"] });
    for (field, value) in ids.as_object().unwrap() {
        data[field] = value.clone();
    }
    json!({ "key": key, "links": {}, "meta": {}, "data": data })
}

fn database() -> Mutex<Connection> {
    Mutex::new(open_in_memory())
}

fn paper(db: &Mutex<Connection>, title: &str, doi: Option<&str>, arxiv: Option<&str>) -> i64 {
    let meta = PaperMeta {
        title: title.into(),
        doi: doi.map(str::to_string),
        arxiv_id: arxiv.map(str::to_string),
        ..PaperMeta::default()
    };
    papers::mutation::insert(&db.lock().unwrap(), &meta)
        .unwrap()
        .id
}

fn get(db: &Mutex<Connection>, id: i64) -> Paper {
    papers::query::get(&db.lock().unwrap(), id).unwrap()
}

fn titles(db: &Mutex<Connection>, search: &str, collection: Option<&str>) -> Vec<String> {
    let filter = LibraryFilter {
        search: Some(search.into()),
        collection: collection.map(str::to_string),
        include_below: false,
    };
    let items = query::list(&db.lock().unwrap(), &filter).unwrap();
    items.into_iter().map(|i| i.title).collect()
}

#[test]
fn the_first_reading_connects_and_the_next_asks_only_what_changed() {
    let zotero = Zotero::start(vec![
        entry("AAAA1111", "Roots", json!({})),
        entry("BBBB1111", "Stems", json!({ "collections": ["GONE1111"] })),
        json!({ "key": "NOTE1111", "data": { "itemType": "note" } }),
    ]);
    let db = database();
    assert_eq!(zotero.status(&db).state, ZoteroState::NotConnected);
    assert_eq!(zotero.requests(), 0); // not asked before the user connects

    let status = zotero.refresh(&db);
    assert_eq!((status.state, status.item_count), (ZoteroState::Ready, 2));
    assert!(status.read_at.is_some());
    for request in zotero.asked.lock().unwrap().iter() {
        assert!(request.starts_with("get /api/users/0/"), "{request}");
        assert!(request.contains("user-agent: envforio/"), "{request}");
        assert!(!request.contains("origin:"), "{request}");
    }
    assert_eq!(zotero.requests(), 3); // collections, items, the list of groups
    assert_eq!(titles(&db, "MÜLLER 2020", None), ["Roots", "Stems"]);
    assert_eq!(titles(&db, "stem", None), ["Stems"]);
    assert_eq!(titles(&db, "", Some("SUBB1111")), ["Roots"]);
    // As in Zotero: only what is directly in a collection, unless asked for.
    assert_eq!(titles(&db, "", Some("TOPP1111")), [""; 0]);
    let below = LibraryFilter {
        collection: Some("TOPP1111".into()),
        include_below: true,
        ..LibraryFilter::default()
    };
    let below = query::list(&db.lock().unwrap(), &below).unwrap();
    assert_eq!(below[0].title, "Roots");
    let counts = |below| {
        let collections = query::collections(&db.lock().unwrap(), below).unwrap();
        let counts = collections.into_iter().map(|c| (c.name, c.item_count));
        counts.collect::<Vec<_>>()
    };
    assert_eq!(counts(false), [("Ch. 1".into(), 1), ("Thesis".into(), 0)]);
    assert_eq!(counts(true), [("Ch. 1".into(), 1), ("Thesis".into(), 1)]);
    assert_eq!(
        query::get(&db.lock().unwrap(), "AAAA1111")
            .unwrap()
            .collections,
        ["Ch. 1"]
    );

    // Unchanged there, but a paper added here in the meantime is still matched.
    let id = paper(&db, "Roots", None, None);
    db.lock()
        .unwrap()
        .execute(
            "UPDATE papers SET zotero_key = 'AAAA1111' WHERE id = ?1",
            [id],
        )
        .unwrap();
    assert_eq!(zotero.refresh(&db).state, ZoteroState::Ready);
    assert_eq!(zotero.requests(), 2);
    assert_eq!(get(&db, id).venue, "Leaves");
    assert_eq!(zotero.status(&db).state, ZoteroState::Ready);
}

#[test]
fn another_database_or_an_older_state_is_read_whole() {
    let zotero = Zotero::start(vec![entry("AAAA1111", "Old", json!({}))]);
    let db = database();
    zotero.refresh(&db);
    zotero
        .change(|l| (l.server_id, l.items) = ("two", vec![entry("BBBB1111", "Other", json!({}))]));
    zotero.refresh(&db);
    assert_eq!(titles(&db, "", None), ["Other"]);
    zotero.change(|l| (l.version, l.items) = (3, vec![entry("CCCC1111", "Back", json!({}))]));
    zotero.refresh(&db);
    assert_eq!(titles(&db, "", None), ["Back"]);
    zotero.requests();
    zotero.refresh(&db);
    assert_eq!(zotero.requests(), 2); // and is the known state from then on
}

#[test]
fn every_failure_is_told_apart_and_keeps_the_last_reading() {
    let zotero = Zotero::start(vec![entry("AAAA1111", "Kept", json!({}))]);
    let db = database();
    let first = zotero.refresh(&db);
    let mark = "X-Zotero-Version: 10.0.11\r\n";
    let ids = "Zotero-Server-ID: one\r\nLast-Modified-Version: 9\r\n";
    for (raw, state) in [
        (
            format!("HTTP/1.0 403 Forbidden\r\n{mark}\r\noff"),
            ZoteroState::SwitchedOff,
        ),
        (
            "HTTP/1.0 403 Forbidden\r\n\r\n".into(),
            ZoteroState::Unexpected,
        ),
        (
            "HTTP/1.0 200 OK\r\n\r\n<html>".into(),
            ZoteroState::Unexpected,
        ),
        ("SSH-2.0-OpenSSH_9.6\r\n".into(), ZoteroState::Unexpected),
        (
            format!("HTTP/1.0 200 OK\r\n{mark}\r\n[]"),
            ZoteroState::TooOld,
        ),
        (
            format!("HTTP/1.0 404 Not Found\r\n{mark}\r\n"),
            ZoteroState::TooOld,
        ),
    ] {
        zotero.change(|l| l.raw = Some(raw.clone()));
        let status = zotero.refresh(&db);
        assert_eq!(
            (status.state, &status.read_at),
            (state, &first.read_at),
            "{raw}"
        );
        // The same when connecting: then nothing is connected.
        assert_eq!(zotero.refresh(&database()).read_at, None, "{raw}");
    }
    // Cut off, with and without a length to notice it by; and other JSON.
    for body in [
        "Content-Length: 900\r\n\r\n[{",
        "\r\n[{\"key\": \"AAA",
        "\r\n{}",
        "\r\n[{}]",
    ] {
        zotero.change(|l| l.raw = Some(format!("HTTP/1.0 200 OK\r\n{mark}{ids}{body}")));
        assert_eq!(zotero.refresh(&db).state, ZoteroState::Unexpected, "{body}");
    }
    let closed = TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap();
    let base = format!("http://{closed}");
    let status = block_on(refresh(
        || db.lock().unwrap(),
        &AtomicU64::new(0),
        &base,
        &Index::in_memory(),
        |_| {},
    ))
    .unwrap();
    assert_eq!(
        (status.state, status.read_at),
        (ZoteroState::Unreachable, first.read_at)
    );
    assert_eq!(titles(&db, "", None), ["Kept"]);
}

#[test]
fn matched_papers_take_details_and_keep_what_is_the_users() {
    let zotero = Zotero::start(vec![
        entry(
            "AAAA1111",
            "From Zotero",
            json!({ "DOI": "10.1000/A", "archiveID": "arXiv:2001.00001" }),
        ),
        entry("BBBB1111", "Its double", json!({ "DOI": "10.1000/a" })),
    ]);
    let db = database();
    let by_doi = paper(&db, "typed", Some("10.1000/a"), None);
    let other = paper(&db, "by hand", None, None);
    let idea = ideas::mutation::create(&mut db.lock().unwrap(), "idea")
        .unwrap()
        .id;
    papers::mutation::link(
        &db.lock().unwrap(),
        idea,
        by_doi,
        PaperRelation::Baseline,
        "why",
    )
    .unwrap();
    db.lock()
        .unwrap()
        .execute(
            "UPDATE papers SET notes = 'mine', status = 'Read' WHERE id = ?1",
            [by_doi],
        )
        .unwrap();

    zotero.refresh(&db);
    let matched = get(&db, by_doi);
    assert_eq!(matched.zotero_key.as_deref(), Some("AAAA1111"));
    assert_eq!(
        (matched.title.as_str(), matched.year),
        ("From Zotero", Some(2020))
    );
    assert_eq!(
        (matched.notes.as_str(), matched.status),
        ("mine", Some(ReadingStatus::Read))
    );
    let attached = papers::query::idea_papers(&db.lock().unwrap(), idea).unwrap();
    assert_eq!(
        (attached[0].relation, attached[0].note.as_str()),
        (PaperRelation::Baseline, "why")
    );
    // The other one stays as it is; both of Zotero's items show the paper.
    assert_eq!(get(&db, other).zotero_key, None);
    let all = query::list(&db.lock().unwrap(), &LibraryFilter::default()).unwrap();
    assert!(all.iter().all(|i| i.paper_id == Some(by_doi)));

    // Merged in Zotero, then deleted: the paper moves over, then stays.
    zotero.change(|l| (l.version, _) = (6, l.items.remove(0)));
    zotero.refresh(&db);
    assert_eq!(get(&db, by_doi).zotero_key.as_deref(), Some("BBBB1111"));
    zotero.change(|l| (l.version, _) = (7, l.items.clear()));
    zotero.refresh(&db);
    let left = get(&db, by_doi);
    assert_eq!(
        (left.zotero_key, left.idea_count, left.notes.as_str()),
        (None, 1, "mine")
    );
}

#[test]
fn an_item_becomes_a_paper_once() {
    let zotero = Zotero::start(vec![
        entry("AAAA1111", "", json!({})),
        entry("BBBB1111", "Twice", json!({ "DOI": "10.1000/a" })),
        entry("CCCC1111", "Twice too", json!({ "DOI": "10.1000/a" })),
    ]);
    let db = database();
    zotero.refresh(&db);
    let keep = |key: &str| mutation::keep(&mut db.lock().unwrap(), key);
    let untitled = keep("AAAA1111").unwrap();
    assert_eq!(
        (untitled.title.as_str(), untitled.kind.as_str()),
        ("Untitled", "article")
    );
    assert_eq!(keep("AAAA1111").unwrap(), untitled);
    let twice = keep("BBBB1111").unwrap();
    assert_eq!(keep("CCCC1111").unwrap(), twice); // one paper, still the first item
    assert_eq!(twice.zotero_key.as_deref(), Some("BBBB1111"));
    assert!(keep("ZZZZ1111").is_err());
    assert_eq!(papers::query::counts(&db.lock().unwrap()).unwrap().all, 2);
}

#[test]
fn disconnecting_drops_the_copy_and_reconnecting_finds_the_papers() {
    let zotero = Zotero::start(vec![entry("AAAA1111", "No DOI", json!({}))]);
    let db = database();
    zotero.refresh(&db);
    let id = mutation::keep(&mut db.lock().unwrap(), "AAAA1111")
        .unwrap()
        .id;
    let before = query::reading(&db.lock().unwrap()).unwrap();
    mutation::disconnect(&mut db.lock().unwrap(), &zotero.disconnects).unwrap();
    let status = zotero.status(&db);
    assert_eq!(
        (status.state, status.read_at, status.item_count),
        (ZoteroState::NotConnected, None, 0)
    );
    assert_eq!(get(&db, id).zotero_key, None);

    // An answer that was still on its way does not connect again.
    mutation::store(
        &mut db.lock().unwrap(),
        before.as_ref(),
        &fetch::Answer {
            server_id: "one".into(),
            libraries: Vec::new(),
            has_groups: true,
        },
        "now",
    )
    .unwrap();
    assert_eq!(query::reading(&db.lock().unwrap()).unwrap(), None);

    zotero.refresh(&db);
    assert_eq!(get(&db, id).zotero_key.as_deref(), Some("AAAA1111"));
}

#[test]
fn undo_brings_a_matched_paper_back_even_if_another_took_its_item() {
    let zotero = Zotero::start(vec![entry(
        "AAAA1111",
        "Both",
        json!({ "DOI": "10.1000/a", "archiveID": "arXiv:2001.00001" }),
    )]);
    let db = database();
    let by_doi = paper(&db, "x", Some("10.1000/a"), None);
    let by_arxiv = paper(&db, "y", None, Some("2001.00001"));
    zotero.refresh(&db);
    let sql = "UPDATE papers SET notes = 'mine' WHERE id = ?1";
    db.lock().unwrap().execute(sql, [by_doi]).unwrap();
    let mut undo = UndoStack::default();
    undo.remove(
        &mut db.lock().unwrap(),
        "Delete paper",
        "papers",
        by_doi,
        |db| papers::mutation::delete(db, by_doi),
    )
    .unwrap();
    zotero.refresh(&db);
    let taken = (Some("AAAA1111".to_string()), Some("10.1000/a".to_string()));
    let other = get(&db, by_arxiv);
    assert_eq!((other.zotero_key, other.doi), taken);

    undo.undo(&mut db.lock().unwrap()).unwrap();
    // The notes are what counts: they come back, what is taken stays taken.
    let back = get(&db, by_doi);
    assert_eq!(back.notes, "mine");
    assert_eq!((back.zotero_key, back.doi), (None, None));
    let other = get(&db, by_arxiv);
    assert_eq!((other.zotero_key, other.doi), taken);

    zotero.refresh(&db); // and the next reading changes neither
    assert_eq!(get(&db, by_doi).notes, "mine");
    assert_eq!(get(&db, by_arxiv).zotero_key.as_deref(), Some("AAAA1111"));
}

#[test]
fn a_preprint_that_is_published_changes_whole() {
    let preprint = json!({ "itemType": "preprint", "repository": "arXiv", "publicationTitle": "",
        "archiveID": "arXiv:2001.00001", "url": "http://arxiv.org/abs/2001.00001",
        "abstractNote": "First." });
    let zotero = Zotero::start(vec![entry("AAAA1111", "Early", preprint)]);
    let db = database();
    zotero.refresh(&db);
    let kept = mutation::keep(&mut db.lock().unwrap(), "AAAA1111").unwrap();
    assert_eq!((kept.kind.as_str(), kept.venue.as_str()), ("misc", "arXiv"));
    db.lock()
        .unwrap()
        .execute("UPDATE papers SET notes = 'mine', status = 'Read'", [])
        .unwrap();

    let published = json!({ "DOI": "10.1000/new", "url": "https://example.org/new",
        "abstractNote": "Final." });
    zotero.change(|l| (l.version, l.items) = (6, vec![entry("AAAA1111", "Final", published)]));
    zotero.refresh(&db);
    let paper = get(&db, kept.id);
    assert_eq!(
        (
            paper.title.as_str(),
            paper.venue.as_str(),
            paper.kind.as_str()
        ),
        ("Final", "Leaves", "article")
    );
    assert_eq!(
        (
            paper.doi.as_deref(),
            paper.url.as_str(),
            paper.summary.as_str()
        ),
        (Some("10.1000/new"), "https://example.org/new", "Final.")
    );
    assert_eq!(paper.arxiv_id.as_deref(), Some("2001.00001")); // gone there, not here
    assert_eq!(
        (paper.notes.as_str(), paper.status),
        ("mine", Some(ReadingStatus::Read))
    );
    assert_eq!(paper.created_at, kept.created_at);

    // Emptied in Zotero: nothing here is erased.
    let bare = json!({ "key": "AAAA1111", "data": { "itemType": "journalArticle" } });
    zotero.change(|l| (l.version, l.items) = (7, vec![bare]));
    zotero.refresh(&db);
    assert_eq!(get(&db, kept.id), paper);
}

#[test]
fn an_identifier_of_another_paper_leaves_all_details_alone() {
    let ids = json!({ "DOI": "10.1000/a", "archiveID": "arXiv:2001.00001" });
    let zotero = Zotero::start(vec![entry("AAAA1111", "From Zotero", ids)]);
    let db = database();
    let by_doi = paper(&db, "typed", Some("10.1000/a"), None);
    let by_arxiv = paper(&db, "preprint", None, Some("2001.00001"));
    let before = (get(&db, by_doi), get(&db, by_arxiv));
    assert_eq!(zotero.refresh(&db).state, ZoteroState::Ready);
    let matched = get(&db, by_doi);
    assert_eq!(matched.zotero_key.as_deref(), Some("AAAA1111"));
    assert_eq!(
        Paper {
            zotero_key: None,
            ..matched
        },
        before.0
    );
    assert_eq!(get(&db, by_arxiv), before.1);

    // Two items that get the same new DOI at once: one paper has it.
    let zotero = Zotero::start(vec![
        entry("AAAA1111", "One", json!({})),
        entry("BBBB1111", "Two", json!({})),
    ]);
    let db = database();
    zotero.refresh(&db);
    for key in ["AAAA1111", "BBBB1111"] {
        mutation::keep(&mut db.lock().unwrap(), key).unwrap();
    }
    zotero.change(|l| {
        l.version = 6;
        for item in &mut l.items {
            item["data"]["DOI"] = json!("10.1000/same");
        }
    });
    assert_eq!(zotero.refresh(&db).state, ZoteroState::Ready);
    let dois: i64 = db
        .lock()
        .unwrap()
        .query_row("SELECT count(doi) FROM papers", [], |r| r.get(0))
        .unwrap();
    assert_eq!(dois, 1);
}

#[test]
fn a_disconnect_during_a_reading_wins() {
    let zotero = Zotero::start(vec![entry("AAAA1111", "A", json!({}))]);
    let db = Arc::new(database());
    let disconnect = || {
        let (db, disconnects) = (db.clone(), zotero.disconnects.clone());
        zotero.during(move || mutation::disconnect(&mut db.lock().unwrap(), &disconnects).unwrap());
    };
    let not_connected = |status: ZoteroStatus| {
        assert_eq!(
            (status.state, status.read_at),
            (ZoteroState::NotConnected, None)
        );
        assert_eq!(status.item_count, 0);
    };
    disconnect(); // during the very first one
    not_connected(zotero.refresh(&db));
    zotero.refresh(&db);
    disconnect();
    not_connected(zotero.refresh(&db));
    // Also when that reading fails.
    zotero.refresh(&db);
    zotero.change(|l| l.raw = Some("HTTP/1.0 200 OK\r\n\r\n".into()));
    disconnect();
    not_connected(zotero.refresh(&db));
}

#[test]
fn a_newer_answer_is_not_dropped_for_another_refresh() {
    let zotero = Zotero::start(vec![entry("AAAA1111", "Old", json!({}))]);
    let db = Arc::new(database());
    zotero.refresh(&db);
    for (version, title, meanwhile) in [
        (6, "New", "UPDATE zotero_state SET read_at = 'later'"),
        (9, "Newest", "UPDATE zotero_libraries SET version = 8"),
    ] {
        zotero.change(|l| {
            (l.version, l.items) = (version, vec![entry("AAAA1111", title, json!({}))])
        });
        let other = db.clone();
        zotero.during(move || {
            other.lock().unwrap().execute(meanwhile, []).unwrap();
        });
        assert_eq!(zotero.refresh(&db).state, ZoteroState::Ready);
        assert_eq!(titles(&db, "", None), [title]);
    }
}

#[test]
fn control_characters_do_not_stop_a_reading() {
    let zotero = Zotero::start(vec![entry(
        "AAAA1111",
        "\0Roots\u{7}",
        json!({ "DOI": "10.1000/a", "abstractNote": "One.\nTwo\0." }),
    )]);
    let db = database();
    let id = paper(&db, "typed", Some("10.1000/a"), None);
    assert_eq!(zotero.refresh(&db).state, ZoteroState::Ready);
    assert_eq!(get(&db, id).title, "Roots");
    let item = query::get(&db.lock().unwrap(), "AAAA1111").unwrap();
    assert_eq!(item.summary, "One.\nTwo.");
}

#[test]
fn nothing_but_a_refresh_asks_zotero() {
    let zotero = Zotero::start(vec![entry("AAAA1111", "A", json!({ "DOI": "10.1000/a" }))]);
    let db = database();
    zotero.refresh(&db);
    assert_eq!(zotero.requests(), 3);

    // What the app does on its own or for any other click. None of it is even
    // given Zotero's address.
    let mut db = db.lock().unwrap();
    status(&db).unwrap();
    query::list(&db, &LibraryFilter::default()).unwrap();
    query::collections(&db, false).unwrap();
    query::libraries(&db).unwrap();
    query::get(&db, "AAAA1111").unwrap();
    query::pdf_key(&db, "AAAA1111").unwrap_err(); // it has none
    bibtex::bibtex(&db, &["AAAA1111".into()], &[]).unwrap();
    let paper = mutation::keep(&mut db, "AAAA1111").unwrap();
    let idea = ideas::mutation::create(&mut db, "idea").unwrap().id;
    papers::mutation::link(&db, idea, paper.id, PaperRelation::Baseline, "").unwrap();
    mutation::disconnect(&mut db, &zotero.disconnects).unwrap();
    status(&db).unwrap();
    assert_eq!(zotero.requests(), 0);
}

/// `refresh` has one caller, the command: no timer, no start-up code. The
/// next one to add such a thing should meet this test first.
#[test]
fn only_the_command_refreshes() {
    fn calls(dir: &std::path::Path, found: &mut Vec<String>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                calls(&path, found);
            } else if !path.ends_with("tests.rs") {
                let text = std::fs::read_to_string(&path).unwrap_or_default();
                let name = path.file_name().unwrap().to_string_lossy().into_owned();
                let n = text.matches("zotero::refresh(").count()
                    + text.matches("refresh_zotero(").count();
                found.extend(std::iter::repeat_n(name, n));
            }
        }
    }
    let mut found = Vec::new();
    calls(
        &std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src"),
        &mut found,
    );
    assert_eq!(found, ["zotero.rs", "zotero.rs"]); // the command and its one line
}

#[test]
fn a_sync_says_what_it_changed() {
    let zotero = Zotero::start(vec![
        entry("AAAA1111", "Same", json!({})),
        entry("BBBB1111", "Moved", json!({})),
        entry("CCCC1111", "Deleted", json!({})),
        entry("DDDD1111", "Misspeled", json!({})),
    ]);
    let db = database();
    let changes = |added, updated, removed| {
        Some(LibraryChanges {
            added,
            updated,
            removed,
        })
    };
    assert_eq!(zotero.refresh(&db).changes, changes(4, 0, 0));
    assert_eq!(zotero.refresh(&db).changes, changes(0, 0, 0));
    zotero.change(|l| {
        l.version = 6;
        l.items = vec![
            entry("AAAA1111", "Same", json!({})),
            entry("BBBB1111", "Moved", json!({ "collections": ["TOPP1111"] })),
            entry("DDDD1111", "Misspelled", json!({})),
            entry("EEEE1111", "New", json!({})),
        ];
    });
    assert_eq!(zotero.refresh(&db).changes, changes(1, 2, 1));
    zotero.change(|l| l.raw = Some("HTTP/1.0 200 OK\r\n\r\n".into()));
    assert_eq!(zotero.refresh(&db).changes, None);
    assert_eq!(zotero.status(&db).changes, None);
}

#[test]
fn bibtex_keeps_citation_keys_and_never_repeats_one() {
    let zotero = Zotero::start(vec![
        entry(
            "AAAA1111",
            "Roots",
            json!({ "citationKey": "mullerRoots20" }),
        ),
        entry("BBBB1111", "Stems", json!({})),
        entry("CCCC1111", "Stems", json!({})),
    ]);
    let db = database();
    zotero.refresh(&db);
    let here = paper(&db, "Stems", None, None);
    let kept = mutation::keep(&mut db.lock().unwrap(), "AAAA1111").unwrap();
    let db = db.lock().unwrap();
    let one = papers::query::bibtex(&db, kept.id).unwrap();
    assert!(one.starts_with("@article{mullerRoots20,\n"), "{one}");
    let keys = ["AAAA1111", "BBBB1111", "CCCC1111"].map(String::from);
    let all = bibtex::bibtex(&db, &keys, &[here]).unwrap().text;
    let starts: Vec<&str> = all.lines().filter(|l| l.starts_with('@')).collect();
    assert_eq!(
        starts,
        [
            "@article{mullerRoots20,",
            "@article{muller2020stems,",
            "@article{muller2020stems-2,",
            "@misc{stems,"
        ]
    );
}

#[test]
fn after_the_update_an_unchanged_library_is_read_once_more() {
    let who = json!([{ "creatorType": "author", "name": "World Health Organization" }]);
    let ids = json!({ "creators": who, "citationKey": "who20" });
    let zotero = Zotero::start(vec![entry("AAAA1111", "Report", ids)]);
    let db = database();
    zotero.refresh(&db);
    let count = |sql: &str| -> i64 {
        let db = db.lock().unwrap();
        db.query_row(sql, [], |r| r.get(0)).unwrap()
    };
    let named = "SELECT count(*) FROM zotero_items WHERE whole_names = 'World Health Organization'";
    let keys = "SELECT count(*) FROM citation_keys";
    assert_eq!((count(named), count(keys)), (1, 1));
    // As the update from 39 leaves it.
    let old = "UPDATE zotero_items SET whole_names = ''; UPDATE zotero_libraries SET version = 0;";
    db.lock().unwrap().execute_batch(old).unwrap();
    zotero.refresh(&db);
    assert_eq!((count(named), count(keys)), (1, 1));
    // A sync that fails, or that finds nothing any more, keeps the keys.
    zotero.change(|l| l.raw = Some("HTTP/1.0 500 Internal Server Error\r\n\r\n".into()));
    zotero.refresh(&db);
    assert_eq!(count(keys), 1);
    zotero.change(|l| (l.raw, l.version, l.items) = (None, 9, Vec::new()));
    zotero.refresh(&db);
    assert_eq!(
        (count("SELECT count(*) FROM zotero_items"), count(keys)),
        (0, 1)
    );
}

#[test]
fn a_pasted_doi_is_first_looked_for_in_the_library() {
    let zotero = Zotero::start(vec![entry("AAAA1111", "A", json!({ "DOI": "10.1000/a" }))]);
    let db = database();
    zotero.refresh(&db);
    let find = |doi: &str| {
        let found = PaperRef::Doi(doi.into());
        mutation::keep_known(&mut db.lock().unwrap(), &found).unwrap()
    };
    assert_eq!(find("10.1000/b"), None);
    let paper = find("10.1000/a").unwrap();
    assert_eq!(paper.zotero_key.as_deref(), Some("AAAA1111"));
}
