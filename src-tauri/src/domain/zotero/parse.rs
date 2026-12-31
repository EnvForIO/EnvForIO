//! Reads the JSON of Zotero's local interface, which is that of its web API,
//! version 3: https://www.zotero.org/support/dev/web_api/v3/local_api

use std::collections::HashSet;
use std::sync::LazyLock;

use regex::Regex;
use serde_json::Value;

use super::{is_key, Collection, FileType, Item};
use crate::domain::paper_ref::{parse_ref, PaperMeta, PaperRef};

// ---------------------------------------------------------------------------
// Reading an item

static SPACE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\s+").unwrap());
/// The markup Zotero allows in titles. Unlike `plain_text`, "a < b" stays.
static MARKUP: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)</?(?:i|b|sub|sup|sc|span)(?:\s[^>]*)?>").unwrap());
static YEAR: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b(\d{4})\b").unwrap());

fn text<'a>(data: &'a Value, field: &str) -> &'a str {
    data[field].as_str().unwrap_or_default().trim()
}

fn line(text: &str) -> String {
    SPACE.replace_all(text.trim(), " ").into_owned()
}

/// The first of `fields` that is filled in: each item type names them its own way.
fn first(data: &Value, fields: &[&str]) -> String {
    let found = fields.iter().map(|f| text(data, f)).find(|t| !t.is_empty());
    line(&MARKUP.replace_all(found.unwrap_or_default(), ""))
}

/// A "Name: value" line in the Extra field, where what has no field goes.
fn extra<'a>(data: &'a Value, name: &str) -> Option<&'a str> {
    text(data, "extra").lines().find_map(|line| {
        let (field, value) = line.split_once(':')?;
        (field.trim().eq_ignore_ascii_case(name) && !value.trim().is_empty()).then(|| value.trim())
    })
}

/// "arXiv:1706.03762 [cs]", with or without the prefix and the subject.
fn arxiv_ref(value: &str) -> Option<PaperRef> {
    let id = match value.split_once(':') {
        Some((prefix, id)) if prefix.eq_ignore_ascii_case("arxiv") => id,
        _ => value,
    };
    parse_ref(id.split_whitespace().next()?)
}

/// The authors, or everyone named when there are none (an edited book), and
/// those of them that have one field for their name.
fn authors(data: &Value) -> (Vec<String>, Vec<String>) {
    let creators = data["creators"].as_array().map_or(&[][..], Vec::as_slice);
    let is_author = |c: &&Value| text(c, "creatorType") == "author";
    let any = creators.iter().any(|c| is_author(&c));
    let mut whole = Vec::new();
    let all = creators
        .iter()
        .filter(|c| !any || is_author(c))
        .map(|c| match text(c, "name") {
            "" => line(&format!("{} {}", text(c, "firstName"), text(c, "lastName"))),
            name => {
                whole.push(line(name));
                line(name)
            }
        })
        .filter(|name| !name.is_empty())
        .collect();
    (all, whole)
}

fn year(item: &Value) -> Option<i64> {
    let dates = [
        text(&item["meta"], "parsedDate"),
        text(&item["data"], "date"),
    ];
    dates.iter().find_map(|d| YEAR.captures(d)?[1].parse().ok())
}

/// The DOI and the arXiv id, each from the first field that has one.
fn identifiers(data: &Value) -> (Option<String>, Option<String>) {
    let url = text(data, "url");
    let archive_id = text(data, "archiveID"); // any archive's, not only arXiv's
    let on_arxiv = text(data, "repository").eq_ignore_ascii_case("arxiv")
        || archive_id.to_lowercase().starts_with("arxiv");
    let mut refs = vec![parse_ref(text(data, "DOI"))];
    refs.push(extra(data, "DOI").and_then(parse_ref));
    if on_arxiv {
        refs.push(arxiv_ref(archive_id));
    }
    refs.push(extra(data, "arXiv").and_then(arxiv_ref));
    // A publisher's address can hold a DOI with more behind it: not trusted.
    let from_url = parse_ref(url);
    if url.contains("doi.org/") || matches!(from_url, Some(PaperRef::Arxiv(_))) {
        refs.push(from_url);
    }

    let (mut doi, mut arxiv_id) = (None, None);
    for found in refs.into_iter().flatten() {
        match found {
            PaperRef::Doi(d) => doi.get_or_insert(d),
            PaperRef::Arxiv(a) => arxiv_id.get_or_insert(a),
        };
    }
    (doi, arxiv_id)
}

fn pdf_key(item: &Value) -> Option<String> {
    let attachment = &item["links"]["attachment"];
    if attachment["attachmentType"] != "application/pdf" {
        return None;
    }
    let key = attachment["href"].as_str()?.rsplit('/').next()?;
    is_key(key).then(|| key.to_string())
}

fn collection_keys(data: &Value) -> Vec<String> {
    let keys = data["collections"]
        .as_array()
        .map_or(&[][..], Vec::as_slice);
    let keys = keys.iter().filter_map(Value::as_str);
    keys.map(str::to_string).collect()
}

static EXTENSION: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)\.(pdf|epub|html?|xhtml)$").unwrap());

