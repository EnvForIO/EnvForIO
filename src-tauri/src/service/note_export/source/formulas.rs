//! What of a formula is written into LaTeX: the numbers there have to be
//! those of the editor. LaTeX counts by itself, so only what it would count
//! in another way is changed; `\begin{align} … \end{align}` in the note goes
//! out as it is.

use super::{Found, Thing};
use crate::domain::notes::equations::Formula;
use crate::domain::notes::formulas::macros::definition_at;
use crate::domain::notes::formulas::numbers::Sign;
use crate::domain::notes::formulas::rows::{Part, ENVIRONMENTS};
use crate::domain::notes::formulas::Kind;
use crate::service::note_export::tex;

/// A name of an equation, and where it is from.
#[derive(Debug, Clone, PartialEq)]
pub struct Named {
    pub label: String,
    /// `\label` of the note's own LaTeX: it is written as it is.
    pub is_latex: bool,
}

/// Whether `text` begins with one of LaTeX's that the editor draws.
pub fn is_own(text: &str) -> bool {
    let first = text.lines().next().unwrap_or_default();
    let name = tex::braced(first.strip_prefix("\\begin").unwrap_or_default());
    name.is_some_and(is_numbered)
}

pub fn is_numbered(name: &str) -> bool {
    let plain = name.strip_suffix('*').unwrap_or(name);
    ENVIRONMENTS.contains(&plain) || name == "subequations"
}

/// The name of a command that has a `\begin` or `\end` of an equation in it.
pub fn hides_numbers(definition: &str) -> Option<&str> {
    let definition = definition_at(definition, 0)?;
    let mut signs = definition.body.match_indices('\\');
    let is_one = signs.any(|(at, _)| {
        let rest = &definition.body[at..];
        let name = rest.strip_prefix("\\begin").or(rest.strip_prefix("\\end"));
        name.and_then(tex::braced).is_some_and(is_numbered)
    });
    is_one.then_some(definition.name)
}

/// `\def\be{\begin{equation}}`: "be", and what it begins or ends.
pub fn frame(definition: &str) -> Option<(&str, &str, &str)> {
    let definition = definition_at(definition, 0)?;
    let side = tex::command(definition.body)?;
    let name = tex::braced(&definition.body[1 + side.len()..])?;
    let is_all = definition.body.len() == side.len() + name.len() + 3;
    let is_side = matches!(side, "begin" | "end") && definition.arguments.is_empty();
    (is_all && is_side && is_numbered(name)).then_some((definition.name, side, name))
}

/// What stands in the file for a formula; None when a bracket is left open.
pub fn written(formula: &Formula) -> Option<Vec<Found>> {
    let mut all: Vec<Found> = Vec::new();
    for definition in &formula.definitions {
        if !tex::is_whole(definition) && frame(definition).is_none() {
            return None;
        }
        all.push(Found::Thing(Thing::Definition(definition.clone())));
    }
    let thing = match formula.block.kind {
        Kind::Definitions => return Some(all),
        Kind::Environment(_) => own(formula),
        _ => between_dollars(formula),
    }?;
    all.extend(thing.map(Found::Thing));
    Some(all)
}

/// The names that lead to this formula in the file.
pub fn names(formula: &Formula) -> impl Iterator<Item = Named> + '_ {
    let labels = formula.numbers.labels.iter();
    labels.map(|label| Named {
        label: label.clone(),
        is_latex: formula.block.label.as_ref() != Some(label),
    })
}

/// LaTeX's own. Of two labels with the same name only the first one is left:
/// LaTeX would refer to the last.
fn own(formula: &Formula) -> Option<Option<Thing>> {
    let mut known = formula.numbers.labels.clone();
    let rows = formula.scan.parts.iter().flat_map(|part| &part.rows);
    let labels = rows.filter_map(|row| row.label.as_ref());
    let mut edits = Vec::new();
    for (label, range) in labels.chain(&formula.scan.label) {
        match known.iter().position(|name| name == label) {
            Some(at) => drop(known.remove(at)),
            None => edits.push((range.clone(), String::new())),
        }
    }
    let tex = without_empty_lines(&edited(&formula.tex, edits));
    let is_block = true;
    tex::is_whole(&tex).then_some(Some(Thing::Latex { tex, is_block }))
}

