//! What a venue's name tells: a conference or a journal, and who takes its
//! papers. What is not known stays unknown; the user then says it.

use super::venue_table::{ACM, BEGINS, IEEE, NAMES, PUBLISHER_SITES, SHORT, SITES};
use crate::entity::submission::{VenueGuess, VenueKind};

/// Small letters and digits, by single spaces: "RA-L (2027)" is "ra l 2027",
/// "ICLR'27" and "ICLR27" are "iclr 27".
pub fn words(name: &str) -> String {
    let mut out = String::new();
    let mut last = ' ';
    for c in name.to_lowercase().replace('&', " and ").chars() {
        let c = if c.is_alphanumeric() { c } else { ' ' };
        if last.is_alphabetic() && c.is_ascii_digit() {
            out.push(' ');
        }
        if c != ' ' || last != ' ' {
            out.push(c);
        }
        last = c;
    }
    out.trim().to_string()
}

fn is_year(word: &str) -> bool {
    word.parse::<u32>().is_ok_and(|n| match word.len() {
        2 => (10..70).contains(&n),
        4 => (1990..2100).contains(&n),
        _ => false,
    })
}

/// The same for every year of it: "aamas" for "AAMAS 2027".
pub fn series(name: &str) -> String {
    let words = words(name);
    let kept: Vec<&str> = words.split(' ').filter(|word| !is_year(word)).collect();
    kept.join(" ")
}

fn year(name: &str) -> Option<u32> {
    let words = words(name);
    let year = words.split(' ').rfind(|word| is_year(word))?;
    year.parse::<u32>().ok().map(|year| year % 100)
}

fn years_agree(a: &str, b: &str) -> bool {
    year(a).zip(year(b)).is_none_or(|(a, b)| a == b)
}

/// One venue in one year; where only one name has a year, that one.
pub fn is_same(a: &str, b: &str) -> bool {
    let name = series(a);
    !name.is_empty() && name == series(b) && years_agree(a, b)
}

/// Is `venue` named in a longer text: "Haptics paper, ICRA 2027"?
pub fn is_named(text: &str, venue: &str) -> bool {
    let name = series(venue);
    !name.is_empty() && has(&words(text), &name) && years_agree(text, venue)
}

fn has(name: &str, words: &str) -> bool {
    format!(" {name} ").contains(&format!(" {words} "))
}

fn has_any(name: &str, words: &[&str]) -> bool {
    words.iter().any(|word| has(name, word))
}

fn kind_by_words(name: &str) -> Option<VenueKind> {
    // "Proceedings of the ACM on ..." is a journal; its words do not say so.
    let conference = ["conference", "symposium", "workshop", "conf", "congress"];
    let journal = [
        "transactions",
        "trans",
        "journal",
        "letters",
        "magazine",
        "access",
    ];
    if has_any(name, &conference) {
        Some(VenueKind::Conference)
    } else if has_any(name, &journal) {
        Some(VenueKind::Journal)
    } else {
        None
    }
}

/// What the name alone tells; `site` only where there is one for all.
pub fn guess(venue: &str) -> VenueGuess {
    let name = series(venue);
    let (kind, publisher) = from_tables(&name);
    let of_venue = SITES.iter().find(|(_, names)| has_any(&name, names));
    let of_publisher = PUBLISHER_SITES.iter().find(|(p, _)| *p == publisher);
    let site = match (of_venue, of_publisher) {
        // A workshop has its own.
        _ if has(&name, "workshop") => "",
        (Some((site, _)), _) | (None, Some((_, site))) => site,
        (None, None) => "",
    };
    VenueGuess {
        kind,
        publisher: publisher.into(),
        site: site.into(),
    }
}

fn from_tables(name: &str) -> (Option<VenueKind>, &'static str) {
    let short = name.strip_prefix("the ").unwrap_or(name);
    for (kind, publisher, names) in NAMES {
        if names.contains(&name) || names.contains(&short) {
            return (Some(*kind), publisher);
        }
    }
    // Workshops of a conference go their own ways.
    if has(name, "workshop") {
        return (Some(VenueKind::Conference), "");
    }
    let known = SHORT
        .iter()
        .find(|(_, _, names)| has_any(name, names))
        .map(|(kind, publisher, _)| (*kind, *publisher));
    let said = kind_by_words(name);
    for publisher in [IEEE, ACM] {
        if has(name, &publisher.to_lowercase()) {
            let kind = said.or(known.map(|(kind, _)| kind));
            // "ACM/IEEE HRI", "IEEE/CVF CVPR" at OpenReview: not theirs alone.
            let both = has(name, "ieee") && has(name, "acm");
            return match known {
                Some((_, known)) => (kind, known_or(known, publisher, both)),
                None => (kind, if both { "" } else { publisher }),
            };
        }
    }
    if let Some((kind, publisher)) = known {
        return (Some(kind), publisher);
    }
    let begins = BEGINS.iter().find(|(start, _)| {
        name.starts_with(start) || short.starts_with(start) || name == start.trim_end()
    });
    match begins {
        Some((_, publisher)) => (Some(VenueKind::Journal), publisher),
        None => (said, ""),
    }
}

