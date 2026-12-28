//! The beginning of a note, for the card that shows where a link leads.
//!
//! Notable rules:
//! - a link to a heading begins there; when there is no such heading, at the top
//! - the properties some editors keep between `---` at the top are left out
//! - cut where a paragraph ends, or a line or word, and never inside `$$`

const LONGEST: usize = 600; // characters

pub fn beginning(text: &str, heading: Option<&str>) -> String {
    let text = heading
        .and_then(|heading| from_heading(text, heading))
        .unwrap_or_else(|| without_properties(text));
    cut(text.trim_start_matches(['\r', '\n']))
}

/// From the line of a heading on. `heading` as in a link, "Method#Loss" for
/// one below another: the last one counts.
fn from_heading<'a>(text: &'a str, heading: &str) -> Option<&'a str> {
    let wanted = heading.rsplit('#').next()?.trim().to_lowercase();
    let mut in_code = false;
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        let start = line.trim_start();
        if start.starts_with("```") || start.starts_with("~~~") {
            in_code = !in_code;
        }
        let name = line.trim_start_matches('#');
        let is_heading = name.len() < line.len() && name.starts_with([' ', '\t']);
        if !in_code
            && is_heading
            && name.trim().trim_end_matches('#').trim().to_lowercase() == wanted
        {
            return Some(&text[at..]);
        }
        at += line.len();
    }
    None
}

fn without_properties(text: &str) -> &str {
    let mut lines = text.split_inclusive('\n');
    if lines.next().map(str::trim_end) != Some("---") {
        return text;
    }
    let mut at = text.find('\n').map_or(text.len(), |end| end + 1);
    for line in lines {
        at += line.len();
        if line.trim_end() == "---" {
            return &text[at..];
        }
    }
    text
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
    start.trim_end().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn begins_at_the_heading() {
        let note = "top\n```\n# Method\n```\n## Method ##\nhere\n### Loss\nbelow\n";
        let here = "## Method ##\nhere\n### Loss\nbelow";
        assert_eq!(beginning(note, Some("method")), here);
        assert_eq!(beginning(note, Some("Method#Loss")), "### Loss\nbelow");
        assert_eq!(beginning(note, Some("Nowhere")), note.trim_end());
    }

    #[test]
    fn leaves_out_the_properties() {
        assert_eq!(beginning("---\ntags: a\n---\n\nText", None), "Text");
        assert_eq!(beginning("---\nno end", None), "---\nno end");
    }

    #[test]
    fn cuts_where_it_reads_well() {
        let paragraph = "词 word ".repeat(70); // 490 characters
        let note = format!("{paragraph}\n\n{paragraph}");
        assert_eq!(beginning(&note, None), paragraph.trim_end());
        let formula = format!("{paragraph}\n\n$$\n{}\n$$", "x + ".repeat(100));
        assert_eq!(beginning(&formula, None), paragraph.trim_end());
        let open = format!("a $$ {}", "x+ ".repeat(400));
        assert_eq!(beginning(&open, None), "a");
    }
}
