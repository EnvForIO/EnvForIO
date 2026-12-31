//! Zotero's JSON in its usual shapes (made-up papers), and matching.

use serde_json::{json, Value};

use super::*;

fn one(data: Value) -> Item {
    let json = json!([{ "key": "AAAA1111", "data": data }]);
    items(&json).unwrap().remove(0)
}

#[test]
fn reads_a_journal_article() {
    let json = json!([{
        "key": "ABCD2345",
        "version": 12,
        "links": { "attachment": {
            "href": "http://localhost:23119/api/users/0/items/PDFK2345",
            "attachmentType": "application/pdf"
        } },
        "meta": { "parsedDate": "2021-07-15" },
        "data": {
            "itemType": "journalArticle",
            "title": "Growth of <i>A. thaliana</i> where CO<sub>2</sub> < 400",
            "creators": [
                { "creatorType": "author", "firstName": "Ada", "lastName": "Lovelace" },
                { "creatorType": "author", "name": "The Leaf Team" },
                { "creatorType": "editor", "firstName": "Not", "lastName": "Me" }
            ],
            "publicationTitle": "Journal of Leaves",
            "DOI": "https://doi.org/10.1234/ABC",
            "citationKey": "lovelace2021",
            "abstractNote": "Leaves grow.",
            "dateAdded": "2026-01-02T03:04:05Z",
            "collections": ["COLL2345"]
        }
    }]);
    let item = items(&json).unwrap().remove(0);
    assert_eq!(item.meta.title, "Growth of A. thaliana where CO2 < 400");
    assert_eq!(item.meta.authors, ["Ada Lovelace", "The Leaf Team"]);
    assert_eq!(item.meta.whole_names, ["The Leaf Team"]);
    assert_eq!(
        (item.meta.year, item.meta.kind.as_str()),
        (Some(2021), "article")
    );
    assert_eq!(item.meta.doi.as_deref(), Some("10.1234/abc"));
    assert_eq!(item.meta.url, "https://doi.org/10.1234/abc");
    assert_eq!(item.citation_key.as_deref(), Some("lovelace2021"));
    assert_eq!(item.pdf_key.as_deref(), Some("PDFK2345"));
    assert_eq!(item.collections, ["COLL2345"]);
}

#[test]
fn finds_the_arxiv_id_wherever_it_is() {
    for data in [
        json!({ "itemType": "preprint", "archiveID": "arXiv:1706.03762" }),
        json!({ "itemType": "preprint", "archiveID": "arXiv:1706.03762 [cs]" }),
        json!({ "itemType": "preprint", "archiveID": "arXiv: 1706.03762v1 [cs]" }),
        json!({ "itemType": "preprint", "repository": "arXiv", "archiveID": "1706.03762v2" }),
        json!({ "itemType": "preprint", "DOI": "10.48550/arXiv.1706.03762v3" }),
        json!({ "itemType": "journalArticle", "extra": "note: x\narXiv: 1706.03762 [cs]" }),
        json!({ "itemType": "webpage", "url": "http://arxiv.org/abs/1706.03762v7" }),
    ] {
        let meta = one(data.clone()).meta;
        assert_eq!(meta.arxiv_id.as_deref(), Some("1706.03762"), "{data}");
        assert_eq!(meta.doi, None, "{data}");
    }
    // Another archive's number, and a DOI inside a longer address, are neither.
    let other = one(json!({
        "itemType": "preprint", "repository": "Zenodo", "archiveID": "1706.03762",
        "url": "https://example.org/doi/10.1234/abc/full"
    }));
    assert_eq!((other.meta.doi, other.meta.arxiv_id), (None, None));
}

#[test]
fn what_is_missing_stays_empty() {
    let item = one(
        json!({ "itemType": "book", "date": "June 1999", "extra": "DOI: 10.1/x",
        "creators": [{ "creatorType": "editor", "firstName": "E", "lastName": "D" }] }),
    );
    assert_eq!((item.meta.title.as_str(), item.meta.year), ("", Some(1999)));
    assert_eq!(item.meta.authors, ["E D"]);
    assert_eq!(item.pdf_key, None);
}

#[test]
fn skips_notes_and_the_trash_and_refuses_other_json() {
    let entry = |kind: &str, deleted: bool| json!({ "key": "AAAA1111", "data": { "itemType": kind, "deleted": deleted } });
    let all = json!([
        entry("note", false),
        entry("attachment", false),
        entry("book", true)
    ]);
    assert_eq!(items(&all), Some(vec![]));
    for bad in [
        json!({}),
        json!([{}]),
        json!([{ "key": "../../x", "data": {} }]),
    ] {
        assert_eq!(items(&bad), None, "{bad}");
        assert_eq!(collections(&bad), None, "{bad}");
    }
}

#[test]
fn collections_know_their_parent() {
    let all = collections(&json!([
        { "key": "TOPP1111", "data": { "name": "Thesis", "parentCollection": false } },
        { "key": "SUBB1111", "data": { "name": "Ch. 1", "parentCollection": "TOPP1111" } },
        { "key": "LOST1111", "data": { "name": "Lost", "parentCollection": "GONE1111" } }
    ]))
    .unwrap();
    let parents: Vec<_> = all.iter().map(|c| c.parent.as_deref()).collect();
    assert_eq!(parents, [None, Some("TOPP1111"), None]);
}

