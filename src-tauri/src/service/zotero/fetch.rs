//! Requests to Zotero's local interface: only GET. My Library first, then the
//! list of groups, then each group. No key is needed for reading and none is
//! asked for.
//! https://www.zotero.org/support/dev/web_api/v3/local_api

use std::time::Duration;

use reqwest::{Client, Response, StatusCode};
use serde_json::Value;

use crate::domain::zotero::{
    self, collections, groups, items, strip_control, Collection, Highlight, Item,
};
use crate::entity::zotero::{Reading, ZoteroState};
use crate::service::net::{local_client, network};

#[cfg(not(feature = "test-zotero"))]
pub fn address() -> String {
    "http://127.0.0.1:23119".into()
}

/// Test builds never fall back to the user's own Zotero: without an address
/// they ask a port where nothing is.
#[cfg(feature = "test-zotero")]
pub fn address() -> String {
    std::env::var("ENVFORIO_TEST_ZOTERO").unwrap_or_else(|_| "http://127.0.0.1:1".into())
}

/// Far above any real library (about 5 kB an item), so that a program that
/// is not Zotero cannot fill the memory.
const MAX_BYTES: usize = 256 * 1024 * 1024;
/// Zotero builds the whole answer before it sends the first byte.
const READ_TIMEOUT: Duration = Duration::from_secs(120);

/// What one sync read. My Library is always the first of `libraries`.
#[derive(Debug)]
pub struct Answer {
    pub server_id: String, // which Zotero database this is
    pub libraries: Vec<LibraryAnswer>,
    /// False: the list of groups could not be read, so none is in here.
    pub has_groups: bool,
}

#[derive(Debug)]
pub struct LibraryAnswer {
    pub id: i64, // the group's; 0 = My Library
    pub name: String,
    /// One group that cannot be read does not spoil the rest.
    pub read: Result<Read, ZoteroState>,
}

#[derive(Debug)]
pub struct Read {
    pub version: i64,             // of the library; goes up with every change
    pub content: Option<Content>, // None: as it was
}

#[derive(Debug)]
pub struct Content {
    pub collections: Vec<Collection>,
    pub items: Vec<Item>,
}

struct Reply {
    unchanged: bool,
    server_id: String,
    version: Option<i64>, // the list of groups has none
    response: Response,
}

pub(super) fn client() -> Result<Client, ZoteroState> {
    local_client().map_err(|_| ZoteroState::Unreachable)
}

/// A request that got no proper answer. `network` logs it, without the address.
fn failed(e: reqwest::Error) -> ZoteroState {
    // Connecting first: on Windows a closed port can time out as well.
    let state = if e.is_connect() {
        ZoteroState::Unreachable
    } else if e.is_timeout() {
        ZoteroState::TimedOut
    } else {
        ZoteroState::Unexpected
    };
    network(e);
    state
}

async fn get(
    client: &Client,
    url: String,
    known: Option<i64>,
    timeout: Duration,
) -> Result<Reply, ZoteroState> {
    let mut request = client
        .get(url)
        .header("Zotero-API-Version", "3")
        .timeout(timeout);
    if let Some(version) = known.filter(|v| *v > 0) {
        request = request.header("If-Modified-Since-Version", version.to_string());
    }
    let response = request.send().await.map_err(failed)?;

    let header = |name: &str| Some(response.headers().get(name)?.to_str().ok()?.to_string());
    if header("X-Zotero-Version").is_none() {
        return Err(ZoteroState::Unexpected); // another program: Zotero always sends it
    }
    let unchanged = match response.status() {
        StatusCode::OK => false,
        StatusCode::NOT_MODIFIED => true,
        StatusCode::FORBIDDEN => return Err(ZoteroState::SwitchedOff),
        // Zotero 6 has no such address at all.
        StatusCode::NOT_FOUND => return Err(ZoteroState::TooOld),
        _ => return Err(ZoteroState::Unexpected),
    };
    // New in Zotero 10, together with versions that count local changes.
    let server_id = header("Zotero-Server-ID").ok_or(ZoteroState::TooOld)?;
    let version = header("Last-Modified-Version").and_then(|v| v.parse().ok());
    Ok(Reply {
        unchanged,
        server_id,
        version,
        response,
    })
}

async fn json(response: Response) -> Result<Value, ZoteroState> {
    let mut json = as_sent(response).await?;
    strip_control(&mut json);
    Ok(json)
}

