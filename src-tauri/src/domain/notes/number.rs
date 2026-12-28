//! The number in a result that was meant by what was typed after `[[`, so
//! that a link can show "72.9" and lead to the run it comes from.

/// The first number of `text` that begins with one of `words`; the whole of
/// it, with its sign and percent sign. None when no word begins a number.
pub fn meant(text: &str, words: &[String]) -> Option<String> {
    let is_part = |c: char| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '+' | '%');
    let numbers = text
        .split(|c| !is_part(c))
        .map(|part| part.trim_end_matches(['.', '-', '+']))
        .filter(|part| part.trim_end_matches('%').parse::<f64>().is_ok())
        .filter(|part| part.contains(|c: char| c.is_ascii_digit())); // not "nan"
    let begins = |number: &str| {
        let bare = number.trim_start_matches(['-', '+']);
        let mut typed = words
            .iter()
            .filter(|w| w.contains(|c: char| c.is_ascii_digit()));
        typed.any(|word| number.starts_with(word.as_str()) || bare.starts_with(word.as_str()))
    };
    numbers.into_iter().find(|n| begins(n)).map(String::from)
}

/// Whether `text` has `word`, a number only from its beginning on: "72" is
/// not looked for in "0.372".
pub fn has(text: &str, word: &str) -> bool {
    let is_number = word.starts_with(|c: char| c.is_ascii_digit());
    text.match_indices(word).any(|(at, _)| {
        !is_number || !text[..at].ends_with(|c: char| c.is_ascii_digit() || c == '.')
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_number_is_known_by_its_beginning() {
        let result = "Mean DSC 72.9, small organs +1.7% (p=0.03), lr 3e-4, seed-3. nan";
        let meant = |typed: &str| {
            let words: Vec<String> = typed.split(' ').map(String::from).collect();
            meant(result, &words)
        };
        assert_eq!(meant("72").as_deref(), Some("72.9"));
        assert_eq!(meant("ema 72.9").as_deref(), Some("72.9"));
        assert_eq!(meant("1.7").as_deref(), Some("+1.7%"));
        assert_eq!(meant("0.03").as_deref(), Some("0.03"));
        assert_eq!(meant("3e").as_deref(), Some("3e-4"));
        assert_eq!(meant("2.9"), None);
        assert_eq!(meant("dsc"), None);
        assert_eq!(meant("nan"), None);
    }

    #[test]
    fn a_number_is_not_found_inside_another() {
        assert!(has("loss 0.372, dice 72.9", "72"));
        assert!(has("step72", "72") && has("lr=3e-4", "3e-4"));
        assert!(!has("loss 0.372", "72") && !has("loss 0.72", "72"));
        assert!(has("retrain.py", "train"));
    }
}
