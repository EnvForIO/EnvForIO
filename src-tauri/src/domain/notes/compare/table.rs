//! Two versions of a table: which rows and columns came and went, and which
//! cells changed.

use super::runs::runs;
use super::{Align, How, PagePart, Piece, Summary};

struct Table {
    align: Vec<Align>,
    rows: Vec<Vec<String>>, // the head first; all as wide as `align`
}

/// The cells of a row, cut at its bars but not at `\|` nor within `code`.
fn cells(row: &str) -> Vec<String> {
    let row = row.trim().trim_start_matches(['>', ' ']);
    let row = row.strip_prefix('|').unwrap_or(row);
    let mut cells = vec![String::new()];
    let mut in_code = false;
    let mut rest = row.chars().peekable();
    while let Some(c) = rest.next() {
        let cell = cells.last_mut().expect("never empty");
        match c {
            '\\' if rest.peek() == Some(&'|') => {
                cell.push('|');
                rest.next();
            }
            '|' if !in_code => cells.push(String::new()),
            _ => {
                in_code ^= c == '`';
                cell.push(c);
            }
        }
    }
    if cells.len() > 1 && cells.last().is_some_and(|last| last.trim().is_empty()) {
        cells.pop(); // after the bar at the end
    }
    cells.iter().map(|cell| cell.trim().to_string()).collect()
}

fn read(text: &str) -> Table {
    let mut lines = text.split('\n');
    let head = lines.next().map(cells).unwrap_or_default();
    let align: Vec<Align> = cells(lines.next().unwrap_or_default())
        .iter()
        .map(|cell| match (cell.starts_with(':'), cell.ends_with(':')) {
            (true, true) => Align::Center,
            (false, true) => Align::End,
            _ => Align::Start,
        })
        .collect();
    let mut rows = vec![head];
    rows.extend(lines.map(cells));
    for row in &mut rows {
        row.resize(align.len(), String::new());
    }
    Table { align, rows }
}

fn cell(how: How, text: &str) -> Vec<Piece> {
    match text.is_empty() {
        true => Vec::new(),
        false => vec![Piece {
            how,
            text: text.to_string(),
        }],
    }
}

/// A column of the drawn table: where it is in the old and the new one.
type Column = (Option<usize>, Option<usize>);

pub fn compare(old: &str, new: &str, summary: &mut Summary) -> PagePart {
    let (a, b) = (read(old), read(new));
    let mut columns: Vec<Column> = Vec::new();
    if a.align.len() == b.align.len() {
        columns.extend((0..b.align.len()).map(|i| (Some(i), Some(i))));
    } else {
        for run in runs(&a.rows[0], &b.rows[0]) {
            match run.is_same {
                true => columns.extend(run.old.map(Some).zip(run.new.map(Some))),
                false => {
                    summary.columns_removed += run.old.len() as u32;
                    summary.columns_added += run.new.len() as u32;
                    columns.extend(run.old.map(|i| (Some(i), None)));
                    columns.extend(run.new.map(|i| (None, Some(i))));
                }
            }
        }
    }
    let align = columns.iter().map(|column| match *column {
        (_, Some(i)) => b.align[i],
        (Some(i), None) => a.align[i],
        (None, None) => Align::Start,
    });
    let align = align.collect();

    let mut rows = vec![row(&columns, &a.rows[0], &b.rows[0], summary)];
    let (a, b) = (&a.rows[1..], &b.rows[1..]);
    let name = |row: &Vec<String>| row.first().cloned().unwrap_or_default();
    let (names_a, names_b): (Vec<_>, Vec<_>) =
        (a.iter().map(name).collect(), b.iter().map(name).collect());
    for run in runs(&names_a, &names_b) {
        // As many as before: most likely their names were edited.
        if run.old.len() == run.new.len() {
            for (x, y) in run.old.zip(run.new) {
                rows.push(row(&columns, &a[x], &b[y], summary));
            }
            continue;
        }
        summary.rows += (run.old.len() + run.new.len()) as u32;
        let old = |i: usize| {
            let text = |c: &Column| c.0.map_or("", |c| a[i][c].as_str());
            columns
                .iter()
                .map(|c| cell(How::Removed, text(c)))
                .collect()
        };
        let new = |i: usize| {
            let text = |c: &Column| c.1.map_or("", |c| b[i][c].as_str());
            columns.iter().map(|c| cell(How::Added, text(c))).collect()
        };
        rows.extend(run.old.map(old));
        rows.extend(run.new.map(new));
    }
    PagePart::Table { align, rows }
}

fn row(columns: &[Column], a: &[String], b: &[String], summary: &mut Summary) -> Vec<Vec<Piece>> {
    let cells = columns.iter().map(|column| match *column {
        (Some(i), Some(j)) if a[i] == b[j] => cell(How::Same, &b[j]),
        (Some(i), Some(j)) => {
            summary.cells += 1;
            let mut both = cell(How::Removed, &a[i]);
            both.extend(cell(How::Added, &b[j]));
            both
        }
        (Some(i), None) => cell(How::Removed, &a[i]),
        (None, Some(j)) => cell(How::Added, &b[j]),
        (None, None) => Vec::new(),
    });
    cells.collect()
}
