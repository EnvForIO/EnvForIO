//! Asking OpenAlex: one method per kind of request.
//! https://developers.openalex.org/api-reference/works

use std::time::Duration;

use reqwest::{Client, StatusCode};
use serde_json::Value;
use tauri::async_runtime::spawn_blocking;

use super::parse;
use crate::domain::paper_map::Work;
use crate::domain::paper_ref::{parse_ref, PaperRef};
use crate::entity::paper_map::{MapPaper, PaperMapTarget};
use crate::errors::{AppError, AppResult};
use crate::service::net::{client, network};

pub const PAGE: usize = 100; // the most ids or results in one request
const PAUSE: Duration = Duration::from_millis(if cfg!(test) { 1 } else { 3000 });

/// Where to ask, cheap to clone into tasks that run side by side.
#[derive(Clone)]
pub struct Source {
    client: Client,
    base: String,
}

impl Source {
    pub fn new(base: &str) -> AppResult<Self> {
        Ok(Self {
            client: client()?,
            base: base.to_string(),
        })
    }

    /// `None` for "no such paper".
    async fn get(&self, path: &str, query: &[(&str, &str)]) -> AppResult<Option<Value>> {
        let mut url = reqwest::Url::parse(&format!("{}{path}", self.base))
            .map_err(|_| AppError::invalid("not an address"))?;
        url.query_pairs_mut().extend_pairs(query);
        let ask = || self.client.get(url.clone()).send();
        let mut response = ask().await.map_err(network)?;
        if response.status() == StatusCode::SERVICE_UNAVAILABLE {
            // Searches without a key are paused now and then, often for seconds.
            let _ = spawn_blocking(|| std::thread::sleep(PAUSE)).await;
            response = ask().await.map_err(network)?;
        }
        if response.status() == StatusCode::SERVICE_UNAVAILABLE {
            return Err(AppError::limited(60));
        }
        if response.status() == StatusCode::NOT_FOUND {
            return Ok(None);
        }
        if response.status() == StatusCode::TOO_MANY_REQUESTS {
            let header = |name: &str| response.headers().get(name)?.to_str().ok()?.parse().ok();
            let wait = header("Retry-After").or_else(|| header("X-RateLimit-Reset"));
            let body: Value = response.json().await.unwrap_or_default();
            // OpenAlex names the seconds in its answer, for the day's end too.
            let seconds = body["retryAfter"].as_i64().or(wait).unwrap_or(60);
            log::warn!("OpenAlex asks to wait {seconds} s");
            return Err(AppError::limited(seconds));
        }
        let json = response
            .error_for_status()
            .map_err(network)?
            .json()
            .await
            .map_err(network)?;
        Ok(Some(json))
    }

    pub async fn list(
        &self,
        filter: &str,
        fields: &str,
        more: &[(&str, &str)],
    ) -> AppResult<Vec<Value>> {
        let mut query = vec![("filter", filter), ("select", fields), ("per-page", "100")];
        query.extend_from_slice(more);
        let mut answer = self.get("/works", &query).await?.unwrap_or_default();
        match answer["results"].take() {
            Value::Array(list) => Ok(list),
            _ => Err(AppError::network("OpenAlex sent no list")),
        }
    }

    pub async fn works(
        self,
        filter: String,
        more: &'static [(&str, &str)],
    ) -> AppResult<Vec<Work>> {
        let list = self.list(&filter, parse::WORK_FIELDS, more).await?;
        Ok(list.iter().filter_map(parse::work).collect())
    }

    pub async fn works_by_id(self, ids: Vec<String>) -> AppResult<Vec<Work>> {
        let mut works = Vec::new();
        for some in ids.chunks(PAGE) {
            let filter = format!("openalex_id:{}", some.join("|"));
            works.extend(self.clone().works(filter, &[]).await?);
        }
        Ok(works)
    }

    pub async fn papers(&self, ids: &[String]) -> AppResult<Vec<MapPaper>> {
        let mut papers = Vec::new();
        for some in ids.chunks(PAGE) {
            let filter = format!("openalex_id:{}", some.join("|"));
            let list = self.list(&filter, parse::PAPER_FIELDS, &[]).await?;
            papers.extend(list.iter().filter_map(parse::paper));
        }
        Ok(papers)
    }

    /// The paper itself, by the first of its names that OpenAlex knows.
    pub async fn centre(
        &self,
        known: Option<&str>,
        target: &PaperMapTarget,
    ) -> AppResult<Option<Work>> {
        let arxiv = target.arxiv_id.as_ref();
        let names = [
            known.map(str::to_string),
            target.doi.as_ref().map(|doi| match parse_ref(doi) {
                Some(PaperRef::Arxiv(id)) => arxiv_doi(&id),
                _ => format!("doi:{doi}"),
            }),
            arxiv.map(|id| arxiv_doi(id)),
        ];
        for name in names.into_iter().flatten() {
            let path = format!("/works/{}", encode(&name));
            let found = self.get(&path, &[("select", parse::WORK_FIELDS)]).await?;
            if let Some(work) = found.as_ref().and_then(parse::work) {
                return Ok(Some(work));
            }
        }
        Ok(None)
    }
}

fn arxiv_doi(id: &str) -> String {
    format!("doi:10.48550/arXiv.{id}")
}

/// Percent-encode a DOI for a URL path. Its slashes stay.
fn encode(name: &str) -> String {
    name.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' => (b as char).to_string(),
            b'-' | b'.' | b'_' | b'~' | b'/' | b':' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}
