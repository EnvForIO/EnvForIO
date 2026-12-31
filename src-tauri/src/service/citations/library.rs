//! All papers that can be cited, with their keys: those in Zotero, one for
//! all copies of a paper, and those only in EnvForIO.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex, OnceLock};

use rusqlite::Connection;

use super::suggest::words_of;
use crate::domain::paper_ref::bibtex_key;
use crate::entity::citation::{Citation, CitedPaper};
use crate::entity::note::LinkTarget;
use crate::errors::AppResult;
use crate::service::notes::refs;

const MOST_OTHERS: usize = 5; // told of a key that several papers have

#[derive(Debug, Default)]
pub struct Paper {
    pub id: Option<i64>,      // in EnvForIO
    pub item: Option<String>, // its first item in Zotero
    pub title: String,
    pub authors: String,     // one per line
    pub whole_names: String, // those of them in one piece, see `PaperMeta`
    pub year: Option<i64>,
    pub venue: String,
    pub doi: Option<String>,
    pub arxiv_id: Option<String>,
    pub added: Option<String>, // `created_at`, of one in EnvForIO
    pub reference: String,     // see `CitedPaper`
    items: Vec<String>,        // all copies, and the item it was before
    zotero: Vec<String>,       // the keys these have now
    since: String,             // when it was first added anywhere
}

impl Paper {
    pub fn is_whole(&self, author: &str) -> bool {
        self.whole_names.lines().any(|name| name == author)
    }

    pub fn target(&self) -> LinkTarget {
        match (self.id, &self.item) {
            (Some(id), _) => LinkTarget::Paper { id },
            (None, item) => LinkTarget::ZoteroItem {
                key: item.clone().unwrap_or_default(),
            },
        }
    }
}

/// A row of `citation_keys`.
struct Row {
    key: String,
    is_made: bool,
    zotero_key: Option<String>,
    doi: Option<String>,
    arxiv_id: Option<String>,
    added: Option<String>,
}

pub struct Found<'a> {
    pub paper: &'a Paper,
    pub others: Vec<&'a Paper>,
    /// The key is written down as this paper's: nothing can change it.
    pub is_given: bool,
}

pub struct Library {
    pub papers: Vec<Paper>,
    /// By key: the paper it was given to. None: that one is gone.
    given: HashMap<String, Option<usize>>,
    /// By key: the papers that have it in Zotero, then those that had it.
    seen: HashMap<String, Vec<usize>>,
    /// The key each paper is offered with, as `papers`.
    offered: Vec<String>,
    /// Keys that were never written anywhere yet.
    fresh: HashMap<String, usize>,
    by_item: HashMap<String, usize>,
    by_id: HashMap<i64, usize>,
    words: OnceLock<Vec<String>>, // of each paper, to search in
}

// ---------------------------------------------------------------------------
// Reading

/// BibTeX ends a key at these, and a note does too.
fn is_usable(key: &str) -> bool {
    !key.is_empty() && !key.contains(|c: char| c.is_whitespace() || "{}[](),;@\"\\%#".contains(c))
}

fn in_zotero(conn: &Connection) -> AppResult<Vec<Paper>> {
    let mut stmt = conn.prepare(
        "SELECT z.key, coalesce(z.work, z.key), z.title, z.authors, z.year, z.venue, z.doi,
                z.arxiv_id, z.citation_key, z.added_at, z.whole_names
           FROM zotero_items z LEFT JOIN zotero_libraries l ON l.id = z.library
          WHERE z.file_type IS NULL
          ORDER BY l.position, l.id, z.added_at, z.key",
    )?;
    let mut papers: Vec<Paper> = Vec::new();
    let mut at: HashMap<String, usize> = HashMap::new(); // by work
    let mut rows = stmt.query([])?;
    while let Some(r) = rows.next()? {
        let work: String = r.get(1)?;
        let i = *at.entry(work).or_insert(papers.len());
        if i == papers.len() {
            let key: String = r.get(0)?;
            let (doi, arxiv_id): (Option<String>, Option<String>) = (r.get(6)?, r.get(7)?);
            papers.push(Paper {
                reference: refs::paper(doi.as_ref(), arxiv_id.as_ref(), Some(&key), ""),
                item: Some(key),
                title: r.get(2)?,
                authors: r.get(3)?,
                whole_names: r.get(10)?,
                year: r.get(4)?,
                venue: r.get(5)?,
                ..Paper::default()
            });
        }
        let paper = &mut papers[i];
        paper.items.push(r.get(0)?);
        paper.doi = paper.doi.take().or(r.get(6)?);
        paper.arxiv_id = paper.arxiv_id.take().or(r.get(7)?);
        let key: Option<String> = r.get(8)?;
        paper.zotero.extend(key.filter(|key| is_usable(key)));
        let since: String = r.get(9)?;
        if paper.since.is_empty() || since < paper.since {
            paper.since = since;
        }
    }
    Ok(papers)
}

