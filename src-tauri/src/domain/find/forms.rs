//! The usual endings of an English word: "threshold" also finds "thresholds"
//! and "thresholding", "remove" also "removed" and "removing". Endings that
//! make another word are left alone: "organ" does not find "organization".
//!
//! NOTE: by rule, without a dictionary, so some forms made here do not exist
//! ("organed"). They find nothing and do no harm. Other languages are found
//! as typed.

/// Words whose forms follow no rule, and some with two spellings.
const FAMILIES: &str = "\
    matrix matrices|vertex vertices vertexes|index indices indexes|appendix appendices|\
    axis axes|criterion criteria|phenomenon phenomena|nucleus nuclei|radius radii|locus loci|\
    stimulus stimuli|bacterium bacteria|medium media|spectrum spectra|optimum optima|\
    maximum maxima|minimum minima|child children|mouse mice|foot feet|datum data|\
    center centre centers centres centered centred|fiber fibre fibers fibres|gray grey|\
    show shows showed shown showing|give gives gave given giving|find finds found finding|\
    lead leads led leading|choose chooses chose chosen choosing|take takes took taken taking|\
    grow grows grew grown growing|make makes made making|hold holds held holding|\
    build builds built building|keep keeps kept keeping|fall falls fell fallen falling|\
    rise rises rose risen rising|drive drives drove driven driving|begin begins began begun|\
    write writes wrote written writing|lose loses lost losing|mean means meant meaning|\
    learn learns learned learnt learning|get gets got getting|run runs ran running|\
    see sees saw seen seeing|know knows knew known|draw draws drew drawn drawing";

fn is_vowel(c: u8) -> bool {
    matches!(c, b'a' | b'e' | b'i' | b'o' | b'u' | b'y')
}

/// How often a vowel follows a consonant: 1 for "plan", 2 for "label".
fn syllables(word: &str) -> usize {
    let mut last = false;
    let begins = |c| {
        let is = is_vowel(c);
        let begins = is && !last;
        last = is;
        begins
    };
    word.bytes().map(begins).filter(|b| *b).count()
}

/// Ends in one vowel and one consonant, as "plan": its forms double that.
fn is_short_end(word: &str) -> bool {
    let ends = |v: u8, c: u8| is_vowel(v) && !is_vowel(c) && !matches!(c, b'w' | b'x');
    match word.as_bytes() {
        [.., a, v, c] => !is_vowel(*a) && ends(*v, *c),
        [v, c] => ends(*v, *c),
        _ => false,
    }
}

fn ends_in(word: &str, endings: &[&str]) -> bool {
    endings.iter().any(|end| word.ends_with(end))
}

/// The words `word` may be a form of, itself first.
fn stems(word: &str) -> Vec<String> {
    let mut stems = vec![word.to_string()];
    let mut add = |stem: String| {
        if stem.len() >= 3 && !stems.contains(&stem) {
            stems.push(stem);
        }
    };
    let start = word
        .strip_suffix("ies")
        .or_else(|| word.strip_suffix("ied"));
    if let Some(start) = start.filter(|s| s.len() >= 2) {
        add(format!("{start}y"));
        return stems;
    }
    // Not "loss", "bias", "analysis".
    if word.ends_with('s') && !ends_in(word, &["ss", "us", "is", "as"]) {
        if let Some(start) = word.strip_suffix("es") {
            let is_single = start.len() >= 4 && ends_in(start, &["as", "us"]); // "bias"
            if is_single || ends_in(start, &["ss", "x", "z", "ch", "sh"]) {
                add(start.to_string());
            }
            if ends_in(word, &["yses", "theses", "gnoses"]) {
                add(format!("{start}is"));
            }
        }
        add(word[..word.len() - 1].to_string());
    }
    let start = word.strip_suffix("ing").or_else(|| {
        let start = word.strip_suffix("ed")?;
        (!start.ends_with('e')).then_some(start) // "speed"
    });
    if let Some(start) = start.filter(|s| syllables(s) > 0) {
        let is_doubled = match start.as_bytes() {
            [.., a, b] => a == b && !is_vowel(*a),
            _ => false,
        };
        // "rating" is of "rate": of "rat" it would be "ratting".
        if !(is_short_end(start) && syllables(start) == 1) {
            add(start.to_string());
        }
        add(match is_doubled {
            true => start[..start.len() - 1].to_string(),
            false => format!("{start}e"),
        });
    }
    stems
}

