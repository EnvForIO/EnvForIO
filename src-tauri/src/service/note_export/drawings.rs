//! The diagrams of a note as picture files beside the LaTeX. The window has
//! drawn them (`note-editor/diagrams/print.ts`); here they get a name and are
//! made ready to be written.
//!
//! A picture may only take the place of one that an earlier export of the
//! same file wrote and nobody has changed since. To know it again, each has a
//! chunk of its own: the name of the .tex and what the picture was. By the
//! PNG standard (the capital at its end) a program that changes the picture
//! has to leave that chunk out; one that does not is found out by the sum.

use std::fs;
use std::path::{Path, PathBuf};

use flate2::Crc;
use serde::Deserialize;
use specta::Type;

use crate::domain::notes::text::version;
use crate::errors::{AppError, AppResult};

const SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";
const HEAD: usize = 33; // bytes of the signature and the first chunk, IHDR
const OURS: &[u8; 4] = b"enVF";
const DOTS_PER_METRE: f64 = 96.0 / 0.0254; // of a px in CSS
const MOST: usize = 10_000; // names to try
/// Px of CSS a side. LaTeX stops at a picture of 16,384 pt, 21,845 px, also
/// when it is to be drawn smaller; so a longer one says that it is this long.
const LONGEST: f64 = 13_000.0;

/// A diagram that could be drawn.
#[derive(Debug, Clone, Deserialize, Type)]
pub struct DrawnDiagram {
    /// As `diagrams` gave it.
    pub source: String,
    pub width: u32, // px of CSS
    pub height: u32,
    /// Base64. Not needed to look what an export would do.
    pub png: Option<String>,
}

fn u32_at(bytes: &[u8], at: usize) -> Option<u32> {
    let four = bytes.get(at..at + 4)?;
    Some(u32::from_be_bytes(four.try_into().ok()?))
}

fn chunk(name: &[u8; 4], data: &[u8]) -> Vec<u8> {
    let mut out = (data.len() as u32).to_be_bytes().to_vec();
    out.extend_from_slice(name);
    out.extend_from_slice(data);
    let mut sum = Crc::new();
    sum.update(&out[4..]);
    out.extend_from_slice(&sum.sum().to_be_bytes());
    out
}

/// Of the picture without the chunk, for the file `tex`.
fn sign(head: &[u8], rest: &[u8], tex: &str) -> Vec<u8> {
    format!("{:x} {:x} {tex}", version(head), version(rest)).into_bytes()
}

/// `png` as it is written: with its size on paper, and signed.
fn signed(png: &[u8], width: u32, tex: &str) -> Option<Vec<u8>> {
    if !png.starts_with(SIGNATURE) || png.get(12..16) != Some(b"IHDR") {
        return None;
    }
    let dots = u32_at(png, 16).filter(|dots| *dots > 0)?;
    let (head, rest) = png.split_at_checked(HEAD)?;
    let a_px = f64::from(dots) / f64::from(width.max(1));
    let longest = f64::from(dots.max(u32_at(png, 20)?)) / a_px;
    let per_metre = a_px * (longest / LONGEST).max(1.0) * DOTS_PER_METRE;
    let mut size = (per_metre.round() as u32).to_be_bytes().repeat(2);
    size.push(1); // the unit is the metre
    let rest = [chunk(b"pHYs", &size), rest.to_vec()].concat();
    let ours = chunk(OURS, &sign(head, &rest, tex));
    Some([head.to_vec(), ours, rest].concat())
}

/// Whether these bytes are a picture that an export to `tex` wrote.
pub fn is_ours(bytes: &[u8], tex: &str) -> bool {
    let whose = || {
        let long = u32_at(bytes, HEAD)? as usize;
        let data = HEAD + 8;
        let said = bytes.get(data..data.checked_add(long)?)?;
        let rest = bytes.get(data + long + 4..)?;
        let is_named = bytes.get(HEAD + 4..data) == Some(OURS);
        Some(is_named && said == sign(&bytes[..HEAD], rest, tex))
    };
    bytes.starts_with(SIGNATURE) && whose() == Some(true)
}

/// Whether an export to `tex` may write to `path`.
fn is_free(path: &Path, tex: &str) -> bool {
    match fs::symlink_metadata(path) {
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
        Ok(meta) => meta.is_file() && fs::read(path).is_ok_and(|old| is_ours(&old, tex)),
    }
}

