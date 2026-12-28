//! Reading the papers around one paper from OpenAlex, https://openalex.org:
//! open data (CC0), no key. Chosen over Semantic Scholar on 2026-12-27, which
//! hides the reference lists of many publishers (Elsevier, APS, Science).
//!
//! Sent: the DOI, arXiv id or title of the paper whose map was opened, then
//! only ids OpenAlex itself answered with.
//!
//! A map takes 5 to 9 requests. Without a key a network has about 1000 a day.

use tauri::async_runtime::spawn;

use super::parse;
use super::source::{Source, PAGE};
use crate::domain::paper_map::{self as rules, title_key, Work};
use crate::entity::paper_map::{
    MapContent, MapLink, MapPaper, NearPaper, PaperMapTarget, SharedPaper,
};
use crate::errors::{AppError, AppResult};

pub const OPENALEX: &str = "https://api.openalex.org";
const MOST_REFS: usize = 200; // a review can cite a thousand works
const MATCHES: usize = 5;

const MOST_CITED: &[(&str, &str)] = &[("sort", "cited_by_count:desc")];
/// OpenAlex draws the same papers for the same seed.
const ANY: &[(&str, &str)] = &[("sample", "100"), ("seed", "1")];

/// `None` when OpenAlex does not know the paper.
pub async fn map(
    base: &str,
    known: Option<&str>,
    target: &PaperMapTarget,
) -> AppResult<Option<MapContent>> {
    let source = Source::new(base)?;
    let Some(centre) = source.centre(known, target).await? else {
        return Ok(None);
    };

    // What it cites, and who cites it. The most cited of those alone would
    // lean to one busy corner of the field, so some are drawn at random.
    let refs = centre.refs.iter().take(MOST_REFS).cloned().collect();
    let cites = format!("cites:{}", centre.id);
    let refs = spawn(source.clone().works_by_id(refs));
    let top = spawn(source.clone().works(cites.clone(), MOST_CITED));
    let mut citers = if centre.cited > PAGE as i64 {
        source.clone().works(cites, ANY).await?
    } else {
        Vec::new()
    };
    let mut pool = Pool::default();
    pool.add(joined(refs.await)?);
    citers.extend(joined(top.await)?);
    citers.sort_by(|a, b| a.id.cmp(&b.id));
    citers.dedup_by(|a, b| a.id == b.id);
    pool.add(citers.clone());

    // Papers that cite its rarest references, and those cited beside it.
    let rare = rules::rare_refs(&centre, &pool.works);
    let beside = rules::unread_co_cited(&centre, &citers, &pool.works, PAGE);
    let beside = spawn(source.clone().works_by_id(beside));
    if !rare.is_empty() {
        let filter = format!("cites:{}", rare.join("|"));
        pool.add(source.clone().works(filter, MOST_CITED).await?);
    }
    pool.add(joined(beside.await)?);

    let near = rules::choose(&centre, &pool.works, &citers);
    let mut on_map = vec![&centre];
    on_map.extend(near.iter().map(|(w, _)| *w));

    // Works that cite many of these.
    let mut later = Vec::new();
    if on_map.len() > 1 {
        let ids: Vec<&str> = on_map.iter().map(|w| w.id.as_str()).collect();
        let filter = format!("cites:{}", ids.join("|"));
        let mut citing = Pool::default();
        citing.add(source.clone().works(filter, MOST_CITED).await?);
        citing.add(pool.works.clone());
        later = rules::later(&centre, &on_map, &citing.works);
    }
    let earlier = rules::earlier(&centre, &on_map);
    let links = rules::links(&on_map, &pool.works)
        .into_iter()
        .map(|(a, b, weight)| MapLink { a, b, weight })
        .collect();

    // Authors, venue and abstract, only for what is shown.
    let mut ids: Vec<String> = on_map.iter().map(|w| w.id.clone()).collect();
    ids.extend(earlier.iter().chain(&later).map(|(id, _)| id.clone()));
    ids.sort_unstable();
    ids.dedup();
    let papers = source.papers(&ids).await?;
    let paper = |id: &str| papers.iter().find(|p| p.work_id == id).cloned();
    let shared = |list: Vec<(String, usize)>| {
        list.into_iter()
            .filter_map(|(id, n)| {
                let paper = paper(&id).filter(|p| !p.title.is_empty())?;
                let count = i64::try_from(n).ok()?;
                Some(SharedPaper { paper, count })
            })
            .collect()
    };
    Ok(Some(MapContent {
        centre: paper(&centre.id).ok_or_else(|| AppError::network("an incomplete answer"))?,
        near: near
            .iter()
            .filter_map(|(w, closeness)| {
                Some(NearPaper {
                    paper: paper(&w.id)?,
                    closeness: *closeness,
                })
            })
            .collect(),
        links,
        earlier: shared(earlier),
        later: shared(later),
    }))
}

/// Everything read, each paper once.
#[derive(Default)]
struct Pool {
    works: Vec<Work>,
}

impl Pool {
    fn add(&mut self, works: Vec<Work>) {
        for work in works {
            if !self.works.iter().any(|w| w.id == work.id) {
                self.works.push(work);
            }
        }
    }
}

fn joined<T>(task: Result<AppResult<T>, tauri::Error>) -> AppResult<T> {
    task.map_err(|_| AppError::network("reading was stopped"))?
}

// ---------------------------------------------------------------------------
// By title

/// Papers whose title has the words of this one, the likeliest first.
pub async fn search(base: &str, title: &str) -> AppResult<Vec<MapPaper>> {
    // Commas and bars mean something in a filter, other signs in a search.
    let words: String = title
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect();
    let words = words.split_whitespace().collect::<Vec<_>>().join(" ");
    if words.is_empty() {
        return Ok(Vec::new());
    }
    let filter = format!("title.search:{words}");
    let list = Source::new(base)?
        .list(&filter, parse::PAPER_FIELDS, &[])
        .await?;
    let mut papers: Vec<MapPaper> = list.iter().filter_map(parse::paper).collect();
    let wanted = title_key(title);
    // Stable: OpenAlex's own order stays among the rest.
    papers.sort_by_key(|p| title_key(&p.title) != wanted);
    papers.truncate(MATCHES);
    Ok(papers)
}
