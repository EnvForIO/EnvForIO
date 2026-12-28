//! Searching everything at once, on made-up papers.

use std::sync::Mutex;

use super::index::{Index, Marked};
use super::*;
use crate::db::open_in_memory;
use crate::domain::find::pdf::pieces;

const PAGE: &str = "Large structures reach the confidence soon. A single confidence threshold \
    removes nearly every pixel of small organs in the first epochs. The student then learns \
    to call them background.\u{c}We leave the threshold of small organs to others.\n\
    References\n[1] A. Lin. A threshold for small organs. 2019.";

fn mark(key: &str, library: i64, text: &str, comment: &str) -> Marked {
    let group = if library == 0 { "" } else { "7/" };
    Marked {
        key: key.into(),
        library,
        pdf_key: format!("{group}PDFA1111"),
        item_key: format!("{group}ITEMA111"),
        text: text.into(),
        comment: comment.into(),
        page_label: "1203".into(),
        page: Some(1),
        at: "2026-11-12T08:00:00Z".into(),
        is_mine: library == 0,
    }
}

/// One paper, in My Library and in group 7, used by one idea.
fn library() -> (Mutex<Connection>, Index) {
    let conn = open_in_memory();
    conn.execute_batch(
        "INSERT INTO zotero_libraries (id, name, position, version) VALUES (0, '', 0, 1),
             (7, 'Reading club', 1, 1);
         INSERT INTO zotero_items (key, title, authors, year, venue, kind, url, summary, added_at,
                                   work, library, pdf_key)
             VALUES ('ITEMA111', 'Class thresholds', 'Mia Lindqvist', 2024, '', 'misc', '', '',
                     'now', 'ITEMA111', 0, 'PDFA1111'),
                    ('7/ITEMA111', 'Class thresholds', 'Mia Lindqvist', 2024, '', 'misc', '', '',
                     'now', 'ITEMA111', 7, '7/PDFA1111');
         INSERT INTO papers (id, title, zotero_key, notes, created_at, updated_at)
             VALUES (1, 'Class thresholds', 'ITEMA111',
                     'The threshold is the same for all organs, so the small ones get few labels.',
                     'c', 'u');
         INSERT INTO ideas (id, title, description, sort_order, created_at, updated_at)
             VALUES (3, 'Entropy weights', 'Each class keeps its own threshold.', 0, 'c', 'u');
         INSERT INTO idea_papers (idea_id, paper_id, note) VALUES (3, 1, '');
         INSERT INTO jobs (id, machine_kind, machine_name, pid, name, gpus, started_at,
                           last_seen_at, ended_at, aim, result)
             VALUES (5, 'Ssh', 'lab', 1, 'train.py', '0', 0, 1000, 1000,
                     'Per-class threshold', 'Small organs gain most with this threshold.');",
    )
    .unwrap();
    let index = Index::in_memory();
    index.use_for("one").unwrap();
    index
        .put("PDFA1111", "ITEMA111", 1, &pieces(PAGE, Some(2)))
        .unwrap();
    (Mutex::new(conn), index)
}

fn look(library: &(Mutex<Connection>, Index), typed: &str) -> FoundSentences {
    find(|| library.0.lock().unwrap(), &library.1, None, typed, 9).unwrap()
}

fn text(found: &FoundSentence) -> String {
    found.sentence.iter().map(|p| p.text.as_str()).collect()
}

#[test]
fn finds_what_was_marked_written_and_read() {
    let library = library();
    let marked = "single confidence threshold removes nearly every pixel of small organs";
    let mine = mark("HIGHA111", 0, marked, "Same as in our seed 2");
    library.1.put_highlights(0, 1, &[mine]).unwrap();
    library
        .1
        .put_highlights(7, 1, &[mark("HIGHB111", 7, marked, "")])
        .unwrap();

    let found = look(&library, "threshold small organs");
    let [highlight] = &found.highlighted.best[..] else {
        panic!("{:?}", found.highlighted);
    };
    assert_eq!(text(highlight), marked);
    assert_eq!(
        highlight.before,
        "Large structures reach the confidence soon. A"
    );
    assert!(highlight
        .after
        .starts_with("in the first epochs. The student"));
    assert_eq!(highlight.comment, "Same as in our seed 2");
    assert_eq!(highlight.title, "Class thresholds");
    assert_eq!(highlight.ideas[0].title, "Entropy weights");
    assert_eq!(highlight.page_label.as_deref(), Some("1203"));

    let kinds: Vec<_> = found.wrote.best.iter().map(|f| f.kind).collect();
    assert_eq!(kinds.len(), 2);
    assert!(kinds.contains(&SentenceKind::Run) && kinds.contains(&SentenceKind::ReadingNotes));

    // The highlighted sentence is not there again, and the title in the list
    // of references comes last.
    assert_eq!(found.papers.total, 2);
    let [own, cited] = &found.papers.best[..] else {
        panic!("{:?}", found.papers);
    };
    assert!(!own.is_reference && cited.is_reference);
    let page = |f: &FoundSentence| match f.place {
        SentencePlace::Pdf { page, .. } => page,
        _ => None,
    };
    assert_eq!(page(own), Some(2));

    let comment = look(&library, "seed 2");
    assert_eq!(comment.wrote.best[0].kind, SentenceKind::Comment);
    assert_eq!(comment.highlighted.total, 0);
}

