//! Maps read from a small server that answers like OpenAlex, about made-up
//! papers. The answer to too many requests is a real one of 2026-12-27.

use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;

use serde_json::{json, Value};
use tauri::async_runtime::block_on;

use super::*;
use crate::db::open_in_memory;
use crate::entity::paper_map::MapPaper;
use crate::errors::AppError;

const TOO_MANY: &str = r#"{"error":"Rate limit exceeded","message":"Anonymous search is temporarily rate-limited while the search cluster is under elevated load. Please retry in 40s","retryAfter":40}"#;

/// The paper in the centre is W1. W2 and W3 share its references, W10 to
/// W12; W4 and W5 cite all three.
fn literature() -> Vec<Value> {
    let work = |n: i64, title: &str, year: i64, cited: i64, refs: &[i64]| {
        let refs: Vec<String> = refs
            .iter()
            .map(|r| format!("https://openalex.org/W{r}"))
            .collect();
        json!({
            "id": format!("https://openalex.org/W{n}"),
            "doi": format!("https://doi.org/10.1234/w{n}"),
            "title": title, "publication_year": year, "cited_by_count": cited,
            "referenced_works": refs,
            "authorships": [{ "author": { "display_name": format!("Ada Author{n}") } }],
            "primary_location": { "source": { "display_name": "Leaves" } },
            "locations": [],
            "abstract_inverted_index": { "Leaves": [0, 2], "are": [1] }
        })
    };
    vec![
        work(1, "How leaves open in the morning", 2020, 2, &[10, 11, 12]),
        work(2, "How leaves close in the evening", 2021, 2, &[10, 11, 12]),
        work(3, "Leaves of trees", 2019, 2, &[10, 11]),
        work(4, "A survey of leaves", 2024, 9, &[1, 2, 3]),
        work(5, "Another survey of leaves", 2025, 3, &[1, 2, 3]),
        work(10, "Stomata", 1990, 4, &[]),
        work(11, "Guard cells", 1991, 5, &[]),
        work(12, "Light", 1992, 6, &[]),
    ]
}

fn cites(work: &Value, ids: &str) -> bool {
    let refs = work["referenced_works"].as_array().unwrap();
    ids.split('|').any(|id| {
        refs.iter()
            .any(|r| r.as_str().unwrap().ends_with(&format!("/{id}")))
    })
}

fn answer(url: &reqwest::Url) -> (u16, String) {
    let works = literature();
    if let Some(name) = url.path().strip_prefix("/works/") {
        let found = works.iter().find(|w| {
            let doi = w["doi"]
                .as_str()
                .unwrap()
                .replace("https://doi.org/", "doi:");
            doi == name || w["id"].as_str().unwrap().ends_with(&format!("/{name}"))
        });
        return match found {
            Some(work) => (200, work.to_string()),
            None => (404, r#"{"error":"Not Found"}"#.into()),
        };
    }
    let filter = url.query_pairs().find(|(k, _)| k == "filter").unwrap().1;
    let (field, value) = filter.split_once(':').unwrap();
    let results: Vec<Value> = works
        .into_iter()
        .filter(|w| match field {
            "openalex_id" => value
                .split('|')
                .any(|id| w["id"].as_str().unwrap().ends_with(&format!("/{id}"))),
            "cites" => cites(w, value),
            "title.search" => w["title"].as_str().unwrap().contains("survey of leaves"),
            _ => panic!("unknown filter {field}"),
        })
        .collect();
    (200, json!({ "results": results }).to_string())
}

struct OpenAlex {
    base: String,
    asked: Arc<Mutex<Vec<String>>>,
    refusals: Arc<Mutex<Vec<u16>>>, // the next answers, last first,
}

impl OpenAlex {
    fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = Self {
            base: base.clone(),
            asked: Arc::default(),
            refusals: Arc::default(),
        };
        let (asked, refusals) = (server.asked.clone(), server.refusals.clone());
        thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut request = Vec::new();
                let mut byte = [0];
                while !request.ends_with(b"\r\n\r\n") && stream.read(&mut byte).unwrap_or(0) == 1 {
                    request.push(byte[0]);
                }
                let request = String::from_utf8(request).unwrap();
                let path = request.split(' ').nth(1).unwrap_or_default();
                let url = reqwest::Url::parse(&format!("{base}{path}")).unwrap();
                asked.lock().unwrap().push(path.to_string());
                let refusal = refusals.lock().unwrap().pop();
                let (status, body) = match refusal {
                    Some(status) => (status, TOO_MANY.to_string()),
                    None => answer(&url),
                };
                let reply = format!("HTTP/1.0 {status} X\r\n\r\n{body}");
                let _ = stream.write_all(reply.as_bytes());
            }
        });
        server
    }

    fn requests(&self) -> Vec<String> {
        std::mem::take(&mut *self.asked.lock().unwrap())
    }

    fn open(
        &self,
        db: &Mutex<Connection>,
        target: &PaperMapTarget,
        refresh: bool,
    ) -> AppResult<Option<PaperMap>> {
        block_on(open(|| lock(db), &self.base, target, refresh))
    }
}