/// A PDF, book or saved page dropped into Zotero without details. None for
/// what its reader does not open (an image, a link).
fn loose_file(data: &Value, key: String) -> Option<Item> {
    let file_type = match text(data, "contentType") {
        "application/pdf" => FileType::Pdf,
        "application/epub+zip" => FileType::Epub,
        "text/html" | "application/xhtml+xml" => FileType::Snapshot,
        _ => return None,
    };
    if text(data, "linkMode") == "linked_url" {
        return None;
    }
    // Zotero calls some files just "PDF" or "Full Text PDF"; then the file's name says more.
    let is_telling =
        |t: &&str| !(["", "PDF", "EPUB", "Snapshot"].contains(t) || t.ends_with(" PDF"));
    let names = [text(data, "title"), text(data, "filename")];
    let name = names.iter().copied().find(is_telling).unwrap_or(names[0]);
    Some(Item {
        meta: PaperMeta {
            title: line(&EXTENSION.replace(name, "")),
            kind: "misc".into(),
            url: text(data, "url").to_string(),
            ..PaperMeta::default()
        },
        citation_key: None,
        pdf_key: Some(key.clone()),
        added_at: text(data, "dateAdded").to_string(),
        collections: collection_keys(data),
        file_type: Some(file_type),
        key,
    })
}

fn item(json: &Value, key: String) -> Item {
    let data = &json["data"];
    let (doi, arxiv_id) = identifiers(data);
    let url = match (text(data, "url"), &doi) {
        ("", Some(doi)) => format!("https://doi.org/{doi}"),
        (url, _) => url.to_string(),
    };
    let kind = match text(data, "itemType") {
        "journalArticle" => "article",
        "conferencePaper" => "inproceedings",
        _ => "misc",
    };
    let venue = [
        "publicationTitle",
        "proceedingsTitle",
        "bookTitle",
        "conferenceName",
        "repository",
        "university",
        "institution",
        "publisher",
    ];
    let citation_key = match text(data, "citationKey") {
        "" => extra(data, "Citation Key"), // Better BibTeX, before Zotero had the field
        key => Some(key),
    };
    let (authors, whole_names) = authors(data);
    Item {
        meta: PaperMeta {
            title: first(data, &["title", "caseName", "nameOfAct", "subject"]),
            authors,
            whole_names,
            year: year(json),
            venue: first(data, &venue),
            kind: kind.into(),
            doi,
            arxiv_id,
            url,
            summary: text(data, "abstractNote").to_string(),
        },
        citation_key: citation_key.map(str::to_string),
        pdf_key: pdf_key(json),
        added_at: text(data, "dateAdded").to_string(),
        collections: collection_keys(data),
        file_type: None,
        key,
    }
}

// ---------------------------------------------------------------------------
// Reading an answer. None when it is not what Zotero sends, so that it never
// replaces what was read before.

/// Drops control characters except line breaks and tabs, everywhere. SQLite
/// takes a text to end at a NUL, so one in a title made it count as empty.
pub fn strip_control(json: &mut Value) {
    match json {
        Value::String(text) => text.retain(|c| !c.is_control() || c == '\n' || c == '\t'),
        Value::Array(list) => list.iter_mut().for_each(strip_control),
        Value::Object(fields) => fields.values_mut().for_each(strip_control),
        _ => {}
    }
}

/// Key and object of each entry, without those in the trash.
fn entries(json: &Value) -> Option<Vec<(String, &Value)>> {
    let mut all = Vec::new();
    for entry in json.as_array()? {
        let key = entry["key"].as_str().filter(|k| is_key(k))?;
        let data = entry["data"].as_object()?;
        let trashed = data.get("deleted").is_some_and(|d| d == true || d == 1);
        if !trashed {
            all.push((key.to_string(), entry));
        }
    }
    Some(all)
}

/// The answer to `items/top`: papers, and files without details. Without
/// loose notes.
pub fn items(json: &Value) -> Option<Vec<Item>> {
    let mut all = Vec::new();
    for (key, entry) in entries(json)? {
        match entry["data"]["itemType"].as_str()? {
            "note" | "annotation" => {}
            "attachment" => all.extend(loose_file(&entry["data"], key)),
            _ => all.push(item(entry, key)),
        }
    }
    Some(all)
}

/// The answer to `groups`: id and name.
pub fn groups(json: &Value) -> Option<Vec<(i64, String)>> {
    let groups = json.as_array()?.iter().map(|group| {
        let id = group["id"].as_i64().filter(|id| *id > 0)?;
        let name = match line(text(&group["data"], "name")) {
            name if name.is_empty() => format!("Group {id}"),
            name => name,
        };
        Some((id, name))
    });
    let mut groups = groups.collect::<Option<Vec<_>>>()?;
    groups.sort_by_key(|(id, name)| (name.to_lowercase(), *id));
    Some(groups)
}

/// The answer to `collections`. One whose parent is missing is at the top.
pub fn collections(json: &Value) -> Option<Vec<Collection>> {
    let entries = entries(json)?;
    let keys: HashSet<&str> = entries.iter().map(|(key, _)| key.as_str()).collect();
    entries
        .iter()
        .map(|(key, entry)| {
            let data = &entry["data"];
            Some(Collection {
                key: key.clone(),
                name: data["name"].as_str()?.trim().to_string(),
                // `false` at the top
                parent: data["parentCollection"]
                    .as_str()
                    .filter(|p| keys.contains(p))
                    .map(str::to_string),
            })
        })
        .collect()
}
