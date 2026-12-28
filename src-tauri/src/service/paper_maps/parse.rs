//! OpenAlex answers as our own types.
//! https://developers.openalex.org/api-reference/works

use serde_json::Value;

use crate::domain::paper_map::Work;
use crate::domain::paper_ref::{parse_ref, plain_text, PaperRef};
use crate::entity::paper_map::MapPaper;

/// The fields `work` reads.
pub const WORK_FIELDS: &str = "id,title,publication_year,cited_by_count,referenced_works";
/// The fields `paper` reads: about ten times as much.
pub const PAPER_FIELDS: &str = "id,title,publication_year,cited_by_count,doi,authorships,\
    primary_location,locations,abstract_inverted_index";

/// `W123` from `https://openalex.org/W123`; nothing else can get into a query.
pub fn work_id(value: &Value) -> Option<String> {
    let id = value.as_str()?.rsplit('/').next()?;
    let digits = id.strip_prefix('W')?;
    let fine = !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit());
    fine.then(|| id.to_string())
}

fn list(value: &Value) -> &[Value] {
    value.as_array().map_or(&[], Vec::as_slice)
}

pub fn work(value: &Value) -> Option<Work> {
    let mut refs: Vec<String> = list(&value["referenced_works"])
        .iter()
        .filter_map(work_id)
        .collect();
    refs.sort_unstable();
    refs.dedup();
    Some(Work {
        id: work_id(&value["id"])?,
        title: plain_text(value["title"].as_str().unwrap_or_default()),
        year: value["publication_year"].as_i64(),
        cited: value["cited_by_count"].as_i64().unwrap_or(0),
        refs,
    })
}

pub fn paper(value: &Value) -> Option<MapPaper> {
    let work_id = work_id(&value["id"])?;
    let place = &value["primary_location"];
    let page = |location: &Value| location["landing_page_url"].as_str().map(str::to_string);
    // arXiv gives its preprints DOIs; the library knows them by arXiv id.
    let own = value["doi"].as_str().and_then(parse_ref);
    let arxiv_id = match &own {
        Some(PaperRef::Arxiv(id)) => Some(id.clone()),
        _ => list(&value["locations"])
            .iter()
            .filter_map(page)
            .find_map(|url| match parse_ref(&url) {
                Some(PaperRef::Arxiv(id)) => Some(id),
                _ => None,
            }),
    };
    let doi = match own {
        Some(PaperRef::Doi(doi)) => Some(doi),
        _ => None,
    };
    let url = match (&doi, &arxiv_id) {
        (Some(doi), _) => format!("https://doi.org/{doi}"),
        (_, Some(id)) => format!("https://arxiv.org/abs/{id}"),
        _ => page(place)
            .filter(|u| u.starts_with("https://") || u.starts_with("http://"))
            .unwrap_or_else(|| format!("https://openalex.org/{work_id}")),
    };
    let venue = place["source"]["display_name"].as_str().unwrap_or_default();
    Some(MapPaper {
        title: plain_text(value["title"].as_str().unwrap_or_default()),
        authors: list(&value["authorships"])
            .iter()
            .filter_map(|a| a["author"]["display_name"].as_str())
            .map(author)
            .collect(),
        year: value["publication_year"].as_i64(),
        venue: if venue.starts_with("arXiv") {
            "arXiv".into()
        } else {
            plain_text(venue)
        },
        summary: summary(&value["abstract_inverted_index"]),
        cited: value["cited_by_count"].as_i64().unwrap_or(0),
        work_id,
        doi,
        arxiv_id,
        url,
    })
}

/// "Given Family", as everywhere in EnvForIO; some come as "Family, Given".
fn author(name: &str) -> String {
    match name.split_once(", ") {
        Some((family, given)) if !given.starts_with("Jr") => format!("{given} {family}"),
        _ => name.to_string(),
    }
}

/// OpenAlex sends abstracts as each word with its places.
fn summary(index: &Value) -> String {
    let mut words: Vec<(u64, &str)> = index
        .as_object()
        .into_iter()
        .flatten()
        .flat_map(|(word, places)| {
            list(places)
                .iter()
                .filter_map(move |p| Some((p.as_u64()?, word.as_str())))
        })
        .collect();
    words.sort_unstable();
    let text: Vec<&str> = words.into_iter().map(|(_, word)| word).collect();
    let text = plain_text(&text.join(" "));
    text.strip_prefix("Abstract ").unwrap_or(&text).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_a_published_paper_with_its_preprint() {
        // Shortened from the answer for doi:10.1038/s41586-021-03819-2.
        let value = json!({
            "id": "https://openalex.org/W3177828909",
            "doi": "https://doi.org/10.1038/S41586-021-03819-2",
            "title": "Protein structure with <i>AlphaFold</i>",
            "publication_year": 2021, "cited_by_count": 53288,
            "referenced_works": ["https://openalex.org/W9", "https://openalex.org/W10",
                                 "https://openalex.org/W9", "https://example.org/W1|W2", null],
            "authorships": [{ "author": { "display_name": "John Jumper" } }, { "author": {} }],
            "primary_location": { "source": { "display_name": "Nature" },
                                  "landing_page_url": "https://doi.org/10.1038/s41586-021-03819-2" },
            "locations": [{ "landing_page_url": null },
                          { "landing_page_url": "http://arxiv.org/abs/2106.01234" }],
            "abstract_inverted_index": { "Abstract": [0], "are": [2], "Proteins": [1], "essential.": [3] }
        });
        let work = work(&value).unwrap();
        assert_eq!(work.refs, ["W10", "W9"]);
        let paper = paper(&value).unwrap();
        assert_eq!(paper.title, "Protein structure with AlphaFold");
        assert_eq!(paper.doi.as_deref(), Some("10.1038/s41586-021-03819-2"));
        assert_eq!(paper.arxiv_id.as_deref(), Some("2106.01234"));
        assert_eq!(paper.url, "https://doi.org/10.1038/s41586-021-03819-2");
        assert_eq!(paper.summary, "Proteins are essential.");
        assert_eq!((paper.authors.len(), paper.venue.as_str()), (1, "Nature"));
    }

    #[test]
    fn reads_a_preprint_and_a_bare_record() {
        let preprint = json!({
            "id": "https://openalex.org/W1",
            "doi": "https://doi.org/10.48550/arxiv.2603.09105",
            "primary_location": { "source": { "display_name": "arXiv (Cornell University)" } }
        });
        let found = paper(&preprint).unwrap();
        assert_eq!(
            (found.doi, found.arxiv_id.as_deref()),
            (None, Some("2603.09105"))
        );
        assert_eq!(
            (found.venue.as_str(), found.url.as_str()),
            ("arXiv", "https://arxiv.org/abs/2603.09105")
        );

        let bare = json!({ "id": "https://openalex.org/W2", "title": null,
            "primary_location": { "landing_page_url": "file:///c:/x.exe" } });
        assert_eq!(paper(&bare).unwrap().url, "https://openalex.org/W2");
        assert_eq!(paper(&json!({ "id": "https://openalex.org/A5" })), None);
        assert_eq!(work(&json!({})), None);
        assert_eq!(author("Brown, T. B."), "T. B. Brown");
        assert_eq!(author("Ada Lovelace"), "Ada Lovelace");
    }
}
