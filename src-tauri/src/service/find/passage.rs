//! A sentence of a paper as it is shown: with what stands around it.

use super::index::{Marked, Sentence};
use super::{BESIDE, LONGEST_SIDE};
use crate::domain::find::words::{words, Word};
use crate::domain::notes::context::{first_chars, last_chars};
use crate::entity::found::{FoundSentence, SentenceKind, SentencePlace};

pub fn text_of<'a>(sentences: impl Iterator<Item = &'a Sentence>) -> String {
    sentences
        .map(|s| s.text.as_str())
        .collect::<Vec<_>>()
        .join(" ")
}

/// `title` has the item's key until `Papers::complete`.
pub fn empty(
    id: String,
    kind: SentenceKind,
    item_key: String,
    place: SentencePlace,
) -> FoundSentence {
    FoundSentence {
        id,
        kind,
        sentence: Vec::new(),
        before: String::new(),
        after: String::new(),
        title: item_key,
        authors: Vec::new(),
        year: None,
        page_label: None,
        at: None,
        comment: String::new(),
        library: String::new(),
        is_reference: false,
        ideas: Vec::new(),
        place,
    }
}

pub fn of_highlight(mark: &Marked, kind: SentenceKind) -> FoundSentence {
    let place = SentencePlace::Pdf {
        pdf: mark.pdf_key.clone(),
        page: mark.page,
        annotation: Some(mark.key.clone()),
    };
    FoundSentence {
        page_label: Some(mark.page_label.clone()).filter(|l| !l.is_empty()),
        at: Some(mark.at.clone()).filter(|at| !at.is_empty()),
        library: match mark.is_mine {
            true => String::new(),
            false => mark.library.to_string(), // its number, see `Papers`
        },
        ..empty(
            format!("{kind:?} {} {}", mark.library, mark.key),
            kind,
            mark.item_key.clone(),
            place,
        )
    }
}

/// What stands before and after `text` on its page, and the sentences it is
/// in. None when it is not found there: a scan, a formula, another reading.
pub fn beside(page: &[Sentence], text: &str) -> Option<(String, String, Vec<i64>)> {
    let on_page: Vec<(usize, Word)> = page
        .iter()
        .enumerate()
        .flat_map(|(i, s)| words(&s.text).into_iter().map(move |w| (i, w)))
        .collect();
    let looked: Vec<Word> = words(text);
    let (first, last) = (looked.first()?, looked.len() - 1);
    let start = (0..on_page.len().checked_sub(last)?).find(|&at| {
        on_page[at].1.text == first.text
            && on_page[at..]
                .iter()
                .zip(&looked)
                .all(|((_, a), b)| a.text == b.text)
    })?;
    let ((from, begin), (to, end)) = (&on_page[start], &on_page[start + last]);
    let around = usize::try_from(BESIDE).unwrap_or(0);
    let before = text_of(page[from.saturating_sub(around)..*from].iter());
    let after = text_of(page[to + 1..(to + 1 + around).min(page.len())].iter());
    let before = format!("{before} {}", &page[*from].text[..begin.at.start]);
    // The full stop belongs to the highlight, whether it was marked or not.
    let rest = page[*to].text[end.at.end..].trim_start_matches(['.', '!', '?']);
    let after = format!("{} {after}", rest.trim());
    Some((
        last_chars(before.trim(), LONGEST_SIDE),
        first_chars(after.trim(), LONGEST_SIDE),
        page[*from..=*to].iter().map(|s| s.id).collect(),
    ))
}
