//! Highlights and comments made in Zotero's reader, from its JSON.

use serde_json::Value;

use super::is_key;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Highlight {
    pub key: String,
    pub attachment: String, // the file it is in
    pub text: String,       // "" for a note beside the text
    pub comment: String,
    pub page_label: String, // as printed, "" when not known
    pub page: Option<u32>,  // the file's, counted from 1
    pub at: String,         // RFC 3339
    /// Who made it, as Zotero numbers people; only groups say so.
    pub by: Option<i64>,
}

fn line(value: &Value) -> String {
    let words = value.as_str().unwrap_or_default().split_whitespace();
    words.collect::<Vec<_>>().join(" ")
}

/// None when the answer makes no sense. Pictures without a comment, and
/// drawings, have no words and are left out.
pub fn highlights(json: &Value) -> Option<Vec<Highlight>> {
    let read = |item: &Value| {
        let data = &item["data"];
        let key = |v: &Value| Some(v.as_str().filter(|k| is_key(k))?.to_string());
        // The position is JSON in a text; an EPUB has another one.
        let position = data["annotationPosition"].as_str().unwrap_or_default();
        let position: Value = serde_json::from_str(position).unwrap_or_default();
        let page = position["pageIndex"].as_u64();
        let found = Highlight {
            key: key(&data["key"]).or_else(|| key(&item["key"]))?,
            attachment: key(&data["parentItem"])?,
            text: line(&data["annotationText"]),
            comment: line(&data["annotationComment"]),
            page_label: line(&data["annotationPageLabel"]),
            page: page.and_then(|p| u32::try_from(p + 1).ok()),
            at: line(&data["dateAdded"]),
            by: item["meta"]["createdByUser"]["id"].as_i64(),
        };
        let is_empty = found.text.is_empty() && found.comment.is_empty();
        (data["itemType"] == "annotation" && !is_empty).then_some(found)
    };
    Some(json.as_array()?.iter().filter_map(read).collect())
}

/// Whose library this is, read off anything in My Library.
pub fn owner(json: &Value) -> Option<i64> {
    let library = &json.as_array()?.first()?["library"];
    (library["type"] == "user").then(|| library["id"].as_i64())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_what_has_words() {
        let one = json!({
            "key": "HHHH1111",
            "library": { "type": "user", "id": 42 },
            "meta": { "createdByUser": { "id": 7 } },
            "data": {
                "key": "HHHH1111", "itemType": "annotation", "parentItem": "PPPP1111",
                "annotationType": "highlight", "annotationText": "small\n organs ",
                "annotationComment": "", "annotationPageLabel": "1203",
                "annotationPosition": "{\"pageIndex\":3,\"rects\":[[1,2,3,4]]}",
                "dateAdded": "2026-11-12T08:00:00Z"
            }
        });
        let drawing = json!({ "data": {
            "key": "HHHH2222", "itemType": "annotation", "parentItem": "PPPP1111"
        } });
        let json = json!([one, drawing, { "data": {} }]);
        let found = highlights(&json).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(
            (found[0].page, found[0].text.as_str()),
            (Some(4), "small organs")
        );
        assert_eq!((found[0].by, owner(&json)), (Some(7), Some(42)));
        assert_eq!(highlights(&json!({})), None);
    }
}