#[test]
fn a_highlight_of_somebody_is_not_mine() {
    let library = library();
    let theirs = mark("HIGHB111", 7, "nearly every pixel", "");
    library.1.put_highlights(7, 1, &[theirs]).unwrap();
    let found = look(&library, "every pixel");
    assert_eq!(found.highlighted.total, 0);
    assert_eq!(found.papers.best[0].library, "Reading club");
}

#[test]
fn asks_for_less_only_when_nothing_has_all() {
    let library = library();
    let found = look(&library, "thresh small orga");
    assert_eq!(found.papers.total + found.wrote.total, 0); // two begun words
    let found = look(&library, "threshold small orga");
    assert!(found.papers.total > 0 && !found.but_one);
    let found = look(&library, "threshold hurts small organs");
    assert!(found.papers.total > 0 && found.but_one);
    assert_eq!(look(&library, "th").papers.total, 0);
    assert_eq!(look(&library, "zebras").papers.total, 0);
}

#[test]
fn a_paper_that_is_gone_is_not_found() {
    let library = library();
    let gone = "DELETE FROM zotero_items";
    library.0.lock().unwrap().execute(gone, []).unwrap();
    assert_eq!(look(&library, "background").papers, FoundGroup::default());
}

/// Run by hand: cargo test --release speed_of_sentences -- --ignored --nocapture
/// As many characters as 772 papers have, of words as common as in English.
#[test]
#[ignore]
fn speed_of_sentences() {
    let folder = tempfile::tempdir().unwrap();
    let index = Index::open(&folder.path().join("sentences.db"));
    index.use_for("one").unwrap();
    let mut seed = 7u64;
    let mut next = move || {
        seed = seed
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        (seed >> 33) as f64 / (1u64 << 31) as f64
    };
    // Zipf: the n-th word is n times as rare as the first.
    let vocabulary: Vec<String> = [
        "the",
        "of",
        "and",
        "we",
        "model",
        "loss",
        "small",
        "threshold",
    ]
    .iter()
    .map(|w| w.to_string())
    .chain((0..200_000).map(|n| {
        let mut word = String::new();
        let mut n = n + 50;
        while n > 0 {
            word.push(char::from(b"etaoinshrdlucmfwypvbgk"[n % 22]));
            word.push(char::from(b"aeiou"[n % 5]));
            n /= 22;
        }
        word
    }))
    .collect();
    let mut characters = 0;
    let began = std::time::Instant::now();
    let conn = open_in_memory();
    for paper in 0..772 {
        let mut text = String::new();
        let mut line = 0;
        while text.len() < 71_300 {
            for word in 0..22 {
                let rank = (vocabulary.len() as f64).powf(next()) as usize - 1;
                let word_text = &vocabulary[rank];
                if word == 0 {
                    text.push_str(&word_text[..1].to_uppercase());
                    text.push_str(&word_text[1..]);
                } else {
                    text.push_str(word_text);
                }
                line += word_text.len();
                text.push(if line > 80 { '\n' } else { ' ' });
                line = if line > 80 { 0 } else { line };
            }
            text.pop();
            text.push_str(". ");
        }
        characters += text.len();
        let (pdf, item) = (format!("P{paper}"), format!("I{paper}"));
        index.put(&pdf, &item, 1, &pieces(&text, None)).unwrap();
        conn.execute(
            "INSERT INTO zotero_items (key, title, authors, venue, kind, url, summary, added_at,
                                       work, library, pdf_key)
             VALUES (?1, 'T', '', '', '', '', '', '', ?1, 0, ?2)",
            [item, pdf],
        )
        .unwrap();
    }
    let size: u64 = std::fs::read_dir(folder.path())
        .unwrap()
        .map(|f| f.unwrap().metadata().unwrap().len())
        .sum();
    println!(
        "{characters} characters in {:?}, {} MB",
        began.elapsed(),
        size >> 20
    );
    let library = (Mutex::new(conn), index);
    for typed in [
        "the",
        "mod",
        "model",
        "model loss",
        "threshold small organs",
        "model loss small thre",
        "who said the threshold hurts small organs",
        "small loss of the model and thresholds we",
    ] {
        for _ in 0..2 {
            let began = std::time::Instant::now();
            let found = look(&library, typed);
            println!(
                "{typed:45} {:>8.1?} {} but one: {}",
                began.elapsed(),
                found.papers.total,
                found.but_one
            );
        }
    }
}