fn by<'a>(
    papers: &'a [Paper],
    id: impl Fn(&'a Paper) -> Option<&'a String>,
) -> HashMap<&'a str, usize> {
    let mut all = HashMap::new();
    for (i, paper) in papers.iter().enumerate() {
        if let Some(id) = id(paper) {
            all.entry(id.as_str()).or_insert(i);
        }
    }
    all
}

/// Adds what EnvForIO knows of these papers, and its own ones.
fn add_ours(conn: &Connection, papers: &mut Vec<Paper>) -> AppResult<()> {
    let mut stmt = conn.prepare(
        "SELECT id, title, authors, year, venue, doi, arxiv_id, zotero_key, created_at,
                whole_names
           FROM papers ORDER BY id",
    )?;
    let ours = stmt.query_map([], |r| {
        let (doi, arxiv_id): (Option<String>, Option<String>) = (r.get(5)?, r.get(6)?);
        let item: Option<String> = r.get(7)?;
        let added: String = r.get(8)?;
        Ok(Paper {
            reference: refs::paper(doi.as_ref(), arxiv_id.as_ref(), item.as_ref(), &added),
            id: r.get(0)?,
            title: r.get(1)?,
            authors: r.get(2)?,
            whole_names: r.get(9)?,
            year: r.get(3)?,
            venue: r.get(4)?,
            doi,
            arxiv_id,
            items: item.into_iter().collect(),
            since: added.clone(),
            added: Some(added),
            ..Paper::default()
        })
    })?;
    let ours = ours.collect::<Result<Vec<_>, _>>()?;
    let places: Vec<Option<usize>> = {
        let known = Known::of(papers);
        let find = |p: &Paper| known.find(p.items.first(), p.doi.as_ref(), p.arxiv_id.as_ref());
        ours.iter().map(find).collect()
    };
    for (paper, place) in ours.into_iter().zip(places) {
        match place.map(|i| &mut papers[i]) {
            Some(there) if there.id.is_none() => {
                there.id = paper.id;
                there.added = paper.added;
                there.reference = paper.reference;
                there.items.extend(paper.items);
                there.doi = there.doi.take().or(paper.doi);
                there.arxiv_id = there.arxiv_id.take().or(paper.arxiv_id);
            }
            _ => papers.push(paper),
        }
    }
    Ok(())
}

/// Papers by what they are known by.
struct Known<'a> {
    items: HashMap<&'a str, usize>,
    dois: HashMap<&'a str, usize>,
    arxiv_ids: HashMap<&'a str, usize>,
    added: HashMap<&'a str, usize>,
}

impl<'a> Known<'a> {
    fn of(papers: &'a [Paper]) -> Self {
        let mut items = HashMap::new();
        for (i, paper) in papers.iter().enumerate() {
            for item in &paper.items {
                items.entry(item.as_str()).or_insert(i);
            }
        }
        Self {
            items,
            dois: by(papers, |p| p.doi.as_ref()),
            arxiv_ids: by(papers, |p| p.arxiv_id.as_ref()),
            added: by(papers, |p| p.added.as_ref()),
        }
    }

    fn find(
        &self,
        item: Option<&String>,
        doi: Option<&String>,
        arxiv_id: Option<&String>,
    ) -> Option<usize> {
        let of = |all: &HashMap<&str, usize>, id: Option<&String>| all.get(id?.as_str()).copied();
        of(&self.items, item)
            .or_else(|| of(&self.dois, doi))
            .or_else(|| of(&self.arxiv_ids, arxiv_id))
    }

    fn owner(&self, row: &Row) -> Option<usize> {
        let ids = self.find(
            row.zotero_key.as_ref(),
            row.doi.as_ref(),
            row.arxiv_id.as_ref(),
        );
        ids.or_else(|| self.added.get(row.added.as_deref()?).copied())
    }
}

