//! Where one goes on in a new note: its first empty part.

use crate::domain::notes::properties;

/// The text up to the first empty part: an empty line under a heading with
/// nothing else, else behind a word and colon with nothing after it, else the
/// end.
pub fn first_empty(text: &str) -> &str {
    let mut at = properties::end(text);
    let mut lines: Vec<(usize, &str)> = Vec::new(); // where each starts
    let mut in_code = false;
    let mut code: Vec<bool> = Vec::new();
    for line in text[at..].split('\n') {
        let start = line.trim_start();
        let is_fence = start.starts_with("```") || start.starts_with("~~~");
        code.push(in_code || is_fence);
        in_code ^= is_fence;
        lines.push((at, line));
        at += line.len() + 1;
    }
    let is_heading = |i: usize| {
        let level = lines[i].1.len() - lines[i].1.trim_start_matches('#').len();
        let is_mark = (1..=6).contains(&level) && lines[i].1[level..].starts_with([' ', '\t']);
        is_mark && !code[i]
    };
    let headings: Vec<usize> = (0..lines.len()).filter(|i| is_heading(*i)).collect();
    for (n, &heading) in headings.iter().enumerate() {
        let next = headings.get(n + 1).copied();
        let part = &lines[heading + 1..next.unwrap_or(lines.len())];
        // The title has its sections below it.
        let is_title = n == 0 && next.is_some() && lines[heading].1.starts_with("# ");
        if is_title || !part.iter().all(|(_, line)| line.trim().is_empty()) {
            continue;
        }
        // The second line, so that an empty one stays below the heading.
        let place = part.get(1).or(part.first());
        let end = place.map_or(lines[heading].0 + lines[heading].1.len(), |(at, _)| *at);
        return &text[..end];
    }
    let open = lines
        .iter()
        .zip(&code)
        .find(|((_, line), in_code)| !**in_code && line.trim_end().ends_with([':', '：']));
    match open {
        Some(((at, line), _)) => &text[..at + line.len()],
        None => text,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_cursor_goes_to_the_first_empty_part() {
        for text in [
            "# T\n\n- Date: today\n\n## A\n\nsaid\n\n## B\n\n|\n\n## C\n\n\n",
            "# T\n\n## A\n|\n## B\n\n\n",
            "# T\n\n|",
            "# T\n|",
            "# T|\n## A\nx",
            "# T\n\n- License:|\n- Cases:\n\n## Odd\nx",
            "```\n## A\n\n```\nend|",
            "---\na:\n---\n|",
            "|",
        ] {
            let at = text.find('|').unwrap();
            let plain = text.replace('|', "");
            let expected = match text {
                // Under a title alone there is nothing to go to.
                "# T|\n## A\nx" => plain.len(),
                _ => at,
            };
            assert_eq!(first_empty(&plain).len(), expected, "{text}");
        }
    }
}