fn lock(db: &Mutex<Connection>) -> MutexGuard<'_, Connection> {
    db.lock().unwrap()
}

fn by_doi(doi: &str) -> PaperMapTarget {
    PaperMapTarget {
        doi: Some(doi.into()),
        title: "How leaves open in the morning".into(),
        ..PaperMapTarget::default()
    }
}

fn ids<'a>(papers: impl IntoIterator<Item = &'a MapPaper>) -> Vec<&'a str> {
    papers.into_iter().map(|p| p.work_id.as_str()).collect()
}

#[test]
fn a_map_is_read_once_and_kept() {
    let (server, db) = (OpenAlex::start(), Mutex::new(open_in_memory()));
    let map = server
        .open(&db, &by_doi("10.1234/w1"), false)
        .unwrap()
        .unwrap();
    let content = &map.content;
    assert_eq!(content.centre.title, "How leaves open in the morning");
    assert_eq!(
        ids(content.near.iter().map(|n| &n.paper))[..2],
        ["W2", "W3"]
    );
    assert_eq!(content.near[0].closeness, 1.0);
    assert_eq!(content.near[0].paper.summary, "Leaves are Leaves");
    assert!(content
        .links
        .iter()
        .any(|l| (l.a.as_str(), l.b.as_str()) == ("W1", "W2")));

    // Only the DOI goes out, then ids OpenAlex answered with.
    let requests = server.requests();
    assert!(
        requests[0].starts_with("/works/doi:10.1234/w1?"),
        "{}",
        requests[0]
    );
    assert!(requests.len() <= 7);
    assert!(requests.iter().all(|r| !r.contains("morning")));

    let again = server
        .open(&db, &by_doi("10.1234/W1"), false)
        .unwrap()
        .unwrap();
    assert_eq!(again, map);
    assert_eq!(server.requests(), [""; 0]);
    server
        .open(&db, &by_doi("10.1234/w1"), true)
        .unwrap()
        .unwrap();
    assert!(!server.requests().is_empty());
}

#[test]
fn too_many_requests_say_when_to_come_back_and_leave_the_kept_map() {
    let (server, db) = (OpenAlex::start(), Mutex::new(open_in_memory()));
    server.open(&db, &by_doi("10.1234/w1"), false).unwrap();
    *server.refusals.lock().unwrap() = vec![429];

    let refused = server.open(&db, &by_doi("10.1234/w1"), true).unwrap_err();
    let AppError::Limited { retry_at } = refused else {
        panic!("{refused}")
    };
    let wait = retry_at - chrono::Utc::now().timestamp_millis();
    assert!((30_000..=40_000).contains(&wait), "{wait}");
    let kept = server.open(&db, &by_doi("10.1234/w1"), false).unwrap();
    assert!(kept.is_some());
}

