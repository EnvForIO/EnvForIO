//! "Who said the threshold hurts small organs?": the sentences with the
//! words typed, in what the user highlighted, in what they wrote, and in the
//! texts of their papers. All of it on this computer.
//!
//! - `index.rs`   the papers' texts and highlights; `filling.rs` for a sync
//! - `written.rs` what the user wrote, read as it is now
//! - `passage.rs` what stands around a sentence of a paper
//! - `papers.rs`  whose paper it is
//!
//! Lock order: never hold the database while calling this.

mod filling;
pub mod index;
mod papers;
mod passage;
mod written;

use std::collections::{HashMap, HashSet};
use std::ops::DerefMut;

use rusqlite::Connection;

use self::index::Index;
use self::papers::Papers;
use self::passage::{beside, empty, of_highlight, text_of};
use self::written::Written;
use crate::domain::find::query::{parts, Query};
use crate::domain::notes::context::{first_chars, last_chars};
use crate::entity::found::{
    FoundGroup, FoundSentence, FoundSentences, SentenceKind, SentencePlace,
};
use crate::errors::AppResult;
use crate::service::notes::Notes;

const LOOKED_AT: usize = 1500; // of the papers' sentences, to pick the best
const OF_ONE_PAPER: usize = 2; // before those of others are shown
const LATER: usize = 4; // looked at for papers not shown yet
const BESIDE: i64 = 3; // sentences on each side of one in a paper
const LONGEST_SIDE: usize = 420; // characters of them
const REFERENCE: i64 = 900; // points off: a title in a list says nothing

/// Looks for all the words in one sentence. Without any, for the last word
/// as the beginning of one, then for all words but one.
pub fn find<C: DerefMut<Target = Connection>>(
    lock: impl Fn() -> C,
    index: &Index,
    notes: Option<&Notes>,
    typed: &str,
    most: usize,
) -> AppResult<FoundSentences> {
    let mut found = FoundSentences {
        papers_read_at: index::or_log("when read", index.read_at()),
        ..FoundSentences::default()
    };
    let Some(query) = Query::new(typed).filter(Query::is_telling) else {
        return Ok(found);
    };
    let saved = written::saved(&lock())?;
    let all = query.len();
    let is_typing = !typed.ends_with([' ', '"']);
    let mut tries = vec![(query.clone(), all)];
    tries.extend(query.open().filter(|_| is_typing).map(|open| (open, all)));
    if all > 2 {
        tries.push((query, all - 1));
    }
    for (query, least) in tries {
        let search = Search {
            index,
            query,
            least,
            most,
        };
        let (highlights, comments, read) = search.highlighted()?;
        found.wrote = search.wrote(&saved, notes, comments);
        found.papers = search.in_papers(&read, highlights.others)?;
        found.highlighted = highlights.mine;
        let papers = Papers::new(&lock)?;
        for group in [&mut found.highlighted, &mut found.wrote, &mut found.papers] {
            papers.complete(group)?;
        }
        if found.highlighted.total + found.wrote.total + found.papers.total > 0 {
            found.but_one = least < all;
            break;
        }
    }
    Ok(found)
}

struct Search<'a> {
    index: &'a Index,
    query: Query,
    least: usize,
    most: usize,
}

type Scored = Vec<(i64, FoundSentence)>;

#[derive(Default)]
struct Highlights {
    mine: FoundGroup,
    others: Scored, // of somebody in a group: not "you highlighted"
}

fn count(n: usize) -> u32 {
    u32::try_from(n).unwrap_or(u32::MAX)
}

/// The best first; equals keep their order, which is the newest first.
fn group(mut found: Scored, most: usize) -> FoundGroup {
    found.sort_by_key(|(score, _)| std::cmp::Reverse(*score));
    FoundGroup {
        total: count(found.len()),
        best: found.into_iter().take(most).map(|(_, f)| f).collect(),
    }
}

