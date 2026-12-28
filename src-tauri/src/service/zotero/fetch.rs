//! Requests to Zotero's local interface: only GET, only My Library. No key
//! is needed for reading and none is asked for.
//! https://www.zotero.org/support/dev/web_api/v3/local_api

use std::time::Duration;

use reqwest::{Client, Response, StatusCode};
use serde_json::Value;

use crate::domain::zotero::{collections, items, strip_control, Collection, Item};
use crate::entity::zotero::{Reading, ZoteroState};
use crate::service::net::{local_client, network};

pub const LOCAL: &str = "http://127.0.0.1:23119";
/// Far above any real library (about 5 kB an item), so that a program that
/// is not Zotero cannot fill the memory.
const MAX_BYTES: usize = 256 * 1024 * 1024;
/// Zotero builds the whole answer before it sends the first byte.
const READ_TIMEOUT: Duration = Duration::from_secs(120);
const CHECK_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Debug)]
pub enum Answer {
    Unchanged,
    Library {
        server_id: String,
        version: i64,
        collections: Vec<Collection>,
        items: Vec<Item>,
    },
}

struct Reply {
    unchanged: bool,
    server_id: String, // which Zotero database this is
    version: i64,      // of the library; goes up with every change
    response: Response,
}

fn client() -> Result<Client, ZoteroState> {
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
    if let Some(version) = known {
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
    let version = header("Last-Modified-Version")
        .and_then(|v| v.parse().ok())
        .ok_or(ZoteroState::Unexpected)?;
    Ok(Reply {
        unchanged,
        server_id,
        version,
        response,
    })
}

async fn json(mut response: Response) -> Result<Value, ZoteroState> {
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(failed)? {
        if body.len() + chunk.len() > MAX_BYTES {
            return Err(ZoteroState::Unexpected);
        }
        body.extend_from_slice(&chunk);
    }
    let mut json = serde_json::from_slice(&body).map_err(|_| ZoteroState::Unexpected)?;
    strip_control(&mut json);
    Ok(json)
}

/// The whole library, unless it is still as in the reading `known`.
pub async fn read(base: &str, known: Option<&Reading>) -> Result<Answer, ZoteroState> {
    let client = client()?;
    let url = |what: &str| format!("{base}/api/users/0/{what}");

    let version = known.map(|k| k.version);
    let mut first = get(&client, url("collections"), version, READ_TIMEOUT).await?;
    if first.unchanged {
        if known.is_some_and(|k| (&k.server_id, k.version) == (&first.server_id, first.version)) {
            return Ok(Answer::Unchanged);
        }
        // "Nothing newer" about another database, or one put back to an
        // older state: our version says nothing there.
        first = get(&client, url("collections"), None, READ_TIMEOUT).await?;
        if first.unchanged {
            return Err(ZoteroState::Unexpected);
        }
    }
    let collections = json(first.response).await?;
    let second = get(&client, url("items/top"), None, READ_TIMEOUT).await?;
    if second.unchanged || second.server_id != first.server_id {
        return Err(ZoteroState::Unexpected);
    }
    let items = json(second.response).await?;
    Ok(Answer::Library {
        server_id: first.server_id,
        // Not the second one's: a change between the two is then read next time.
        version: first.version,
        collections: self::collections(&collections).ok_or(ZoteroState::Unexpected)?,
        items: self::items(&items).ok_or(ZoteroState::Unexpected)?,
    })
}

/// Whether the library could be read, with the smallest request that tells.
pub async fn check(base: &str) -> ZoteroState {
    let client = match client() {
        Ok(client) => client,
        Err(state) => return state,
    };
    let url = format!("{base}/api/users/0/collections?limit=1");
    match get(&client, url, None, CHECK_TIMEOUT).await {
        Ok(_) => ZoteroState::Ready,
        Err(state) => state,
    }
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