fn rows(conn: &Connection) -> AppResult<Vec<Row>> {
    let mut stmt = conn.prepare(
        "SELECT key, is_made, zotero_key, doi, arxiv_id, added FROM citation_keys ORDER BY id",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Row {
            key: r.get(0)?,
            is_made: r.get(1)?,
            zotero_key: r.get(2)?,
            doi: r.get(3)?,
            arxiv_id: r.get(4)?,
            added: r.get(5)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

// ---------------------------------------------------------------------------
// Keys

impl Library {
    pub fn load(conn: &Connection) -> AppResult<Self> {
        let mut papers = in_zotero(conn)?;
        add_ours(conn, &mut papers)?;
        let rows = rows(conn)?;

        let mut given = HashMap::new();
        let mut own = vec![None; papers.len()]; // the first key given to it
        let mut seen: HashMap<String, Vec<usize>> = HashMap::new();
        let mut had = vec![None; papers.len()]; // its last key in Zotero
        for (i, paper) in papers.iter().enumerate() {
            for key in &paper.zotero {
                let of = seen.entry(key.clone()).or_default();
                if !of.contains(&i) {
                    of.push(i);
                }
            }
        }
        let known = Known::of(&papers);
        for row in &rows {
            let owner = known.owner(row);
            if row.is_made {
                given.insert(row.key.clone(), owner);
                if let Some(i) = owner {
                    own[i].get_or_insert_with(|| row.key.clone());
                }
            } else if let Some(i) = owner.filter(|_| is_usable(&row.key)) {
                let of = seen.entry(row.key.clone()).or_default();
                if !of.contains(&i) {
                    of.push(i);
                }
                had[i] = Some(row.key.clone());
            }
        }

        let of_known = known.items.iter();
        let by_item = of_known.map(|(key, i)| (key.to_string(), *i)).collect();
        let ids = papers.iter().zip(0..);
        let by_id = ids.filter_map(|(p, i)| Some((p.id?, i))).collect();
        let mut library = Self {
            offered: vec![String::new(); papers.len()],
            papers,
            given,
            seen,
            fresh: HashMap::new(),
            by_item,
            by_id,
            words: OnceLock::new(),
        };
        let mut without = Vec::new();
        for i in 0..library.papers.len() {
            // One given to a paper that is gone is not given again.
            let is_its = |key: &&String| {
                let of = library.place(key);
                of.is_some_and(|(at, is_given)| at == i && is_given == library.was_given(key))
            };
            let now = library.papers[i].zotero.iter().find(is_its).cloned();
            let before = || had[i].as_ref().filter(is_its).cloned();
            match now.or_else(|| own[i].take()).or_else(before) {
                Some(key) => library.offered[i] = key,
                None => without.push(i),
            }
        }
        library.make_keys(without, rows.iter().map(|row| row.key.as_str()));
        Ok(library)
    }

    /// Those added first come first, so that a new paper does not take the
    /// key that one in the list was just offered with.
    fn make_keys<'a>(&mut self, mut without: Vec<usize>, ever: impl Iterator<Item = &'a str>) {
        without.sort_by(|a, b| {
            let of = |i: &usize| (&self.papers[*i].since, self.papers[*i].items.first());
            of(a).cmp(&of(b))
        });
        let mut taken: HashSet<String> = ever.map(str::to_lowercase).collect();
        taken.extend(self.seen.keys().map(|key| key.to_lowercase()));
        let mut last: HashMap<String, usize> = HashMap::new(); // the number of each base
        for i in without {
            let paper = &self.papers[i];
            let author = paper.authors.lines().next().unwrap_or_default();
            // "worldhealthorganization2020", as it has no family name.
            let author = match paper.is_whole(author) {
                true => author.replace(' ', ""),
                false => author.to_string(),
            };
            // Another paper's in Zotero: "li2020-2" says more than a new one.
            let base = paper.zotero.first().cloned();
            let base = base.unwrap_or_else(|| bibtex_key(&author, paper.year, &paper.title));
            let n = last.entry(base.to_lowercase()).or_insert(0);
            let key = loop {
                *n += 1;
                let key = match *n {
                    1 => base.clone(),
                    n => format!("{base}-{n}"),
                };
                if taken.insert(key.to_lowercase()) {
                    break key;
                }
            };
            self.fresh.insert(key.clone(), i);
            self.offered[i] = key;
        }
    }

    /// The paper of a key, and whether it was given to it.
    fn place(&self, key: &str) -> Option<(usize, bool)> {
        if let Some(Some(i)) = self.given.get(key) {
            return Some((*i, true));
        }
        let first = self.seen.get(key).and_then(|of| of.first());
        first.or_else(|| self.fresh.get(key)).map(|i| (*i, false))
    }

    /// The other papers that could be meant by a key.
    fn others(&self, key: &str) -> impl Iterator<Item = usize> + '_ {
        let first = self.place(key);
        let of = self.seen.get(key).map_or(&[][..], Vec::as_slice);
        let is_other = move |i: &usize| first.is_some_and(|(at, is_given)| *i != at && !is_given);
        of.iter().copied().filter(is_other)
    }

    pub fn find(&self, key: &str) -> Option<Found<'_>> {
        let (first, is_given) = self.place(key)?;
        Some(Found {
            paper: &self.papers[first],
            others: self.others(key).map(|i| &self.papers[i]).collect(),
            is_given,
        })
    }

    pub fn is_fresh(&self, key: &str) -> bool {
        self.fresh.contains_key(key)
    }

    /// Whether EnvForIO gave this key to a paper, also to one that is gone.
    fn was_given(&self, key: &str) -> bool {
        self.given.contains_key(key)
    }

    /// The paper with this `reference`.
    pub fn paper_at(&self, reference: &str) -> Option<&Paper> {
        self.papers.iter().find(|p| p.reference == reference)
    }

    fn at(&self, target: &LinkTarget) -> Option<usize> {
        match target {
            LinkTarget::Paper { id } => self.by_id.get(id).copied(),
            LinkTarget::ZoteroItem { key } => self.by_item.get(key).copied(),
            _ => None,
        }
    }

    /// Every key that means this paper.
    pub fn keys_of(&self, target: &LinkTarget) -> HashSet<String> {
        let Some(i) = self.at(target) else {
            return HashSet::new();
        };
        let known = self.given.keys().chain(self.seen.keys());
        let is_its = |key: &&String| self.place(key).is_some_and(|(at, _)| at == i);
        let all = known.chain(self.fresh.keys());
        all.filter(is_its).cloned().collect()
    }

    /// The paper, and the key to cite it with.
    pub fn with_key(&self, target: &LinkTarget) -> Option<(&Paper, &str)> {
        let i = self.at(target)?;
        Some((&self.papers[i], &self.offered[i]))
    }

    /// What a paper is searched by, as `suggest::words_of` gives it.
    pub fn words(&self, i: usize) -> &str {
        let all = self.words.get_or_init(|| {
            let papers = self.papers.iter().zip(&self.offered);
            papers
                .map(|(paper, key)| words_of(paper, &paper.zotero, key))
                .collect()
        });
        &all[i]
    }

    pub fn cited(&self, i: usize) -> CitedPaper {
        let paper = &self.papers[i];
        CitedPaper {
            key: self.offered[i].clone(),
            reference: paper.reference.clone(),
            title: paper.title.clone(),
            authors: paper.authors.lines().map(str::to_string).collect(),
            whole_names: paper.whole_names.lines().map(str::to_string).collect(),
            year: paper.year,
            venue: paper.venue.clone(),
        }
    }

    /// What a note shows for each key in it.
    pub fn citation(&self, key: &str) -> Citation {
        let first = self.place(key);
        let others = self.others(key).take(MOST_OTHERS);
        let others: Vec<_> = others.map(|i| self.cited(i)).collect();
        // Given to a paper that is gone, while Zotero has it for another one.
        let is_reused = first.is_some_and(|(_, is_given)| !is_given && self.was_given(key));
        Citation {
            key: key.to_string(),
            paper: first.map(|(i, _)| self.cited(i)),
            is_unsure: is_reused || !others.is_empty(),
            others,
            was_known: self.was_given(key) || self.seen.contains_key(key),
        }
    }
}

// ---------------------------------------------------------------------------
// Kept between two letters of a search

/// The library as it was last read. Any write to the database makes it old.
#[derive(Default)]
pub struct Cache(Mutex<Option<(i64, Arc<Library>)>>);

impl Cache {
    pub fn get(&self, conn: &Connection) -> AppResult<Arc<Library>> {
        let now: i64 = conn.query_row("SELECT total_changes()", [], |r| r.get(0))?;
        let mut kept = self
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some((_, library)) = kept.as_ref().filter(|(then, _)| *then == now) {
            return Ok(library.clone());
        }
        let library = Arc::new(Library::load(conn)?);
        *kept = Some((now, library.clone()));
        Ok(library)
    }
}
