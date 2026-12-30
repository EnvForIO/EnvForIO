//! Downloads one ICS feed. The link is the user's private subscription
//! address; it is only ever sent to the calendar's own server.

use crate::domain::ics::{read_bytes, MAX_BYTES};
use crate::errors::{AppError, AppResult, Said};
use crate::service::net::{client, network};

/// The feed's text. A server cannot send more than the app can hold.
pub async fn download(url: &str) -> AppResult<String> {
    let mut answer = client()?
        .get(url)
        .send()
        .await
        .map_err(network)?
        .error_for_status()
        .map_err(network)?;
    let mut bytes = Vec::new();
    while let Some(chunk) = answer.chunk().await.map_err(network)? {
        bytes.extend_from_slice(&chunk);
        if bytes.len() > MAX_BYTES {
            let most = MAX_BYTES / 1024 / 1024;
            let said = Said::new("error.calendar.tooLarge").with("most", most);
            return Err(AppError::Network { said });
        }
    }
    Ok(read_bytes(&bytes))
}
