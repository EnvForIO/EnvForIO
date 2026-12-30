//! A note's bytes as text, and changed text back as bytes that differ from
//! the old ones only where the text does. The editor always gets lines that
//! end in \n; the file keeps its byte order mark and its line ends, even
//! mixed ones.

const BOM: &[u8] = b"\xef\xbb\xbf";

/// Names the exact content of a file (FNV-1a, 64 bit). To notice changes,
/// not to withstand someone making two files with the same one.
pub fn version(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf2_9ce4_8422_2325, |hash, byte| {
        (hash ^ u64::from(*byte)).wrapping_mul(0x0100_0000_01b3)
    })
}

/// None when the bytes are not UTF-8: such a file is left alone.
pub fn decode(bytes: &[u8]) -> Option<String> {
    let text = std::str::from_utf8(bytes.strip_prefix(BOM).unwrap_or(bytes)).ok()?;
    // Unusual, and splitting lines at it would not bring it back.
    if text.contains('\0') {
        return None;
    }
    Some(if text.contains('\r') {
        text.replace("\r\n", "\n").replace('\r', "\n")
    } else {
        text.to_string()
    })
}

/// What a file has beside its text: the byte order mark and the usual line
/// end. Short, and enough to be the `old` of `encode`.
pub fn form(bytes: &[u8]) -> String {
    let rest = bytes.strip_prefix(BOM);
    let text = std::str::from_utf8(rest.unwrap_or(bytes)).unwrap_or_default();
    let mark = if rest.is_some() { "\u{feff}" } else { "" };
    let end = match usual_end(&lines(text)) {
        "\n" => "",
        end => end,
    };
    format!("{mark}{end}")
}

/// `text` as the new content of a file that holds `old`.
pub fn encode(old: &[u8], text: &str) -> Vec<u8> {
    let had_bom = old.starts_with(BOM);
    let old = std::str::from_utf8(old.strip_prefix(BOM).unwrap_or(old)).unwrap_or_default();
    let mut out = Vec::with_capacity(text.len() + 64);
    if had_bom {
        out.extend_from_slice(BOM);
    }
    if !old.contains('\r') {
        out.extend_from_slice(text.as_bytes());
        return out;
    }

    let old_lines = lines(old);
    let new_lines: Vec<&str> = text.split('\n').collect();
    let usual = usual_end(&old_lines);
    // Lines that stay keep their own end, counted from the top and, for
    // what is below the change, from the bottom. With as many lines as
    // before (links updated here and there) every line keeps its own.
    // NOTE: with a line more or less, those between two changes get the
    // usual end; that shows only in files with mixed ones.
    let shorter = old_lines.len().min(new_lines.len());
    let top = (0..shorter)
        .take_while(|&i| old_lines[i].0 == new_lines[i])
        .count();
    let bottom = (1..=shorter - top)
        .take_while(|&i| old_lines[old_lines.len() - i].0 == new_lines[new_lines.len() - i])
        .count();
    for (i, line) in new_lines.iter().enumerate() {
        out.extend_from_slice(line.as_bytes());
        if i + 1 == new_lines.len() {
            break; // what follows the last line end has none
        }
        let below = new_lines.len() - i;
        let end = if i < top || new_lines.len() == old_lines.len() {
            old_lines[i].1
        } else if below <= bottom {
            old_lines[old_lines.len() - below].1
        } else {
            usual
        };
        // The old last line had no end.
        out.extend_from_slice(if end.is_empty() { usual } else { end }.as_bytes());
    }
    out
}

/// The lines, each with what ends it; the last one with "".
fn lines(text: &str) -> Vec<(&str, &str)> {
    let mut all = Vec::new();
    let mut rest = text;
    while let Some(at) = rest.find(['\r', '\n']) {
        let length = if rest[at..].starts_with("\r\n") { 2 } else { 1 };
        all.push((&rest[..at], &rest[at..at + length]));
        rest = &rest[at + length..];
    }
    all.push((rest, ""));
    all
}

fn usual_end<'a>(lines: &[(&str, &'a str)]) -> &'a str {
    let count = |end: &str| lines.iter().filter(|(_, e)| *e == end).count();
    let ends = ["\n", "\r\n", "\r"];
    ends.into_iter()
        .rev()
        .max_by_key(|end| count(end))
        .unwrap_or("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn edited(old: &str, change: impl Fn(String) -> String) -> String {
        let text = decode(old.as_bytes()).unwrap();
        String::from_utf8(encode(old.as_bytes(), &change(text))).unwrap()
    }

    #[test]
    fn unchanged_text_gives_the_same_bytes() {
        for old in [
            "",
            "one",
            "one\ntwo\n",
            "one\r\ntwo\r\n",
            "\u{feff}one\r\ntwo",
            "mixed\r\nends\nin\rone\n\r\nfile\r\n",
            "公式\r\n$x$",
        ] {
            assert_eq!(edited(old, |t| t), old, "{old:?}");
        }
    }

    #[test]
    fn a_change_keeps_the_line_ends_around_it() {
        assert_eq!(edited("a\r\nb\r\n", |t| t + "c\n"), "a\r\nb\r\nc\r\n");
        assert_eq!(
            edited("a\nb\r\nc\r\nd\r\ne\n", |t| t.replace('c', "x\ny")),
            "a\nb\r\nx\r\ny\r\nd\r\ne\n"
        );
        assert_eq!(
            edited("a\r\nb\nc\n", |t| t.replace(['a', 'c'], "x")),
            "x\r\nb\nx\n"
        );
        assert_eq!(edited("a\r\nb", |t| t + "\nc"), "a\r\nb\r\nc");
        assert_eq!(edited("a\r\nb\r\n", |_| String::new()), "");
        assert_eq!(
            edited("\u{feff}a\n", |t| t.replace('a', "b")),
            "\u{feff}b\n"
        );
    }

    #[test]
    fn a_text_can_be_put_back_in_the_form_its_file_had() {
        for old in [
            "one\n\ntwo\n",
            "one\r\n\r\ntwo",
            "\u{feff}\r\none\r\n",
            "\u{feff}one",
            "\rone\r",
        ] {
            let form = form(old.as_bytes());
            assert!(form.len() < 6);
            let text = decode(old.as_bytes()).unwrap();
            assert_eq!(encode(form.as_bytes(), &text), old.as_bytes(), "{old:?}");
        }
    }

    #[test]
    fn other_encodings_are_not_text() {
        assert_eq!(decode(b"\xb9\xab\xca\xbd"), None); // GBK
        assert_eq!(decode(b"\xff\xfea\0"), None); // UTF-16
    }
}