/// `<name>-diagram-1.png` and so on, each where nothing else is.
pub struct Names<'a> {
    pub folder: &'a Path,
    pub name: &'a str,
    pub tex: &'a str,
    pub last: usize, // the number given out last
}

impl Names<'_> {
    pub fn next(&mut self) -> Option<PathBuf> {
        while self.last < MOST {
            self.last += 1;
            let name = format!("{}-diagram-{}.png", self.name, self.last);
            let path = self.folder.join(name);
            if is_free(&path, self.tex) {
                return Some(path);
            }
        }
        None
    }
}

/// The file of a drawing.
pub fn bytes(drawing: &DrawnDiagram, tex: &str) -> AppResult<Vec<u8>> {
    let png = drawing.png.as_deref().and_then(from_base64);
    let ready = png.and_then(|png| signed(&png, drawing.width, tex));
    ready.ok_or_else(|| AppError::fault("a diagram is sent as a PNG"))
}

fn from_base64(text: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let (mut bits, mut count) = (0u32, 0);
    for c in text.trim_end_matches('=').bytes() {
        let six = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        bits = (bits << 6) | u32::from(six);
        count += 6;
        if count >= 8 {
            count -= 8;
            out.push((bits >> count) as u8);
        }
    }
    Some(out)
}

#[cfg(test)]
pub mod tests {
    use super::*;

    /// 4 dots wide, 2 high; nothing in it but the frame of a PNG.
    pub fn some_png() -> Vec<u8> {
        let mut size = [4u32.to_be_bytes(), 2u32.to_be_bytes()].concat();
        size.extend([8, 2, 0, 0, 0]);
        let parts = [chunk(b"IHDR", &size), chunk(b"IEND", b"")].concat();
        [SIGNATURE, &parts].concat()
    }

    pub fn to_base64(bytes: &[u8]) -> String {
        const SIGNS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut out = String::new();
        for three in bytes.chunks(3) {
            let bits = (0..3).fold(0u32, |bits, i| {
                (bits << 8) | u32::from(*three.get(i).unwrap_or(&0))
            });
            for i in 0..4 {
                let six = (bits >> (18 - 6 * i)) & 63;
                out.push(match i <= three.len() {
                    true => char::from(SIGNS[six as usize]),
                    false => '=',
                });
            }
        }
        out
    }

    #[test]
    fn bytes_arrive_as_they_were() {
        for bytes in [
            &b""[..],
            b"a",
            b"ab",
            b"abc",
            &[0, 255, 254, 63, 62, 1, 128],
        ] {
            assert_eq!(from_base64(&to_base64(bytes)).unwrap(), bytes);
        }
        assert_eq!(from_base64("aGk=").unwrap(), b"hi");
        assert!(from_base64("a b").is_none());
    }

    #[test]
    fn a_picture_knows_whose_it_is() {
        let ours = signed(&some_png(), 2, "a.tex").unwrap();
        assert!(is_ours(&ours, "a.tex"));
        assert!(!is_ours(&ours, "b.tex"));
        assert!(!is_ours(&some_png(), "a.tex"));
        // 2 dots a px are 192 an inch.
        let at = ours.windows(4).position(|w| w == b"pHYs").unwrap();
        assert_eq!(u32_at(&ours, at + 4), Some(7559));
        // 4 dots for 26,000 px: LaTeX could not hold it, so half as long.
        let long = signed(&some_png(), 26_000, "a.tex").unwrap();
        let size = f64::from(u32_at(&long, at + 4).unwrap());
        let exact = 4.0 / LONGEST * DOTS_PER_METRE;
        assert!((size - exact).abs() <= 0.5, "{size} {exact}");
        for at in 0..ours.len() {
            let mut changed = ours.clone();
            changed[at] ^= 1;
            // Its own sum is the only thing that is not looked at.
            let long = u32_at(&ours, HEAD).unwrap() as usize;
            let sum = HEAD + 8 + long..HEAD + 12 + long;
            assert_eq!(is_ours(&changed, "a.tex"), sum.contains(&at), "{at}");
            assert!(!is_ours(&ours[..at], "a.tex"));
        }
    }

    #[test]
    fn what_is_no_png_is_refused() {
        for png in [&b""[..], b"GIF89a", SIGNATURE, &some_png()[..20]] {
            assert!(signed(png, 2, "a.tex").is_none());
        }
    }
}