/// With the control characters, among them the form feeds that end pages.
async fn as_sent(mut response: Response) -> Result<Value, ZoteroState> {
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(failed)? {
        if body.len() + chunk.len() > MAX_BYTES {
            return Err(ZoteroState::Unexpected);
        }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|_| ZoteroState::Unexpected)
}

/// One library, unless it is still as in `known` (a database and a version).
async fn library(
    client: &Client,
    address: &str,
    known: Option<(&str, i64)>,
) -> Result<(String, Read), ZoteroState> {
    let url = |what: &str| format!("{address}/{what}");
    let collections = || url("collections");

    let asked = known.map(|(_, version)| version);
    let mut first = get(client, collections(), asked, READ_TIMEOUT).await?;
    if first.unchanged {
        if known.is_some_and(|k| (k.0, Some(k.1)) == (&first.server_id, first.version)) {
            let version = first.version.ok_or(ZoteroState::Unexpected)?;
            let read = Read {
                version,
                content: None,
            };
            return Ok((first.server_id, read));
        }
        // "Nothing newer" about another database, or one put back to an
        // older state: our version says nothing there.
        first = get(client, collections(), None, READ_TIMEOUT).await?;
        if first.unchanged {
            return Err(ZoteroState::Unexpected);
        }
    }
    // Not the second one's: a change between the two is then read next time.
    let version = first.version.ok_or(ZoteroState::Unexpected)?;
    let collections = json(first.response).await?;
    let second = get(client, url("items/top"), None, READ_TIMEOUT).await?;
    if second.unchanged || second.server_id != first.server_id {
        return Err(ZoteroState::Unexpected);
    }
    let items = json(second.response).await?;
    let content = Content {
        collections: self::collections(&collections).ok_or(ZoteroState::Unexpected)?,
        items: self::items(&items).ok_or(ZoteroState::Unexpected)?,
    };
    let read = Read {
        version,
        content: Some(content),
    };
    Ok((first.server_id, read))
}

async fn group_list(
    client: &Client,
    base: &str,
    server_id: &str,
) -> Result<Vec<(i64, String)>, ZoteroState> {
    let url = format!("{base}/api/users/0/groups");
    let reply = get(client, url, None, READ_TIMEOUT).await?;
    if reply.unchanged || reply.server_id != server_id {
        return Err(ZoteroState::Unexpected);
    }
    groups(&json(reply.response).await?).ok_or(ZoteroState::Unexpected)
}

/// "PJHSEVMV" in My Library, "123/PJHSEVMV" in group 123: the address of its
/// library and the key alone.
fn place(base: &str, library: i64, key: &str) -> (String, String) {
    let own = key.rsplit('/').next().unwrap_or(key).to_string();
    match library {
        0 => (format!("{base}/api/users/0"), own),
        id => (format!("{base}/api/groups/{id}"), own),
    }
}

/// The other way: a key as EnvForIO writes it.
pub(super) fn in_library(library: i64, key: &str) -> String {
    match library {
        0 => key.to_string(),
        id => format!("{id}/{key}"),
    }
}

/// Which attachments of a library have a text, with the version of each.
pub(super) async fn text_versions(
    client: &Client,
    base: &str,
    library: i64,
    server_id: &str,
) -> Result<Vec<(String, i64)>, ZoteroState> {
    let (address, _) = place(base, library, "");
    let url = format!("{address}/fulltext?since=0");
    let reply = get(client, url, None, READ_TIMEOUT).await?;
    if reply.unchanged || reply.server_id != server_id {
        return Err(ZoteroState::Unexpected);
    }
    let json = json(reply.response).await?;
    let versions = json.as_object().ok_or(ZoteroState::Unexpected)?;
    Ok(versions
        .iter()
        .filter_map(|(key, version)| Some((in_library(library, key), version.as_i64()?)))
        .collect())
}

pub(super) struct Text {
    pub content: String,    // a form feed after each page
    pub pages: Option<u32>, // read; None for what has no pages
}

