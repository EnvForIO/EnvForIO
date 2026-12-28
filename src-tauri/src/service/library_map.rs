//! Maps of the user's own papers, made anew each time from the copy of the
//! Zotero library and the papers only in EnvForIO. The rules are in
//! `domain::library_map`.

use std::collections::{HashMap, HashSet};

use rusqlite::Connection;

use crate::domain::library_map::{Library, Likeness, Tie};
use crate::entity::library_map::{LibraryMap, LibraryMapRequest, MapLink, MapPaper, MapTarget};
use crate::errors::AppResult;

/// Papers on one map. More are a ball of wool, and placing 5,000 of them held
/// up the window for 14 seconds.
const MOST: usize = 600;

/// All papers, one for each work, as last read from the database.
pub struct Papers {
    papers: Vec<Paper>,
    places: HashMap<String, usize>, // by the id of every copy
    cites: Vec<(usize, usize)>,
    has_citations: bool,
}

struct Paper {
    id: String,
    title: String,
    authors: String, // one a line
    year: Option<i64>,
    venue: String,
    summary: String,
    has_notes: bool,
}

const ITEMS: &str = "SELECT z.key, z.title, z.authors, z.year, z.venue, z.summary,
        EXISTS (SELECT 1 FROM papers p JOIN zotero_items c ON c.key = p.zotero_key
                 WHERE c.work = z.work AND trim(p.notes) <> '')
   FROM zotero_items z WHERE z.key = coalesce(z.work, z.key) ORDER BY z.key";
const OWN_PAPERS: &str = "SELECT 'paper-' || id, title, authors, year, venue, summary,
        trim(notes) <> ''
   FROM papers WHERE zotero_key IS NULL OR zotero_key NOT IN (SELECT key FROM zotero_items)
  ORDER BY id";

impl Papers {
    pub fn read(conn: &Connection) -> AppResult<Self> {
        let mut papers = Vec::new();
        for sql in [ITEMS, OWN_PAPERS] {
            let mut stmt = conn.prepare(sql)?;
            let rows = stmt.query_map([], |r| {
                Ok(Paper {
                    id: r.get(0)?,
                    title: r.get(1)?,
                    authors: r.get(2)?,
                    year: r.get(3)?,
                    venue: r.get(4)?,
                    summary: r.get(5)?,
                    has_notes: r.get(6)?,
                })
            })?;
            for paper in rows {
                papers.push(paper?);
            }
        }
        let mut places: HashMap<String, usize> = papers
            .iter()
            .enumerate()
            .map(|(i, p)| (p.id.clone(), i))
            .collect();
        let pairs = |sql: &str| -> AppResult<Vec<(String, String)>> {
            let mut stmt = conn.prepare(sql)?;
            let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
            Ok(rows.collect::<Result<_, _>>()?)
        };
        for (copy, work) in pairs("SELECT key, work FROM zotero_items WHERE work <> key")? {
            if let Some(&place) = places.get(&work) {
                places.insert(copy, place);
            }
        }
        let cites: HashSet<(usize, usize)> = pairs("SELECT citing, cited FROM zotero_citations")?
            .iter()
            .filter_map(|(a, b)| Some((*places.get(a)?, *places.get(b)?)))
            .filter(|(a, b)| a != b)
            .collect();
        let mut cites: Vec<_> = cites.into_iter().collect();
        cites.sort_unstable();
        let has_citations = conn.query_row(
            // Without Zotero nobody ever looked for them either.
            "SELECT EXISTS (SELECT 1 FROM zotero_state)
                AND NOT EXISTS (SELECT 1 FROM zotero_state WHERE texts IS NULL)",
            [],
            |r| r.get(0),
        )?;
        Ok(Self {
            papers,
            places,
            cites,
            has_citations,
        })
    }

    fn likeness(&self) -> Likeness {
        Likeness::new(
            self.papers
                .iter()
                .map(|p| (p.title.as_str(), p.summary.as_str())),
        )
    }

    /// The papers asked for and how they are tied. Those that are gone are
    /// left out, and of more than `MOST` all but those with the most ties.
    pub fn map(&self, request: &LibraryMapRequest) -> LibraryMap {
        let own = request.paper_ids.iter().map(|id| format!("paper-{id}"));
        let mut names: HashMap<usize, String> = HashMap::new();
        let mut on_map = Vec::new();
        for id in request.keys.iter().cloned().chain(own) {
            let Some(&place) = self.places.get(&id) else {
                continue;
            };
            // Named as asked for: in a group the list has the group's copy.
            if names.insert(place, id).is_none() {
                on_map.push(place);
            }
        }
        let likeness = self.likeness();
        let mut ties = self.library(&likeness).ties(&on_map);
        let mut count: HashMap<usize, usize> = HashMap::new();
        for tie in &ties {
            *count.entry(tie.a).or_default() += 1;
            *count.entry(tie.b).or_default() += 1;
        }
        on_map.sort_by_key(|p| (std::cmp::Reverse(count.get(p).copied()), *p));
        let total = on_map.len();
        if total > MOST {
            on_map.truncate(MOST);
            let shown: HashSet<usize> = on_map.iter().copied().collect();
            ties.retain(|tie| shown.contains(&tie.a) && shown.contains(&tie.b));
        }
        let papers = on_map.into_iter().map(|p| (p, 0.0)).collect();
        LibraryMap {
            total: total as i64,
            ..self.drawn(None, papers, &ties, |p| names[&p].clone())
        }
    }

    /// The papers closest to one, of the whole library. None if it is gone.
    pub fn around(&self, target: &MapTarget) -> Option<LibraryMap> {
        let centre = *self.places.get(&match target {
            MapTarget::Item(key) => key.clone(),
            MapTarget::Paper(id) => format!("paper-{id}"),
        })?;
        let likeness = self.likeness();
        let library = self.library(&likeness);
        let mut papers = vec![(centre, 1.0)];
        papers.extend(library.around(centre));
        let places: Vec<usize> = papers.iter().map(|(p, _)| *p).collect();
        let ties = library.ties_around(&places);
        Some(self.drawn(Some(centre), papers, &ties, |p| self.papers[p].id.clone()))
    }

    fn library<'a>(&'a self, likeness: &'a Likeness) -> Library<'a> {
        Library {
            likeness,
            cites: &self.cites,
        }
    }

    fn drawn(
        &self,
        centre: Option<usize>,
        papers: Vec<(usize, f64)>,
        ties: &[Tie],
        id: impl Fn(usize) -> String,
    ) -> LibraryMap {
        let mut cited: HashMap<usize, i64> = HashMap::new();
        for (_, b) in &self.cites {
            *cited.entry(*b).or_default() += 1;
        }
        let paper = |(place, closeness): (usize, f64)| {
            let paper = &self.papers[place];
            MapPaper {
                id: id(place),
                title: paper.title.clone(),
                authors: paper.authors.lines().map(str::to_string).collect(),
                year: paper.year,
                venue: paper.venue.clone(),
                cited_here: cited.get(&place).copied().unwrap_or(0),
                has_notes: paper.has_notes,
                closeness,
            }
        };
        let link = |tie: &Tie| MapLink {
            a: id(tie.a),
            b: id(tie.b),
            weight: tie.weight,
            cites: tie.cites,
        };
        LibraryMap {
            centre: centre.map(&id),
            total: papers.len() as i64,
            papers: papers.into_iter().map(paper).collect(),
            links: ties.iter().map(link).collect(),
            has_citations: self.has_citations,
        }
    }
}

#[cfg(test)]
mod tests;
