//! Names a new note or folder may have. Stricter than Linux and macOS: a
//! folder of notes travels between systems, by Git or a cloud drive, and
//! Windows cannot even open some names.

use std::sync::LazyLock;

use regex::Regex;

/// Read by `[[links]]` as something other than a name.
const LINK_SIGNS: &[char] = &['[', ']', '#', '^', '|'];
const FORBIDDEN: &[char] = &['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
const LONGEST: usize = 240; // UTF-16 units; file systems take 255 with the extension

/// Err says what is wrong, for the user. `name` has no extension.
pub fn check(name: &str) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err("a name cannot be empty".into());
    }
    if let Some(sign) = name
        .chars()
        .find(|c| FORBIDDEN.contains(c) || LINK_SIGNS.contains(c))
    {
        return Err(format!("a name cannot have {sign} in it"));
    }
    if name.chars().any(char::is_control) {
        return Err("a name cannot have a line break or a tab in it".into());
    }
    if name.starts_with('.') {
        return Err("a name cannot start with a period, because that hides the file".into());
    }
    if name.ends_with('.') || name.ends_with(' ') || name.starts_with(' ') {
        return Err("a name cannot start or end with a space, or end with a period".into());
    }
    if is_reserved(name) {
        return Err(format!("Windows keeps the name {name} for itself"));
    }
    if name.encode_utf16().count() > LONGEST {
        return Err("this name is too long".into());
    }
    Ok(())
}

/// Device names: Windows opens the device, whatever the extension.
fn is_reserved(name: &str) -> bool {
    let stem = name
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_uppercase();
    if ["CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"].contains(&stem.as_str()) {
        return true;
    }
    let port = stem.strip_prefix("COM").or(stem.strip_prefix("LPT"));
    port.is_some_and(|n| {
        let mut signs = n.chars();
        // The superscripts count as digits too.
        matches!(signs.next(), Some('0'..='9' | '¹' | '²' | '³')) && signs.next().is_none()
    })
}

/// A free name made from `name`: itself, or "name 2", "name 3" ...
pub fn unused(name: &str, taken: impl Fn(&str) -> bool) -> String {
    std::iter::once(name.to_string())
        .chain((2..).map(|n| format!("{name} {n}")))
        .find(|candidate| !taken(candidate))
        .expect("there are endless numbers")
}

static VERSION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r" \((?:your|other) version \d{4}-\d\d-\d\d \d\d\.\d\d\)(?: \d+)?$").unwrap()
});
const ROOM: usize = 200; // bytes for the name itself, of the 255 a file may have

/// A free name for another version of the note `name`: "Plan (your version
/// 2026-12-27 14.05)". Of a version it names the note, not the version, and
/// a long name is cut, so there is always room.
pub fn of_version(name: &str, whose: &str, time: &str, taken: impl Fn(&str) -> bool) -> String {
    let mut name = name;
    while let Some(suffix) = VERSION.find(name).filter(|suffix| suffix.start() > 0) {
        name = &name[..suffix.start()];
    }
    let cut = (0..=name.len().min(ROOM))
        .rev()
        .find(|at| name.is_char_boundary(*at))
        .unwrap_or(0);
    let name = name[..cut].trim_end_matches([' ', '.']);
    unused(&format!("{name} ({whose} version {time})"), taken)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ordinary_names_pass() {
        for name in [
            "Attention",
            "v1.2 results",
            "注意力机制笔记",
            "CONcept",
            "COM10",
            "a & b (2026), é",
        ] {
            assert_eq!(check(name), Ok(()), "{name}");
        }
    }

    #[test]
    fn names_that_break_a_system_or_a_link_do_not() {
        for name in [
            "", "  ", "a/b", "a\\b", "..", ".git", "a:b", "what?", "CON", "nul", "aux.old", "com1",
            "LPT²", "CON .x", "end.", "end ", " start", "a[b]", "a#b", "a|b", "a\nb",
        ] {
            assert!(check(name).is_err(), "{name:?}");
        }
        assert!(check(&"长".repeat(241)).is_err());
    }

    #[test]
    fn a_taken_name_gets_a_number() {
        let taken = ["Untitled", "Untitled 2"];
        assert_eq!(unused("Untitled", |n| taken.contains(&n)), "Untitled 3");
        assert_eq!(unused("Other", |n| taken.contains(&n)), "Other");
    }

    #[test]
    fn a_version_of_a_version_has_one_suffix_and_room() {
        let time = "2026-12-27 14.05";
        let of = |name: &str| of_version(name, "your", time, |_| false);
        assert_eq!(of("Plan"), "Plan (your version 2026-12-27 14.05)");
        assert_eq!(
            of("Plan (other version 2026-01-01 09.00) 3 (your version 2026-01-02 10.00)"),
            "Plan (your version 2026-12-27 14.05)"
        );
        assert!(of(&"长".repeat(85)).len() + " 1000.md".len() < 255);
        assert_eq!(check(&of(&"a.".repeat(120))), Ok(()));
        let taken = |name: &str| name.ends_with(')');
        assert!(of_version("Plan", "other", time, taken).ends_with(") 2"));
    }
}