fn between_dollars(formula: &Formula) -> Option<Option<Thing>> {
    let (scan, numbers) = (&formula.scan, &formula.numbers);
    let [part] = &scan.parts[..] else {
        return Some(None);
    };
    let signs = numbers.signs.first().map(Vec::as_slice).unwrap_or_default();
    let has_names = signs.iter().any(Option::is_some);
    if !part.name.is_empty() && numbers.whole.is_none() {
        // `\begin{align}` in `$$` has a number only where it has a name.
        let tex = match has_names || part.has_star {
            true => with_nonumber(formula, part, signs),
            false => with_star(&tex::without_names(&formula.tex), &part.name),
        };
        let tex = without_empty_lines(&tex);
        let is_block = true;
        return tex::is_whole(&tex).then_some(Some(Thing::Latex { tex, is_block }));
    }
    let row = part.rows.first();
    let label = row.and_then(|row| row.label.as_ref().map(|(label, _)| label.clone()));
    let label = label.filter(|label| numbers.labels.contains(label));
    let tag = match (numbers.whole.is_none(), row) {
        (true, Some(row)) => row.tag.as_ref().map(|tag| {
            let star = if row.is_bare { "*" } else { "" };
            format!("\\tag{star}{{{tag}}}")
        }),
        _ => None,
    };
    let mut tex = joined(&tex::without_names(&formula.tex));
    if !tex::is_whole(&tex) || tex.contains('$') && !is_inner(&tex) {
        return None;
    }
    if tex.is_empty() {
        return Some(None);
    }
    tex.extend(tag.map(|tag| format!(" {tag}")));
    Some(Some(Thing::Formula {
        tex,
        is_block: true,
        label: match numbers.whole {
            Some(_) => formula.block.label.clone(),
            None => label,
        },
    }))
}

fn with_nonumber(formula: &Formula, part: &Part, signs: &[Option<Sign>]) -> String {
    let mut edits = Vec::new();
    for (row, sign) in part.rows.iter().zip(signs) {
        if sign.is_some() {
            continue;
        }
        edits.extend(
            row.label
                .iter()
                .map(|(_, range)| (range.clone(), String::new())),
        );
        if !row.has_nonumber && !part.has_star {
            edits.push((row.end..row.end, "\\nonumber ".to_string()));
        }
    }
    edited(&formula.tex, edits)
}

fn with_star(tex: &str, name: &str) -> String {
    let star = |tex: String, side: &str| {
        tex.replace(
            &format!("\\{side}{{{name}}}"),
            &format!("\\{side}{{{name}*}}"),
        )
    };
    star(star(tex.to_string(), "begin"), "end")
}

fn edited(tex: &str, mut edits: Vec<(std::ops::Range<usize>, String)>) -> String {
    edits.sort_by_key(|(range, _)| range.start);
    let mut out = tex.to_string();
    for (range, new) in edits.into_iter().rev() {
        out.replace_range(range, &new);
    }
    out
}

/// LaTeX allows none in a formula.
fn without_empty_lines(tex: &str) -> String {
    let lines = tex.lines().map(str::trim_end);
    let lines: Vec<_> = lines.filter(|line| !line.is_empty()).collect();
    lines.join("\n")
}

/// What stands between dollars: without comments and empty lines.
fn joined(tex: &str) -> String {
    // The last word of a single line would be in a comment, too.
    let text = match tex.trim().contains('\n') {
        true => tex::without_comments(tex),
        false => tex.to_string(),
    };
    let text = without_empty_lines(&text);
    let lines: Vec<_> = text.lines().map(str::trim_start).collect();
    tex::as_signs(lines.join("\n").trim())
}

/// `$` only within the words of a formula, as in `\text{if $x$}`.
fn is_inner(tex: &str) -> bool {
    let mut depth = 0;
    let mut signs = tex.chars();
    while let Some(c) = signs.next() {
        match c {
            '\\' => drop(signs.next()),
            '{' => depth += 1,
            '}' => depth -= 1,
            '$' if depth == 0 => return false,
            _ => {}
        }
    }
    true
}