#[test]
fn an_unknown_paper_is_found_by_title_and_remembered() {
    let (server, db) = (OpenAlex::start(), Mutex::new(open_in_memory()));
    let target = by_doi("10.1234/nobody");
    assert_eq!(server.open(&db, &target, false).unwrap(), None);
    let unnamed = PaperMapTarget {
        title: "Another survey, of leaves".into(),
        ..PaperMapTarget::default()
    };
    server.requests();
    assert_eq!(server.open(&db, &unnamed, false).unwrap(), None);
    assert_eq!(server.requests(), [""; 0]); // nothing to ask with yet

    let found = block_on(fetch::search(&server.base, &unnamed.title)).unwrap();
    assert_eq!(ids(&found), ["W5", "W4"]); // the same title first
    assert!(server.requests()[0].contains("Another+survey+of+leaves"));

    store::name(&lock(&db), &unnamed, "W5").unwrap();
    let map = server.open(&db, &unnamed, false).unwrap().unwrap();
    assert_eq!(map.content.centre.work_id, "W5");
}

#[test]
fn own_papers_are_marked_and_the_map_outlives_zotero() {
    let (server, db) = (OpenAlex::start(), Mutex::new(open_in_memory()));
    lock(&db)
        .execute_batch(
            "INSERT INTO zotero_items (key, title, authors, venue, kind, doi, url, summary, added_at)
                 VALUES ('KEYTWO11', 'x', '', '', 'article', '10.1234/W2', '', '', 'c'),
                        ('KEYTHREE', 'Leaves of trees', '', '', 'article', NULL, '', '', 'c');
             INSERT INTO papers (id, title, doi, notes, created_at, updated_at)
                 VALUES (7, 'x', '10.1234/w2', 'mine', 'c', 'u'),
                        (8, 'How leaves OPEN in the morning.', NULL, ' ', 'c', 'u');",
        )
        .unwrap();
    let map = server
        .open(&db, &by_doi("10.1234/w1"), false)
        .unwrap()
        .unwrap();
    let marks: Vec<_> = map
        .owned
        .iter()
        .map(|o| {
            (
                o.work_id.as_str(),
                o.paper_id,
                o.zotero_key.as_deref(),
                o.has_notes,
            )
        })
        .collect();
    // "Leaves of trees" is too short a title to go by.
    assert_eq!(
        marks,
        [
            ("W1", Some(8), None, false),
            ("W2", Some(7), Some("KEYTWO11"), true)
        ]
    );

    lock(&db)
        .execute_batch("DELETE FROM zotero_items; DELETE FROM papers;")
        .unwrap();
    let map = server
        .open(&db, &by_doi("10.1234/w1"), false)
        .unwrap()
        .unwrap();
    assert_eq!((map.owned.len(), map.content.near.is_empty()), (0, false));
}

#[test]
fn a_kept_map_that_cannot_be_read_is_read_again() {
    let (server, db) = (OpenAlex::start(), Mutex::new(open_in_memory()));
    server.open(&db, &by_doi("10.1234/w1"), false).unwrap();
    lock(&db)
        .execute("UPDATE paper_maps SET content = '{}'", [])
        .unwrap();
    server.requests();
    assert!(server
        .open(&db, &by_doi("10.1234/w1"), false)
        .unwrap()
        .is_some());
    assert!(!server.requests().is_empty());
}

#[test]
fn a_short_pause_of_the_service_goes_unnoticed_a_long_one_does_not() {
    let server = OpenAlex::start();
    let search = || block_on(fetch::search(&server.base, "survey of leaves"));
    *server.refusals.lock().unwrap() = vec![503];
    assert_eq!(search().unwrap().len(), 2);
    *server.refusals.lock().unwrap() = vec![503, 503];
    assert!(matches!(search(), Err(AppError::Limited { .. })));
}
