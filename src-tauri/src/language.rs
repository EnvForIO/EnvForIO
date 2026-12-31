//! The interface's language, for the few texts Rust shows itself: the dialog
//! when the database does not open, titles of windows, Linux's tray menu.
//! All others are worded by the windows, which ask here which language it is.
//!
//! The texts are those of the frontend, in `locales/`; the list of languages
//! is `locales/languages.json`, and one that is not `ready` is never chosen.
//! A build with VITE_ALL_LANGUAGES=1 has them all, for tests.

use std::collections::{BTreeMap, HashMap};
use std::sync::LazyLock;

use chrono::{Datelike, NaiveDate};
use serde::Deserialize;
use tauri::{AppHandle, Runtime};

use crate::commands::preferences;
use crate::domain::day;

type Texts = HashMap<String, String>;
pub type Values = BTreeMap<String, String>;

const ENGLISH: &str = "en";
const PSEUDO: &str = "en-XA"; // src/i18n/pseudo.ts
const FILES: [(&str, &str); 4] = [
    (ENGLISH, include_str!("../../locales/en.json")),
    ("zh-Hans", include_str!("../../locales/zh-Hans.json")),
    ("zh-Hant", include_str!("../../locales/zh-Hant.json")),
    ("ja", include_str!("../../locales/ja.json")),
];

#[derive(Deserialize)]
struct Listed {
    ready: bool,
}

static LIST: LazyLock<HashMap<String, Listed>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../locales/languages.json"))
        .expect("locales/languages.json")
});
static TEXTS: LazyLock<HashMap<&str, Texts>> = LazyLock::new(|| {
    let read = |file| serde_json::from_str(file).expect("a file in locales/");
    FILES.map(|(tag, file)| (tag, read(file))).into()
});

// ---------------------------------------------------------------------------
// Which one

fn is_offered(tag: &str) -> bool {
    let has_all = option_env!("VITE_ALL_LANGUAGES") == Some("1");
    LIST.get(tag).is_some_and(|l| l.ready || has_all) || (has_all && tag == PSEUDO)
}

/// The system's language as one of ours. Chinese goes by its script, or by
/// where it is written: "zh-CN", "zh-Hant-HK", "zh-MO".
fn ours(locale: &str) -> Option<&'static str> {
    let locale = locale.replace('_', "-").to_lowercase();
    let mut parts = locale.split('-');
    match parts.next()? {
        "en" => Some("en"),
        "ja" => Some("ja"),
        "zh" => {
            let rest: Vec<_> = parts.collect();
            let is_hant = match rest.first() {
                Some(&"hans") => false,
                Some(&"hant") => true,
                _ => rest.iter().any(|p| matches!(*p, "tw" | "hk" | "mo")),
            };
            Some(if is_hant { "zh-Hant" } else { "zh-Hans" })
        }
        _ => None,
    }
}

fn choose(chosen: Option<&str>, system: Option<&str>, offered: impl Fn(&str) -> bool) -> String {
    let system = system.and_then(ours);
    [chosen, system]
        .into_iter()
        .flatten()
        .find(|tag| offered(tag))
        .unwrap_or(ENGLISH)
        .into()
}

/// The one chosen in Settings, else the system's, else English.
pub fn current<R: Runtime>(app: &AppHandle<R>) -> String {
    let chosen = preferences::read(app).and_then(|p| p.language);
    let system = tauri_plugin_os::locale();
    choose(chosen.as_deref(), system.as_deref(), is_offered)
}

// ---------------------------------------------------------------------------
// Days, as `src/lib/day-label.ts` writes them

/// "Tue", "周二", "火曜"
pub fn weekday(language: &str, day: NaiveDate) -> String {
    let i = day.weekday().num_days_from_monday() as usize;
    let of = |names: &str| names.chars().nth(i).unwrap_or_default();
    match language {
        "zh-Hans" => format!("周{}", of("一二三四五六日")),
        "zh-Hant" => format!("週{}", of("一二三四五六日")),
        "ja" => format!("{}曜", of("月火水木金土日")),
        _ => day.format("%a").to_string(),
    }
}

