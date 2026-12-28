//! From the bytes of an ICS file to its content lines: which encoding it is
//! in, long lines that were folded put together again, and the escapes of a
//! text value.

use std::sync::LazyLock;

use encoding_rs::{GB18030, WINDOWS_1252};
use regex::Regex;

/// More than this is not read. 5,000 events are 2 to 25 MB, the most with
/// Outlook's copy of every description as a web page.
pub const MAX_BYTES: usize = 30 * 1024 * 1024;

/// The file as text, with every folded line in one piece. UTF-8 and UTF-16
/// as they say; else GBK (course timetables of Chinese universities) or
/// Western European.
pub fn read_bytes(bytes: &[u8]) -> String {
    let plain = match bytes {
        [0xFF, 0xFE, rest @ ..] => from_utf16(rest, u16::from_le_bytes),
        [0xFE, 0xFF, rest @ ..] => from_utf16(rest, u16::from_be_bytes),
        [b'B', 0, ..] => from_utf16(bytes, u16::from_le_bytes),
        [0, b'B', ..] => from_utf16(bytes, u16::from_be_bytes),
        [0xEF, 0xBB, 0xBF, rest @ ..] => unfold(rest),
        _ => unfold(bytes),
    };
    String::from_utf8(plain).unwrap_or_else(|e| {
        let bytes = e.into_bytes();
        let encoding = if is_gbk(&bytes) {
            GB18030
        } else {
            WINDOWS_1252
        };
        encoding.decode_without_bom_handling(&bytes).0.into_owned()
    })
}

fn from_utf16(bytes: &[u8], unit: fn([u8; 2]) -> u16) -> Vec<u8> {
    let units: Vec<u16> = bytes.as_chunks().0.iter().map(|pair| unit(*pair)).collect();
    unfold(String::from_utf16_lossy(&units).as_bytes())
}

/// Undoes line folding (a line break followed by a space or tab), on bytes:
/// a break may stand in the middle of a character. Line ends become "\n".
fn unfold(bytes: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(bytes.len());
    let mut rest = bytes;
    while let Some((&byte, after)) = rest.split_first() {
        rest = after;
        if byte != b'\r' && byte != b'\n' {
            out.push(byte);
            continue;
        }
        if byte == b'\r' {
            // "\r\r\n" comes from files that were converted twice.
            while let [b'\r', after @ ..] = rest {
                rest = after;
            }
            rest = rest.strip_prefix(b"\n").unwrap_or(rest);
        }
        match rest {
            [b' ' | b'\t', after @ ..] => rest = after,
            _ => out.push(b'\n'),
        }
    }
    out
}

/// Chinese in GBK is mostly pairs of high bytes; an accented letter of a
/// Western file stands alone among plain ones.
fn is_gbk(bytes: &[u8]) -> bool {
    let runs = bytes
        .split(|b| b.is_ascii())
        .filter(|run| !run.is_empty())
        .map(|run| run.len() % 2 == 0);
    let (even, all) = runs.fold((0, 0), |(even, all), is_even| {
        (even + usize::from(is_even), all + 1)
    });
    even * 2 >= all
}

// ---------------------------------------------------------------------------
// Content lines

/// One content line: NAME;PARAM=V;…:VALUE.
#[derive(Clone)]
pub struct Line<'a> {
    pub name: String,
    pub params: Vec<(String, &'a str)>,
    pub value: &'a str,
    pub raw: &'a str,
}

impl Line<'_> {
    pub fn param(&self, key: &str) -> Option<&str> {
        self.params
            .iter()
            .find(|(k, _)| k == key)
            .map(|(_, v)| v.trim_matches('"'))
    }
}

pub fn lines(text: &str) -> impl Iterator<Item = Line<'_>> {
    text.lines().filter_map(line)
}

fn line(raw: &str) -> Option<Line<'_>> {
    // ';' and ':' inside a quoted parameter do not count.
    let mut quoted = false;
    let mut cuts = Vec::new();
    let colon = raw.char_indices().find_map(|(i, c)| match c {
        '"' => {
            quoted = !quoted;
            None
        }
        ';' if !quoted => {
            cuts.push(i);
            None
        }
        ':' if !quoted => Some(i),
        _ => None,
    })?;
    // "TZID=(UTC+08:00) Beijing:20261203T090000" should have quotes.
    let colon = match raw[..colon].contains("TZID=") {
        true => raw.rfind(':')?,
        false => colon,
    };
    cuts.push(colon);
    let params = cuts
        .windows(2)
        .filter_map(|cut| raw[cut[0] + 1..cut[1]].split_once('='))
        .map(|(k, v)| (k.trim().to_ascii_uppercase(), v))
        .collect();
    Some(Line {
        name: raw[..cuts[0]].trim().to_ascii_uppercase(),
        params,
        value: raw[colon + 1..].trim(),
        raw,
    })
}

// ---------------------------------------------------------------------------
// Values

/// "Meeting\, room 3\nBring laptop" as text of several lines, at most
/// `most` characters.
pub fn long_text(value: &str, most: usize) -> String {
    let mut out = String::new();
    let mut chars = value.chars();
    for _ in 0..most {
        match chars.next() {
            None => break,
            Some('\\') => match chars.next() {
                Some('n' | 'N') => out.push('\n'),
                Some(c) => out.push(c),
                None => break,
            },
            Some(c) => out.push(c),
        }
    }
    let out = if is_html(&out) { html_text(&out) } else { out };
    out.trim().to_string()
}

/// The same on one line, for titles and places.
pub fn short_text(value: &str) -> String {
    let text = long_text(value, 500);
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

static TAG: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?s)<[/a-zA-Z!][^>]*>").unwrap());

fn is_html(text: &str) -> bool {
    let text = text.to_ascii_lowercase();
    ["<br", "</a>", "</p>", "</div>", "</span>", "</li>", "<html"]
        .iter()
        .any(|tag| text.contains(tag))
}

/// Google sends descriptions as HTML. Its text, with the address of each
/// link behind the link's words.
fn html_text(html: &str) -> String {
    static BREAK: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?i)<br\s*/?>|</(p|div|li|tr|h\d)>").unwrap());
    static LINK: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"(?is)<a\s[^>]*?href\s*=\s*["'](https?://[^"']+)["'][^>]*>(.*?)</a>"#).unwrap()
    });
    let text = LINK.replace_all(html, |link: &regex::Captures| {
        let words = TAG.replace_all(&link[2], "");
        if words.trim().starts_with("http") || words.trim().is_empty() {
            link[1].to_string()
        } else {
            format!("{words} {}", &link[1])
        }
    });
    let text = BREAK.replace_all(&text, "\n");
    let text = TAG.replace_all(&text, "");
    html_escape::decode_html_entities(&text).replace('\u{a0}', " ")
}