/// The other spelling: "-ize" for "-ise", "-or" for "-our".
fn respelled(stem: &str) -> Option<String> {
    let swap = |from: &str, to: &str| Some(format!("{}{to}", stem.strip_suffix(from)?));
    if stem.len() < 5 {
        return None;
    }
    swap("isation", "ization")
        .or_else(|| swap("ization", "isation"))
        .or_else(|| swap("ise", "ize"))
        .or_else(|| swap("ize", "ise"))
        .or_else(|| swap("our", "or"))
        .or_else(|| swap("or", "our"))
}

/// The forms of a word of three letters or more.
fn forms_of(stem: &str) -> Vec<String> {
    let cut = |n: usize| &stem[..stem.len() - n];
    let last_two = &stem.as_bytes()[stem.len() - 2..];
    let (before, last) = (last_two[0], last_two[1]);
    let with = |ends: &[&str]| -> Vec<String> {
        let ended = ends.iter().map(|end| format!("{stem}{end}"));
        ended.collect()
    };
    if stem.ends_with("sis") {
        return vec![format!("{}es", cut(2))];
    }
    if last == b'y' && !is_vowel(before) {
        let ends = ["ies", "ied", "ying"];
        return ends.iter().map(|end| format!("{}{end}", cut(1))).collect();
    }
    if stem.ends_with("ing") {
        return with(&["s"]);
    }
    if last == b'e' {
        let cut = if before == b'e' { stem } else { cut(1) };
        let mut forms = with(&["s", "d"]);
        forms.push(format!("{cut}ing"));
        return forms;
    }
    let mut forms = match ends_in(stem, &["s", "x", "z", "ch", "sh"]) {
        true => with(&["es"]),
        false => with(&["s"]),
    };
    let is_short = is_short_end(stem);
    if is_short {
        let double = char::from(last);
        forms.push(format!("{stem}{double}ed"));
        forms.push(format!("{stem}{double}ing"));
    }
    if !is_short || syllables(stem) > 1 {
        forms.extend(with(&["ed", "ing"]));
    }
    forms
}

/// The forms searched with a `word` as `words::words` gives it, itself first.
pub fn forms(word: &str) -> Vec<String> {
    let mut forms = vec![word.to_string()];
    if word.len() < 3 || !word.bytes().all(|b| b.is_ascii_lowercase()) {
        return forms;
    }
    let mut add = |form: String| {
        if !forms.contains(&form) {
            forms.push(form);
        }
    };
    let family = FAMILIES
        .split('|')
        .find(|family| family.split_whitespace().any(|form| form == word));
    if let Some(family) = family {
        family.split_whitespace().for_each(|f| add(f.to_string()));
        return forms;
    }
    for stem in stems(word) {
        for spelling in [respelled(&stem), Some(stem)].into_iter().flatten() {
            forms_of(&spelling).into_iter().for_each(&mut add);
            add(spelling);
        }
    }
    forms
}

#[cfg(test)]
mod tests {
    use super::*;

    fn finds(typed: &str, yes: &str, no: &str) {
        let forms = forms(typed);
        for word in yes.split_whitespace() {
            assert!(
                forms.iter().any(|f| f == word),
                "{typed}: {word} in {forms:?}"
            );
        }
        for word in no.split_whitespace() {
            assert!(!forms.iter().any(|f| f == word), "{typed}: not {word}");
        }
    }

    #[test]
    fn a_word_finds_its_own_forms() {
        finds("threshold", "thresholds thresholding thresholded", "");
        finds("thresholds", "threshold thresholding", "");
        finds("removing", "remove removes removed", "");
        finds("labelled", "label labels labeled labeling", "");
        finds("studies", "study studied studying", "");
        finds("losses", "loss", "lose");
        finds("analyses", "analysis", "");
        finds("hypothesis", "hypotheses", "");
        finds("matrices", "matrix", "");
        finds("bias", "biases biased", "bia");
        finds("biases", "bias", "");
        finds("classes", "class", "");
        finds("optimise", "optimize optimized optimising", "");
        finds("tumour", "tumor tumors", "");
    }

    #[test]
    fn and_no_other_word() {
        finds("organ", "organs", "organize organization organic");
        finds("rate", "rates rated rating", "rat rats");
        finds("rating", "rate", "rat");
        finds("rats", "rat", "rate");
        finds("planned", "plan planning", "plane");
        finds("loss", "losses", "lose los");
        finds("lost", "lose loses", "loss");
        finds("speed", "speeds", "spe");
        finds("this", "", "thi");
        finds("string", "strings", "str stre");
        finds("vit", "", "vi");
        assert_eq!(forms("3d"), ["3d"]);
        assert_eq!(forms("注"), ["注"]);
    }
}
