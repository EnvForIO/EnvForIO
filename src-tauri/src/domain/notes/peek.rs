//! The beginning of a note, for the card that shows where a link leads.
//!
//! Notable rules:
//! - a link to a heading shows what is below it, up to the next one that is
//!   not; when there is no such heading, the note from the top
//! - the properties some editors keep between `---` at the top are left out
//! - cut where a paragraph ends, or a line or word, and never inside `$$` or
//!   `\begin{align}`

use super::equations;
use super::formulas::{self, telling::commands, Block};
use super::headings::{find, read, section, Heading};
use super::links::Areas;
use super::properties;

const LONGEST: usize = 600; // characters

/// The text, and the words of the heading it is from.
pub fn beginning(text: &str, heading: Option<&str>) -> (String, Option<String>) {
    let found = heading.and_then(|heading| {
        let all = read(text);
        let words: Vec<Heading> = all.iter().map(|(heading, _)| heading.clone()).collect();
        let index = find(&words, heading)?;
        Some((section(text, &all, index), words[index].words.clone()))
    });
    let (text, heading) = match found {
        Some((text, heading)) => (text, Some(heading)),
        None => (without_properties(text), None),
    };
    (cut(text.trim_start_matches(['\r', '\n'])), heading)
}

/// The commands that `shown`, a part of the note, needs from above it.
pub fn definitions(text: &str, shown: &str) -> String {
    let mut found: Vec<String> = Vec::new();
    if !shown.contains('\\') {
        return String::new();
    }
    let above = text.find(shown).unwrap_or(0);
    let mut used: Vec<String> = commands(shown).into_iter().map(str::to_string).collect();
    let all = equations::definitions(&text[..above]);
    // From the last one up: one can need another that stands before it.
    for definition in all.iter().rev() {
        let names = commands(definition);
        if names
            .get(1)
            .is_some_and(|name| used.iter().any(|u| u == name))
        {
            used.extend(names.into_iter().skip(2).map(str::to_string));
            found.push(definition.clone());
        }
    }
    found.reverse();
    found.join("\n")
}

fn without_properties(text: &str) -> &str {
    &text[properties::end(text)..]
}

fn cut(text: &str) -> String {
    let Some((end, _)) = text.char_indices().nth(LONGEST) else {
        return text.trim_end().to_string();
    };
    let start = &text[..end];
    let far = end / 2; // a paragraph that ends before this leaves too little
    let end = ["\n\n", "\n", " "]
        .iter()
        .filter_map(|sign| start.rfind(sign))
        .find(|at| *at > far)
        .unwrap_or(end);
    let start = &start[..end];
    // An open $$ would show as its source.
    let start = match start.matches("$$").count() % 2 {
        1 => &start[..start.rfind("$$").unwrap_or(end)],
        _ => start,
    };
    let formulas = formulas::find(text, &Areas::of(text).without_formulas);
    let is_cut = |f: &&Block| f.whole.contains(&(start.len().saturating_sub(1)));
    let cut = formulas
        .iter()
        .find(|f| f.whole.end > start.len() && is_cut(f));
    let start = cut.map_or(start, |formula| &start[..formula.whole.start]);
    start.trim_end().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn top(text: &str) -> String {
        beginning(text, None).0
    }

    #[test]
    fn begins_at_the_heading() {
        let note = "top\n```\n# Method\n```\n## Method ##\nhere\n### Loss\nbelow\n";
        let at = |heading: &str| beginning(note, Some(heading));
        let found = |text: &str, words: &str| (text.to_string(), Some(words.to_string()));
        assert_eq!(at("method"), found("here\n### Loss\nbelow", "Method"));
        assert_eq!(at("Method#Loss"), found("below", "Loss"));
        assert_eq!(at("Nowhere"), (note.trim_end().to_string(), None));
    }

    #[test]
    fn what_a_part_needs_from_above() {
        let text = "\\newcommand{\\R}{\\mathbb{R}}\n\\newcommand{\\RR}{\\R^2}\n\\def\\no{x}\n\n$\\def\\y{y}$\n\n# Two\n\n$\\RR \\y$";
        let (shown, _) = beginning(text, Some("Two"));
        assert_eq!(
            definitions(text, &shown),
            "\\newcommand{\\R}{\\mathbb{R}}\n\\newcommand{\\RR}{\\R^2}\n\\def\\y{y}"
        );
        assert_eq!(definitions(text, "word"), "");
    }

    #[test]
    fn leaves_out_the_properties() {
        assert_eq!(top("---\ntags: a\n---\n\nText"), "Text");
        assert_eq!(top("---\nno end"), "---\nno end");
    }

    #[test]
    fn cuts_where_it_reads_well() {
        let paragraph = "词 word ".repeat(70); // 490 characters
        let note = format!("{paragraph}\n\n{paragraph}");
        assert_eq!(top(&note), paragraph.trim_end());
        let formula = format!("{paragraph}\n\n$$\n{}\n$$", "x + ".repeat(100));
        assert_eq!(top(&formula), paragraph.trim_end());
        let open = format!("a $$ {}", "x+ ".repeat(400));
        assert_eq!(top(&open), "a");
        let open = format!("a\n\n\\begin{{align}}\n{}", "x+ ".repeat(400));
        assert_eq!(top(&open), "a");
    }
}
