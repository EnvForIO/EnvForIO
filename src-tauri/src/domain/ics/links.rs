//! The address of an online meeting among an event's texts: Teams, Zoom,
//! Google Meet, Webex and Tencent Meeting.

use std::sync::LazyLock;

use regex::Regex;
use url::Url;

/// (host, and what its path starts with when it is a meeting)
const MEETINGS: [(&str, &[&str]); 9] = [
    ("teams.microsoft.com", &["/l/meetup-join/", "/meet/"]),
    ("teams.live.com", &["/meet/"]),
    ("zoom.us", &["/j/", "/w/", "/my/", "/s/"]),
    ("zoom.com", &["/j/", "/w/", "/my/", "/s/"]),
    ("zoom.com.cn", &["/j/", "/w/", "/my/", "/s/"]),
    ("meet.google.com", &["/"]),
    ("webex.com", &["/"]),
    ("meeting.tencent.com", &["/"]),
    ("voovmeeting.com", &["/"]),
];

fn is_meeting(address: &str) -> bool {
    let Ok(url) = Url::parse(address) else {
        return false;
    };
    let host = url.host_str().unwrap_or("");
    url.scheme() == "https"
        && url.path().len() > 1
        && MEETINGS.iter().any(|(name, paths)| {
            // "zoom.us" and "uni.zoom.us", but not "evilzoom.us".
            let is_host = host
                .strip_suffix(name)
                .is_some_and(|before| before.is_empty() || before.ends_with('.'));
            is_host && paths.iter().any(|path| url.path().starts_with(path))
        })
}

/// The first one in `texts`, the likeliest text first.
pub fn meeting(texts: &[&str]) -> Option<String> {
    static ADDRESS: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r#"https://[^\s<>"'，。；）】]+"#).unwrap());
    texts
        .iter()
        .flat_map(|text| ADDRESS.find_iter(text))
        .map(|found| {
            found
                .as_str()
                .trim_end_matches(['.', ',', ';', ')', ']', '>'])
        })
        .find(|address| is_meeting(address))
        .map(str::to_string)
}