fn known_or(known: &'static str, named: &'static str, both: bool) -> &'static str {
    match known {
        "" if both => "",
        "" => named,
        known => known,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use VenueKind::{Conference, Journal};

    #[test]
    fn years_and_signs_do_not_matter() {
        assert_eq!(words("  IEEE RA-L (2027)"), "ieee ra l 2027");
        for name in ["AAMAS 2027", "aamas'27", "AAMAS27", "AAMAS"] {
            assert_eq!(series(name), "aamas");
        }
        assert_eq!(series("Computers & Graphics"), "computers and graphics");
        assert_eq!(series("Proceedings 100"), "proceedings 100"); // no year
    }

    #[test]
    fn the_same_venue_in_other_words() {
        assert!(is_same("aamas'27", "AAMAS 2027") && is_same("AAMAS", "AAMAS 2027"));
        assert!(!is_same("AAMAS 2026", "AAMAS 2027") && !is_same("", ""));
        assert!(!is_same("2027", "2027"));
        assert!(is_named("Haptics paper, ICRA 2027", "ICRA"));
        assert!(!is_named("Haptics paper, ICRA 2027", "ICRA 2026"));
        assert!(!is_named("Dramatic paper", "RA-L"));
    }

    #[test]
    fn knows_the_usual_ones() {
        let cases = [
            ("ICLR 2027", Some(Conference), "OpenReview"),
            ("NeurIPS'26", Some(Conference), "OpenReview"),
            ("ICML2027", Some(Conference), "OpenReview"),
            ("AAMAS 2027", Some(Conference), "OpenReview"),
            ("ACL ARR May 2026", Some(Conference), "OpenReview"),
            ("TMLR", Some(Journal), "OpenReview"),
            ("IEEE/CVF CVPR 2027", Some(Conference), "OpenReview"),
            ("IEEE RA-L", Some(Journal), "IEEE"),
            ("ICRA 2027", Some(Conference), "IEEE"),
            ("IEEE Transactions on Haptics", Some(Journal), "IEEE"),
            ("IEEE Trans. Med. Imaging", Some(Journal), "IEEE"),
            ("IEEE Access", Some(Journal), "IEEE"),
            (
                "IEEE World Haptics Conference 2027",
                Some(Conference),
                "IEEE",
            ),
            ("ACM Transactions on Graphics", Some(Journal), "ACM"),
            ("CHI 2027", Some(Conference), "ACM"),
            ("MICCAI 2027", Some(Conference), "Springer Nature"),
            ("Medical Image Analysis", Some(Journal), "Elsevier"),
            ("Pattern Recognition", Some(Journal), "Elsevier"),
            (
                "Nature Machine Intelligence",
                Some(Journal),
                "Springer Nature",
            ),
            ("npj Digital Medicine", Some(Journal), "Springer Nature"),
            ("Scientific Reports", Some(Journal), "Springer Nature"),
            ("Advanced Robotics", Some(Journal), "Taylor & Francis"),
            ("Journal of Field Robotics", Some(Journal), "Wiley"),
            (
                "The International Journal of Robotics Research",
                Some(Journal),
                "SAGE",
            ),
            ("Science Robotics", Some(Journal), "AAAS"),
        ];
        for (name, kind, publisher) in cases {
            let guess = guess(name);
            assert_eq!(
                (guess.kind, guess.publisher.as_str()),
                (kind, publisher),
                "{name}"
            );
        }
    }

    #[test]
    fn a_site_is_given_only_when_it_is_certain() {
        let site = |name| guess(name).site;
        assert_eq!(site("ICLR 2027"), "https://openreview.net");
        assert_eq!(site("IEEE RA-L"), "https://ras.papercept.net");
        assert_eq!(site("ICRA 2027"), "https://ras.papercept.net");
        assert_eq!(site("CHI 2027"), "https://new.precisionconference.com");
        for name in [
            "IEEE Transactions on Haptics",
            "Medical Image Analysis",
            "ICRA 2027 Workshop",
        ] {
            assert_eq!(site(name), "", "{name}");
        }
    }

    #[test]
    fn what_is_not_known_stays_unknown() {
        let cases = [
            ("", None, ""),
            ("Some Venue", None, ""),
            ("IEEE", None, "IEEE"),
            ("ACM/IEEE HRI 2027", Some(Conference), ""),
            ("ICLR 2027 Workshop on Agents", Some(Conference), ""),
            ("Journal of Small Things", Some(Journal), ""),
            ("Conference on Small Things", Some(Conference), ""),
            ("Science Fiction Studies", None, ""),
            ("Catalog", None, ""), // not LoG
        ];
        for (name, kind, publisher) in cases {
            let guess = guess(name);
            assert_eq!(
                (guess.kind, guess.publisher.as_str()),
                (kind, publisher),
                "{name}"
            );
        }
    }
}