#[test]
fn only_keys_become_links() {
    assert_eq!(
        item_link("ABCD2345").as_deref(),
        Some("zotero://select/library/items/ABCD2345")
    );
    assert_eq!(
        (item_link("123/ABCD2345"), pdf_link("123/ABCD2345")),
        (
            Some("zotero://select/groups/123/items/ABCD2345".into()),
            Some("zotero://open-pdf/groups/123/items/ABCD2345".into())
        )
    );
    for bad in [
        "/ABCD2345",
        "1x/ABCD2345",
        "1/2/ABCD2345",
        "../ABCD2345",
        "",
        "abcd2345",
        "ABCD234",
        "ABCD/345",
        "ABCD2345?x",
    ] {
        assert_eq!((item_link(bad), pdf_link(bad)), (None, None), "{bad}");
    }
    let at = |page, mark| place_link("123/ABCD2345", page, mark).unwrap();
    let pdf = "zotero://open-pdf/groups/123/items/ABCD2345";
    assert_eq!(at(None, None), pdf);
    assert_eq!(at(Some(4), None), format!("{pdf}?page=4"));
    let both = at(Some(4), Some("HIGH2345"));
    assert_eq!(both, format!("{pdf}?page=4&annotation=HIGH2345"));
    assert_eq!(at(None, Some("x&y")), pdf);
}

fn ids(key: Option<&str>, doi: Option<&str>, arxiv: Option<&str>) -> Ids {
    Ids {
        key: key.map(str::to_string),
        doi: doi.map(str::to_string),
        arxiv_id: arxiv.map(str::to_string),
        pdf_key: None,
    }
}

fn paired(papers: &[(i64, Ids)], items: &[Ids]) -> Vec<(i64, String)> {
    let mut pairs = pair(papers, items, &works(items));
    pairs.sort();
    pairs
}

#[test]
fn matches_by_key_then_doi_then_arxiv() {
    let items = [
        ids(Some("A"), Some("10.1/a"), Some("1")),
        ids(Some("B"), Some("10.1/a"), None), // Zotero has it twice
        ids(Some("C"), None, Some("2")),
    ];
    // The DOI and the arXiv id of A are two papers here: the DOI's gets it.
    let papers = [
        (1, ids(None, None, Some("1"))),
        (2, ids(None, Some("10.1/a"), None)),
    ];
    assert_eq!(paired(&papers, &items), [(2, "A".into())]);
    // Once matched, it stays, even when another item is first.
    let papers = [
        (2, ids(Some("B"), Some("10.1/a"), None)),
        (3, ids(None, None, Some("2"))),
    ];
    assert_eq!(paired(&papers, &items), [(2, "B".into()), (3, "C".into())]);
    // Its item is gone from Zotero (merged with its double): the other one.
    let papers = [(2, ids(Some("GONE"), Some("10.1/a"), None))];
    assert_eq!(paired(&papers, &items), [(2, "A".into())]);
}

#[test]
fn copies_are_one_paper_also_through_a_third_one() {
    let items = [
        ids(Some("A"), Some("10.1/a"), None),
        ids(Some("X"), None, None),
        ids(Some("1/B"), None, Some("1")),
        ids(Some("2/C"), Some("10.1/a"), Some("1")),
        ids(Some("2/X"), None, None),
    ];
    assert_eq!(works(&items), [0, 1, 0, 0, 4]);
    // Known by what only a copy has, the paper is the first one.
    let papers = [(1, ids(None, None, Some("1")))];
    assert_eq!(paired(&papers, &items), [(1, "A".into())]);
}

#[test]
fn reads_files_without_details() {
    let file = |more: Value| {
        let mut data = json!({ "itemType": "attachment", "linkMode": "imported_file",
            "contentType": "application/pdf", "collections": ["COLL2345"] });
        for (field, value) in more.as_object().unwrap() {
            data[field] = value.clone();
        }
        items(&json!([{ "key": "AAAA1111", "data": data }])).unwrap()
    };
    let title = |more| file(more).remove(0).meta.title;
    assert_eq!(
        title(json!({ "title": "Deep Learning.PDF" })),
        "Deep Learning"
    );
    let named = json!({ "title": "PDF", "filename": "Bishop 2006.pdf" });
    assert_eq!(title(named), "Bishop 2006");
    let book = json!({ "title": "Book.epub", "contentType": "application/epub+zip" });
    let book = file(book).remove(0);
    assert_eq!(book.file_type, Some(FileType::Epub));
    assert_eq!(book.pdf_key.as_deref(), Some("AAAA1111")); // opens itself
    assert_eq!(book.collections, ["COLL2345"]);
    assert!(file(json!({ "contentType": "image/png" })).is_empty());
    let link = json!({ "contentType": "text/html", "linkMode": "linked_url" });
    assert!(file(link).is_empty());
}

#[test]
fn a_file_that_got_details_is_still_its_paper() {
    let mut parent = ids(Some("NEW"), Some("10.1/a"), None);
    parent.pdf_key = Some("FILE".into());
    let papers = [(1, ids(Some("FILE"), None, None))];
    assert_eq!(paired(&papers, &[parent]), [(1, "NEW".into())]);
}

#[test]
fn reads_the_list_of_groups() {
    let group = |id: Value, name: &str| json!({ "id": id, "data": { "name": name } });
    let all = json!([
        group(json!(7), "vision"),
        group(json!(5), ""),
        group(json!(6), "Lab ")
    ]);
    let expected = [(5, "Group 5"), (6, "Lab"), (7, "vision")];
    assert_eq!(
        groups(&all),
        Some(expected.map(|(id, n)| (id, n.into())).into())
    );
    assert_eq!(groups(&json!([group(json!("x"), "a")])), None);
}