impl Search<'_> {
    /// Highlights, comments on them, and the sentences they stand in: those
    /// need not be listed again as the paper's own.
    fn highlighted(&self) -> AppResult<(Highlights, Scored, HashSet<i64>)> {
        let mut mine = Vec::new();
        let mut others = Vec::new();
        let mut comments = Vec::new();
        let mut covered = HashSet::new();
        let mut seen = HashSet::new(); // the same in two libraries shows once
        for mark in index::or_log("highlights", self.index.highlights()) {
            if let Some(answer) = self.query.answer(&mark.text, self.least) {
                if seen.insert((mark.text.clone(), mark.page_label.clone())) {
                    let page = self.index.page(&mark.pdf_key, mark.page)?;
                    let (before, after, ids) = beside(&page, &mark.text).unwrap_or_default();
                    covered.extend(ids);
                    let found = FoundSentence {
                        sentence: parts(&mark.text, &answer.marks),
                        before,
                        after,
                        comment: mark.comment.clone(),
                        ..of_highlight(&mark, SentenceKind::Highlight)
                    };
                    let list = if mark.is_mine { &mut mine } else { &mut others };
                    list.push((answer.score, found));
                    continue;
                }
            }
            if let Some(answer) = self.query.answer(&mark.comment, self.least) {
                let found = FoundSentence {
                    sentence: parts(&mark.comment, &answer.marks),
                    ..of_highlight(&mark, SentenceKind::Comment)
                };
                if mark.is_mine {
                    comments.push((answer.score, found));
                }
            }
        }
        let highlights = Highlights {
            mine: group(mine, self.most),
            others,
        };
        Ok((highlights, comments, covered))
    }

    fn wrote(&self, saved: &[Written], notes: Option<&Notes>, comments: Scored) -> FoundGroup {
        let in_notes = notes.map_or(Vec::new(), |notes| {
            written::in_notes(notes, &self.query, self.least)
        });
        let all = in_notes.iter().chain(saved);
        let mut found: Scored = all
            .flat_map(|w| w.answers(&self.query, self.least))
            .collect();
        found.extend(comments);
        group(found, self.most)
    }

    fn in_papers(&self, covered: &HashSet<i64>, others: Scored) -> AppResult<FoundGroup> {
        let asked = self.query.fts(self.least);
        let (total, some) = index::or_log("sentences", self.index.matching(&asked, LOOKED_AT));
        let known = some.iter().filter(|s| covered.contains(&s.id)).count();
        let mut scored: Vec<_> = some
            .into_iter()
            .filter(|s| !covered.contains(&s.id))
            .filter_map(|s| {
                let answer = self.query.answer(&s.text, self.least)?;
                let off = if s.is_reference { REFERENCE } else { 0 };
                Some((answer.score - off, answer.marks, s))
            })
            .collect();
        scored.sort_by_key(|(score, _, s)| (std::cmp::Reverse(*score), s.id));

        let mut best: Scored = others;
        let mut later: Scored = Vec::new();
        let mut of_paper: HashMap<String, usize> = HashMap::new();
        for (score, marks, s) in scored {
            if best.len() >= self.most || later.len() >= LATER * self.most {
                break;
            }
            let Some((pdf_key, item_key, near)) = self.index.around(&s, BESIDE)? else {
                continue;
            };
            let found = FoundSentence {
                sentence: parts(&s.text, &marks),
                before: last_chars(&text_of(near.iter().filter(|n| n.id < s.id)), LONGEST_SIDE),
                after: first_chars(&text_of(near.iter().filter(|n| n.id > s.id)), LONGEST_SIDE),
                is_reference: s.is_reference,
                ..empty(
                    format!("sentence {}", s.id),
                    SentenceKind::Paper,
                    item_key.clone(),
                    SentencePlace::Pdf {
                        pdf: pdf_key,
                        page: s.page,
                        annotation: None,
                    },
                )
            };
            let n = of_paper.entry(item_key).or_default();
            *n += 1;
            let list = if *n <= OF_ONE_PAPER {
                &mut best
            } else {
                &mut later
            };
            list.push((score, found));
        }
        best.extend(later);
        Ok(FoundGroup {
            total: count(total.saturating_sub(known).max(best.len())),
            best: best.into_iter().take(self.most).map(|(_, f)| f).collect(),
        })
    }
}

#[cfg(test)]
mod tests;
