//! Chinese and Japanese as people type them: full-width signs and numbers in
//! words. The frontend's half is `src/lib/read-day/han.ts`.

/// "３：００　" -> "3:00 ": the full-width forms that stand for ASCII.
pub fn half_width(text: &str) -> String {
    let half = |c: char| match c {
        '\u{ff01}'..='\u{ff5e}' => char::from_u32(c as u32 - 0xfee0).unwrap_or(c),
        '\u{3000}' => ' ',
        _ => c,
    };
    text.chars().map(half).collect()
}

/// A number in a pattern, for `number`.
pub const NUMBER: &str = r"(\d{1,3}|[一二两兩三四五六七八九十]{1,3})";

/// Digits, or words up to 99: "15", "十五", "两".
pub fn number(text: &str) -> Option<u32> {
    if let Ok(n) = text.parse() {
        return Some(n);
    }
    let digit = |s: &str| match s {
        "两" | "兩" => Some(2),
        _ => ["一", "二", "三", "四", "五", "六", "七", "八", "九"]
            .iter()
            .position(|d| *d == s)
            .map(|i| i as u32 + 1),
    };
    match text.split_once('十') {
        None => digit(text),
        Some((tens, ones)) => {
            let tens = if tens.is_empty() { 1 } else { digit(tens)? };
            let ones = if ones.is_empty() { 0 } else { digit(ones)? };
            Some(tens * 10 + ones)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_in_words() {
        let all = ["三", "两", "十", "十五", "二十", "三十一", "08"].map(number);
        assert_eq!(all, [3, 2, 10, 15, 20, 31, 8].map(Some));
        assert_eq!(["", "十十", "一二", "x"].map(number), [None; 4]);
    }

    #[test]
    fn full_width_signs() {
        assert_eq!(half_width("１４：００～Ａ　明日"), "14:00~A 明日");
    }
}
