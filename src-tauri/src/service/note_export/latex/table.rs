//! Tables. Columns are as wide as what is in them while the table fits on a
//! page; else those with much text share the rest of it and break their lines.

use pulldown_cmark::{Alignment, Event, Tag, TagEnd};

use super::needs::Package;
use super::signs::takes_argument;
use super::writer::Writer;

const LINE: f32 = 75.0; // letters on a line of an article, about
const LONG: usize = 20; // letters; a column with more can break its lines

impl Writer<'_> {
    /// After its start, up to and with its end.
    pub fn table(&mut self, alignments: &[Alignment]) -> String {
        self.needs.package(Package::Booktabs);
        let waiting = self.hold_footnotes(true);
        self.in_line += 1;
        self.in_cell = true;
        let mut rows: Vec<Vec<String>> = Vec::new();
        let mut widths = vec![0; alignments.len()];
        while let Some((event, _)) = self.next() {
            match event {
                Event::Start(Tag::TableHead | Tag::TableRow) => rows.push(Vec::new()),
                Event::Start(Tag::TableCell) => {
                    let start = self.at;
                    let cell = self.inlines();
                    let width = self.width_since(start);
                    self.next(); // its end
                    let Some(row) = rows.last_mut() else { continue };
                    if let Some(widest) = widths.get_mut(row.len()) {
                        let has_lines = cell.contains("\\newline");
                        *widest = width.max(*widest).max(if has_lines { LONG + 1 } else { 0 });
                    }
                    row.push(cell);
                }
                Event::End(TagEnd::Table) => break,
                _ => {}
            }
        }
        self.in_cell = false;
        self.in_line -= 1;

        let has_lines = rows.iter().flatten().any(|cell| cell.contains("\\newline"));
        let is_wide = widths.iter().sum::<usize>() as f32 > LINE || has_lines;
        let columns = columns(alignments, &widths, is_wide);
        if columns.contains("p{") {
            self.needs.package(Package::Array);
        }
        let mut tex = format!("\\begin{{center}}\n\\begin{{tabular}}{{{columns}}}\n\\toprule\n");
        for (n, row) in rows.iter().enumerate() {
            let mut cells = row.join(" & ");
            if cells.starts_with(['[', '*']) && takes_argument(&tex) {
                cells = format!("{{}}{cells}");
            }
            tex += &format!("{cells} \\\\\n");
            if n == 0 {
                tex += "\\midrule\n";
            }
        }
        tex += "\\bottomrule\n\\end{tabular}\n\\end{center}";
        let notes = self.let_footnotes_go(waiting);
        if !notes.is_empty() {
            tex += &format!("\n{notes}");
        }
        tex
    }

    /// How many letters the events from `start` to here print; those of
    /// Chinese and Japanese are twice as wide.
    fn width_since(&self, start: usize) -> usize {
        let width = |text: &str| -> usize {
            let letters = self.source.plain(text);
            letters
                .chars()
                .map(|c| if c > '\u{2e80}' { 2 } else { 1 })
                .sum()
        };
        let events = self.events[start..self.at].iter();
        events
            .map(|(event, _)| match event {
                Event::Text(text) | Event::Code(text) => width(text),
                Event::SoftBreak | Event::HardBreak => 1,
                _ => 0,
            })
            .sum()
    }
}

/// "lcr", or with `p{...}` for those that break their lines.
fn columns(alignments: &[Alignment], widths: &[usize], is_wide: bool) -> String {
    let is_long = |width: usize| is_wide && width > LONG;
    let short: usize = widths.iter().filter(|w| !is_long(**w)).sum();
    let long: usize = widths
        .iter()
        .filter(|w| is_long(**w))
        .map(|w| (*w).min(120))
        .sum();
    // The space between two columns is that of about two letters.
    let gaps = 2 * widths.len().saturating_sub(1);
    let rest = (1.0 - (short + gaps) as f32 / LINE).max(0.3);
    let mut columns = String::new();
    for (alignment, width) in alignments.iter().zip(widths) {
        if is_long(*width) {
            let share = rest * (*width).min(120) as f32 / long.max(1) as f32;
            let (side, share) = match alignment {
                Alignment::Center => ("centering", share),
                Alignment::Right => ("raggedleft", share),
                _ => ("raggedright", share),
            };
            columns += &format!(
                ">{{\\{side}\\arraybackslash}}p{{{:.2}\\linewidth}}",
                share.max(0.08)
            );
            continue;
        }
        columns.push(match alignment {
            Alignment::Center => 'c',
            Alignment::Right => 'r',
            _ => 'l',
        });
    }
    columns
}