/// The text of an attachment as Zotero has it; None if it has none.
pub(super) async fn text(
    client: &Client,
    base: &str,
    library: i64,
    attachment: &str,
) -> Result<Option<Text>, ZoteroState> {
    let (address, key) = place(base, library, attachment);
    let url = format!("{address}/items/{key}/fulltext");
    let reply = match get(client, url, None, READ_TIMEOUT).await {
        // "Not found": Zotero dropped it a moment ago.
        Err(ZoteroState::TooOld) => return Ok(None),
        reply => reply?,
    };
    let json = as_sent(reply.response).await?;
    let pages = json["indexedPages"].as_u64();
    Ok(json["content"].as_str().map(|content| Text {
        content: content.to_string(),
        pages: pages.and_then(|n| u32::try_from(n).ok()),
    }))
}

pub(super) struct Highlights {
    pub version: i64, // of the library
    pub highlights: Vec<Highlight>,
    pub owner: Option<i64>, // whose My Library this is
}

/// All highlights and comments of a library; None if nothing in it changed
/// since the version `known`.
pub(super) async fn highlights(
    client: &Client,
    base: &str,
    library: i64,
    known: Option<i64>,
) -> Result<Option<Highlights>, ZoteroState> {
    let (address, _) = place(base, library, "");
    let url = format!("{address}/items?itemType=annotation");
    let reply = get(client, url, known, READ_TIMEOUT).await?;
    if reply.unchanged {
        return Ok(None);
    }
    let version = reply.version.ok_or(ZoteroState::Unexpected)?;
    let json = json(reply.response).await?;
    Ok(Some(Highlights {
        version,
        highlights: zotero::highlights(&json).ok_or(ZoteroState::Unexpected)?,
        owner: zotero::owner(&json),
    }))
}

/// Whose My Library this is, when its highlights did not say.
pub(super) async fn owner(client: &Client, base: &str) -> Result<Option<i64>, ZoteroState> {
    let url = format!("{base}/api/users/0/items/top?limit=1");
    let reply = get(client, url, None, READ_TIMEOUT).await?;
    Ok(zotero::owner(&json(reply.response).await?))
}

/// The item an attachment belongs to.
pub(super) async fn parent(
    client: &Client,
    base: &str,
    library: i64,
    attachment: &str,
) -> Result<Option<String>, ZoteroState> {
    let (address, key) = place(base, library, attachment);
    let reply = match get(client, format!("{address}/items/{key}"), None, READ_TIMEOUT).await {
        Err(ZoteroState::TooOld) => return Ok(None), // "not found"
        reply => reply?,
    };
    let json = json(reply.response).await?;
    let parent = json["data"]["parentItem"].as_str();
    Ok(parent.map(|key| in_library(library, key)))
}

/// Every library, without the contents of those still as in `known`. An
/// error only when My Library cannot be read.
pub async fn read(base: &str, known: Option<&Reading>) -> Result<Answer, ZoteroState> {
    let client = client()?;
    let version = |id: i64| {
        let known = known?;
        Some((known.server_id.as_str(), *known.versions.get(&id)?))
    };
    let address = format!("{base}/api/users/0");
    let (server_id, mine) = library(&client, &address, version(0)).await?;
    let groups = group_list(&client, base, &server_id).await;
    let has_groups = groups.is_ok();

    let mut libraries = vec![LibraryAnswer {
        id: 0,
        name: String::new(),
        read: Ok(mine),
    }];
    let mut closed = false;
    for (id, name) in groups.unwrap_or_default() {
        let address = format!("{base}/api/groups/{id}");
        let read = if closed {
            Err(ZoteroState::Unreachable)
        } else {
            let read = library(&client, &address, version(id)).await;
            closed = matches!(read, Err(ZoteroState::Unreachable));
            read.and_then(|(server, mut read)| {
                if server != server_id {
                    return Err(ZoteroState::Unexpected);
                }
                if let Some(content) = &mut read.content {
                    content.items.iter_mut().for_each(|i| i.put_in_group(id));
                    let collections = content.collections.iter_mut();
                    collections.for_each(|c| c.put_in_group(id));
                }
                Ok(read)
            })
        };
        libraries.push(LibraryAnswer { id, name, read });
    }
    Ok(Answer {
        server_id,
        libraries,
        has_groups,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_answer_that_takes_too_long_is_not_taken_for_a_closed_zotero() {
        // Accepts connections and never answers.
        let silent = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", silent.local_addr().unwrap());
        let client = client().unwrap();
        let asked = get(&client, url, None, Duration::from_millis(200));
        let state = tauri::async_runtime::block_on(asked).err();
        assert_eq!(state, Some(ZoteroState::TimedOut));
    }
}