/// "Dec 27" or "12月27日", with the year when it is far from today.
pub fn month_day(language: &str, day: NaiveDate, today: NaiveDate) -> String {
    match language {
        "zh-Hans" | "zh-Hant" | "ja" if day::is_far(day, today) => {
            day.format("%Y年%-m月%-d日").to_string()
        }
        "zh-Hans" | "zh-Hant" | "ja" => day.format("%-m月%-d日").to_string(),
        _ => day::month_day(day, today),
    }
}

// ---------------------------------------------------------------------------
// Its texts

/// The text, in English where the language does not have it yet.
pub fn text(language: &str, key: &str, values: &Values) -> String {
    let of = |tag| TEXTS.get(tag).and_then(|texts| texts.get(key));
    let Some(text) = of(language).or_else(|| of(ENGLISH)) else {
        debug_assert!(false, "no text {key} in locales/en.json");
        return key.into();
    };
    fill(text, values)
}

/// Puts the values in, each once: one that has "{{" in it is not looked into.
fn fill(text: &str, values: &Values) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some((before, after)) = rest.split_once("{{") {
        let (name, next) = after.split_once("}}").unwrap_or((after, ""));
        out.push_str(before);
        out.push_str(values.get(name).map_or("", String::as_str));
        rest = next;
    }
    out + rest
}

pub fn has(key: &str) -> bool {
    TEXTS[ENGLISH].contains_key(key)
}

pub fn english(key: &str, values: &Values) -> String {
    text(ENGLISH, key, values)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_systems_language_is_one_of_ours() {
        for (locale, tag) in [
            ("en-GB", "en"),
            ("zh-CN", "zh-Hans"),
            ("zh-SG", "zh-Hans"),
            ("zh", "zh-Hans"),
            ("zh-TW", "zh-Hant"),
            ("zh-HK", "zh-Hant"),
            ("zh-MO", "zh-Hant"),
            ("zh-Hant-CN", "zh-Hant"),
            ("zh-Hans-HK", "zh-Hans"),
            ("zh_TW", "zh-Hant"),
            ("ja-JP", "ja"),
        ] {
            assert_eq!(ours(locale), Some(tag), "{locale}");
        }
        assert_eq!(ours("fr-FR"), None);
    }

    #[test]
    fn the_choice_counts_before_the_system() {
        let all = |_: &str| true;
        assert_eq!(choose(Some("ja"), Some("zh-CN"), all), "ja");
        assert_eq!(choose(None, Some("zh-CN"), all), "zh-Hans");
        assert_eq!(choose(None, Some("fr-FR"), all), "en");
        assert_eq!(choose(None, None, all), "en");
        // Not translated yet, whoever asks for it.
        let english = |tag: &str| tag == "en";
        assert_eq!(choose(Some("ja"), Some("zh-CN"), english), "en");
    }

    #[test]
    fn days_in_each_language() {
        let day = |text: &str| -> NaiveDate { text.parse().unwrap() };
        let (tuesday, today) = (day("2027-01-05"), day("2026-12-28"));
        let say = |tag| {
            let (near, far) = (tuesday, day("2025-12-05"));
            [
                weekday(tag, tuesday),
                month_day(tag, near, today),
                month_day(tag, far, today),
            ]
        };
        assert_eq!(say("en"), ["Tue", "Jan 5", "Dec 5, 2025"]);
        assert_eq!(say("zh-Hans"), ["周二", "1月5日", "2025年12月5日"]);
        assert_eq!(say("zh-Hant"), ["週二", "1月5日", "2025年12月5日"]);
        assert_eq!(say("ja"), ["火曜", "1月5日", "2025年12月5日"]);
    }

    #[test]
    fn every_listed_language_has_a_file() {
        let files = FILES.map(|(tag, _)| tag);
        assert_eq!(LIST.len(), files.len());
        assert!(files.iter().all(|tag| LIST.contains_key(*tag)));
        assert_eq!(TEXTS.len(), files.len());
    }

    #[test]
    fn texts_fall_back_to_english_and_keep_what_is_put_in() {
        let values = Values::from([("m".into(), "{{m}}".into())]);
        assert_eq!(text("zh-Hans", "duration.minutes", &values), "{{m}}分钟");
        // No file has it: the made-up language, or a key not translated yet.
        assert_eq!(text(PSEUDO, "menu.view", &Values::new()), "View");
    }
}
