//! The one HTTP client setup for EnvForIO's few web lookups (Crossref, arXiv,
//! ccfddl), and one for Zotero on this computer. A generic client name: no
//! user details leave the machine.

use std::time::Duration;

use crate::errors::{AppError, AppResult};

const USER_AGENT: &str = concat!(
    "EnvForIO/",
    env!("CARGO_PKG_VERSION"),
    " (desktop research app)"
);

pub fn client() -> AppResult<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(Duration::from_secs(40))
        .build()
        .map_err(network)
}

/// For a program on this computer: no proxy, no redirects to elsewhere, and
/// an answer to "is it running" at once. Each request sets its own timeout.
pub fn local_client() -> AppResult<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(2))
        .build()
        .map_err(network)
}

pub fn network(e: reqwest::Error) -> AppError {
    // Without the URL, here and in the error (which background refreshes log):
    // a calendar link can carry a private token, and the log may be attached
    // to a public bug report.
    let e = e.without_url();
    log::warn!("network error: {e}");
    AppError::network(match e.status() {
        Some(status) if status.as_u16() == 404 => {
            "there is nothing at this address (error 404)".into()
        }
        Some(status) => format!("the site answered with error {}", status.as_u16()),
        None if e.is_timeout() => "the site took too long to answer. Try again later.".into(),
        None if e.is_connect() => {
            "could not reach the site. Check your internet connection and the address.".into()
        }
        None => "the site's answer could not be read. Try again later.".to_string(),
    })
}
