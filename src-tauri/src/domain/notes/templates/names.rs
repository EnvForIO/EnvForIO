//! What somebody typed, a run's title say, as the name of a file or folder
//! that every system takes and a `[[link]]` can name (`notes::name`).

use crate::domain::notes::name::check;

/// Bytes. File systems take 255 in all, and a number may have to follow.
const LONGEST: usize = 160;

/// "" when nothing is left.
pub fn file_name(text: &str) -> String {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let text = text.replace(": ", " - ");
    let mut name = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '/' | '\\' | '|' | ':' => name.push('-'),
            '"' => name.push('\''),
            '[' => name.push('('),
            ']' => name.push(')'),
            '<' | '>' | '?' | '*' | '#' | '^' => {}
            c if c.is_control() => {}
            c => name.push(c),
        }
    }
    let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
    let name = cut(name.trim_start_matches(['.', ' ']));
    let name = name.trim_end_matches([' ', '.']);
    match name.is_empty() || check(name).is_ok() {
        true => name.to_string(),
        // The name of a device, as `CON`.
        false => format!("{} note", name.split('.').next().unwrap_or_default().trim()),
    }
}

/// At the end of a word, if one ends in the second half.
fn cut(name: &str) -> &str {
    if name.len() <= LONGEST {
        return name;
    }
    let end = (0..=LONGEST).rev().find(|at| name.is_char_boundary(*at));
    let short = &name[..end.unwrap_or(0)];
    match short.rfind(' ').filter(|at| *at > LONGEST / 2) {
        Some(at) if !name[short.len()..].starts_with(' ') => &short[..at],
        _ => short,
    }
}

/// The same for each part of `Meetings/2026`.
pub fn folder_path(text: &str) -> String {
    let parts = text.split(['/', '\\']).map(file_name);
    let parts: Vec<_> = parts.filter(|part| !part.is_empty()).collect();
    parts.join("/")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_title_becomes_a_name_that_every_system_takes() {
        for (title, name) in [
            (
                "BERT: Pre-training of [Deep] Transformers",
                "BERT - Pre-training of (Deep) Transformers",
            ),
            ("lr=3e-4 | wd=0.1 / seed 3", "lr=3e-4 - wd=0.1 - seed 3"),
            ("Is it \"small\"?", "Is it 'small'"),
            ("a\nb\t c", "a b c"),
            ("  ..hidden. ", "hidden"),
            ("con", "con note"),
            ("AUX.txt", "AUX note"),
            ("?*#", ""),
            ("阈值实验：种子 3", "阈值实验：种子 3"),
        ] {
            assert_eq!(file_name(title), name, "{title:?}");
        }
    }

    #[test]
    fn whatever_is_typed_gives_a_name_that_can_be_used() {
        let signs = "aZ9 .:/\\|<>?*\"'[]#^$%&{}\n\t\0～长é-_=+COMNULPRN1";
        let signs: Vec<char> = signs.chars().collect();
        let mut seed = 7_u64;
        for _ in 0..20_000 {
            let mut next = || {
                seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
                (seed >> 33) as usize
            };
            let length = next() % 12;
            let title: String = (0..length).map(|_| signs[next() % signs.len()]).collect();
            let name = file_name(&title);
            assert!(
                name.is_empty() || check(&name).is_ok(),
                "{title:?} {name:?}"
            );
        }
    }

    #[test]
    fn a_long_title_is_cut_at_a_word() {
        let long = file_name(&"boundary loss ".repeat(40));
        assert!(
            long.len() <= LONGEST && long.ends_with(['y', 's']),
            "{long}"
        );
        let long = file_name(&"长".repeat(300));
        assert_eq!(long.chars().count(), LONGEST / 3);
    }

    #[test]
    fn a_folder_stays_in_the_notes_folder() {
        assert_eq!(folder_path("Meetings/2026"), "Meetings/2026");
        assert_eq!(folder_path("../.git//a: b/"), "git/a - b");
        assert_eq!(folder_path("C:\\Windows"), "C-/Windows");
    }
}
