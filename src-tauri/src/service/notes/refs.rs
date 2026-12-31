//! Links from notes to ideas, papers, projects and runs:
//!
//! ```text
//! [[idea:20261227-101502-123|Uncertainty-aware pseudo labels]]
//! [[project:20261103-090000-007|Thesis]]
//! [[paper:10.1038/nature14539|LeCun 2015, Deep learning]]
//! [[paper:arXiv:1706.03762|Vaswani 2017, Attention Is All You Need]]
//! [[paper:zotero:ABCD2345|...]]  [[paper:20261227-101502-123|...]]
//! [[run:20261227-091500-000-4711|72.9]]
//! ```
//!
//! The part after `|` is for people, and is what the title was when the link
//! was made. The part before it is what the link goes by, and never changes:
//! - ideas and projects by when they were added. Not by their number in the
//!   database, which can be given again after a deletion, and changes when a
//!   deletion is undone
//! - papers by DOI, else arXiv number, else Zotero key, else when they were
//!   added, so a link to a paper also means something outside EnvForIO
//! - a citation, `[@vaswani2017attention]`, counts as a link to its paper: see
//!   `service::citations`. Here it is `cite:vaswani2017attention`
//! - runs by when they started and their process: see `run_refs`

use std::collections::{BTreeSet, HashMap, HashSet};

use chrono::{DateTime, Utc};
use rusqlite::Connection;

use super::run_refs;
use crate::domain::notes::links::{Kind, Link};
use crate::entity::note::{LinkKind, LinkSuggestion, LinkTarget};
use crate::errors::AppResult;
use crate::service::citations::Library;

const MOST_SUGGESTED: usize = 5; // of each kind
const ARXIV: &str = "arXiv:";
const ZOTERO: &str = "zotero:";
const CITE: &str = "cite:"; // only in here, never in a note

/// A link to a paper, as `[[` would write it.
pub struct PaperLink {
    pub title: String,
    pub insert: String,
}

struct Titled {
    id: i64,
    title: String,
    added: String, // the key made from `created_at`
}

struct PaperRef {
    id: Option<i64>, // None: only in Zotero
    title: String,
    author: String, // family name of the first one
    year: Option<i64>,
    doi: Option<String>,
    arxiv_id: Option<String>,
    zotero_key: Option<String>,
    zotero_keys: String, // also of its copies in other libraries and its PDF
    added: String,
}

/// "20261227-101502-123", UTC.
fn key(created_at: &str) -> String {
    DateTime::parse_from_rfc3339(created_at)
        .map(|at| {
            let at = at.with_timezone(&Utc);
            at.format("%Y%m%d-%H%M%S-%3f").to_string()
        })
        .unwrap_or_default()
}

fn titled(conn: &Connection, sql: &str) -> AppResult<Vec<Titled>> {
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map([], |r| {
        Ok(Titled {
            id: r.get(0)?,
            title: r.get(1)?,
            added: key(&r.get::<_, String>(2)?),
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn ideas(conn: &Connection) -> AppResult<Vec<Titled>> {
    titled(
        conn,
        "SELECT id, title, created_at FROM ideas ORDER BY updated_at DESC, id DESC",
    )
}

fn projects(conn: &Connection) -> AppResult<Vec<Titled>> {
    titled(
        conn,
        "SELECT id, name, created_at FROM projects ORDER BY is_archived, updated_at DESC, id DESC",
    )
}

/// The papers in EnvForIO, then those only in Zotero.
fn papers(conn: &Connection) -> AppResult<Vec<PaperRef>> {
    let mut stmt = conn.prepare(
        "WITH known (work, keys) AS (
             SELECT coalesce(work, key), group_concat(key || ' ' || coalesce(pdf_key, ''), ' ')
               FROM zotero_items GROUP BY 1)
         SELECT p.id, p.title, p.authors, p.year, p.doi, p.arxiv_id, p.zotero_key, p.created_at,
                coalesce(k.keys, '') || ' ' || coalesce(p.zotero_key, ''), p.whole_names
           FROM papers p LEFT JOIN zotero_items z ON z.key = p.zotero_key
           LEFT JOIN known k ON k.work = coalesce(z.work, z.key)
         UNION ALL
         SELECT NULL, z.title, z.authors, z.year, z.doi, z.arxiv_id, z.key, '', k.keys, z.whole_names
           FROM zotero_items z JOIN known k ON k.work = z.key
          WHERE NOT EXISTS (SELECT 1 FROM zotero_items c JOIN papers p ON p.zotero_key = c.key
                             WHERE coalesce(c.work, c.key) = z.key)",
    )?;
    let rows = stmt.query_map([], |r| {
        let authors: String = r.get(2)?;
        let first = authors.lines().next().unwrap_or_default();
        let whole: String = r.get(9)?;
        let author = match whole.lines().any(|name| name == first) {
            true => first, // an organisation
            false => first.split_whitespace().last().unwrap_or_default(),
        };
        Ok(PaperRef {
            id: r.get(0)?,
            title: r.get(1)?,
            author: author.into(),
            year: r.get(3)?,
            doi: r.get(4)?,
            arxiv_id: r.get(5)?,
            zotero_key: r.get(6)?,
            zotero_keys: r.get(8)?,
            added: key(&r.get::<_, String>(7)?),
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn by_first(
    doi: Option<&String>,
    arxiv_id: Option<&String>,
    zotero_key: Option<&String>,
) -> Option<String> {
    // A few old DOIs have signs that would end the link.
    let fits = |id: &&String| !id.contains(['[', ']', '|', '#', '^']);
    let arxiv = arxiv_id.map(|id| format!("{ARXIV}{id}"));
    let zotero = zotero_key.map(|k| format!("{ZOTERO}{k}"));
    doi.filter(fits).cloned().or(arxiv).or(zotero)
}

/// What a link to this paper goes by, `paper:` and all.
pub fn paper(
    doi: Option<&String>,
    arxiv_id: Option<&String>,
    zotero_key: Option<&String>,
    created_at: &str,
) -> String {
    let by = by_first(doi, arxiv_id, zotero_key).unwrap_or_else(|| key(created_at));
    format!("paper:{by}")
}

/// The reference of a citation with this key.
pub(super) fn cited(key: &str) -> String {
    format!("{CITE}{key}")
}

/// What `named` and `leads_to` know a link by.
pub(super) fn reference_of(link: &Link) -> String {
    match link.kind {
        Kind::Cite => cited(&link.target),
        _ => link.target.clone(),
    }
}

impl PaperRef {
    fn reference(&self) -> String {
        let (doi, arxiv_id) = (self.doi.as_ref(), self.arxiv_id.as_ref());
        by_first(doi, arxiv_id, self.zotero_key.as_ref()).unwrap_or_else(|| self.added.clone())
    }

    fn is(&self, reference: &str) -> bool {
        let same = |id: &Option<String>, text: &str| {
            id.as_ref().is_some_and(|id| id.eq_ignore_ascii_case(text))
        };
        if let Some(id) = reference.strip_prefix(ARXIV) {
            return same(&self.arxiv_id, id);
        }
        if let Some(key) = reference.strip_prefix(ZOTERO) {
            let mut keys = self.zotero_keys.split_whitespace();
            return keys.any(|k| k.eq_ignore_ascii_case(key));
        }
        same(&self.doi, reference) || (!self.added.is_empty() && self.added == reference)
    }

    fn target(&self) -> LinkTarget {
        match self.id {
            Some(id) => LinkTarget::Paper { id },
            None => LinkTarget::ZoteroItem {
                key: self.zotero_key.clone().unwrap_or_default(),
            },
        }
    }

    /// Every reference that `is` this paper, as `normal` writes them.
    fn references(&self) -> Vec<String> {
        let with = |start: &str, id: &str| format!("{start}{}", id.to_lowercase());
        let zotero = self.zotero_keys.split_whitespace();
        let mut all: Vec<_> = zotero.map(|key| with(ZOTERO, key)).collect();
        all.extend(self.doi.as_ref().map(|doi| with("", doi)));
        all.extend(self.arxiv_id.as_ref().map(|id| with(ARXIV, id)));
        all.extend(Some(self.added.clone()).filter(|added| !added.is_empty()));
        all
    }

    /// "LeCun 2015, Deep learning".
    fn label(&self) -> String {
        let by = match (self.author.as_str(), self.year) {
            ("", None) => return self.title.clone(),
            ("", Some(year)) => year.to_string(),
            (author, None) => author.to_string(),
            (author, Some(year)) => format!("{author} {year}"),
        };
        format!("{by}, {}", self.title)
    }
}

/// The ideas, papers, projects and runs that have every word of `search`.
pub fn suggest(conn: &Connection, search: &str) -> AppResult<Vec<LinkSuggestion>> {
    let words: Vec<String> = search
        .to_lowercase()
        .split_whitespace()
        .map(String::from)
        .collect();
    if words.is_empty() {
        return Ok(Vec::new()); // `[[` alone offers notes
    }
    let fits = |label: &str| {
        let label = label.to_lowercase();
        words.iter().all(|word| label.contains(word))
    };
    let offer = |kind, prefix: &str, reference: &str, label: String| LinkSuggestion {
        insert: insert(prefix, reference, &label),
        about: String::new(),
        label,
        kind,
    };

    let mut all = Vec::new();
    let named = ideas(conn)?.into_iter().filter(|i| fits(&i.title));
    let named = named.take(MOST_SUGGESTED);
    all.extend(named.map(|i| offer(LinkKind::Idea, "idea", &i.added, i.title)));
    let cited = papers(conn)?.into_iter().filter(|p| fits(&p.label()));
    let cited = cited.take(MOST_SUGGESTED);
    all.extend(cited.map(|p| offer(LinkKind::Paper, "paper", &p.reference(), p.label())));
    let named = projects(conn)?.into_iter().filter(|p| fits(&p.title));
    let named = named.take(MOST_SUGGESTED);
    all.extend(named.map(|p| offer(LinkKind::Project, "project", &p.added, p.title)));
    all.extend(run_refs::suggest(conn, &words, MOST_SUGGESTED)?);
    Ok(all)
}

/// Whether a `[[target]]` is one of these and not a note.
pub(super) fn is_reference(target: &str) -> bool {
    ["idea:", "project:", "paper:", "run:"]
        .iter()
        .any(|start| target.starts_with(start))
}

/// A paper's reference with the letters that may differ in small ones.
fn normal(reference: &str) -> String {
    let start = [ARXIV, ZOTERO]
        .into_iter()
        .find(|start| reference.starts_with(start))
        .unwrap_or_default();
    format!("{start}{}", reference[start.len()..].to_lowercase())
}

fn titled_or(title: &str) -> String {
    match title.is_empty() {
        true => "Untitled".into(),
        false => title.into(),
    }
}

/// Where each reference leads and what that is called now, all at once.
/// Those that lead to nothing any more are left out.
pub(super) fn named(
    conn: &Connection,
    targets: &BTreeSet<&str>,
) -> AppResult<HashMap<String, (LinkTarget, String)>> {
    let of = |start: &str| -> Vec<(String, String)> {
        let these = targets.iter().filter_map(|t| {
            let key = t.strip_prefix(start)?;
            Some((t.to_string(), key.to_string()))
        });
        these.collect()
    };
    let mut found = HashMap::new();

    let mut add =
        |wanted: Vec<(String, String)>, all: Vec<Titled>, target: fn(i64) -> LinkTarget| {
            let all = all.into_iter().rev(); // the first one counts
            let all: HashMap<_, _> = all.map(|t| (t.added, (t.id, t.title))).collect();
            found.extend(wanted.into_iter().filter_map(|(written, key)| {
                let (id, title) = all.get(&key)?;
                Some((written, (target(*id), title.clone())))
            }));
        };
    let wanted = of("idea:");
    if !wanted.is_empty() {
        add(wanted, ideas(conn)?, |id| LinkTarget::Idea { id });
    }
    let wanted = of("project:");
    if !wanted.is_empty() {
        add(wanted, projects(conn)?, |id| LinkTarget::Project { id });
    }

    let wanted = of(CITE);
    if !wanted.is_empty() {
        let library = Library::load(conn)?;
        found.extend(wanted.into_iter().filter_map(|(written, key)| {
            let paper = library.find(&key)?.paper;
            Some((written, (paper.target(), titled_or(&paper.title))))
        }));
    }
    let wanted = of("paper:");
    if !wanted.is_empty() {
        let all = papers(conn)?;
        let mut by_reference = HashMap::new();
        for paper in &all {
            for reference in paper.references() {
                by_reference.entry(reference).or_insert(paper);
            }
        }
        found.extend(wanted.into_iter().filter_map(|(written, reference)| {
            let paper = by_reference.get(&normal(&reference))?;
            Some((written, (paper.target(), titled_or(&paper.title))))
        }));
    }

    let wanted = of("run:");
    if !wanted.is_empty() {
        found.extend(run_refs::named(conn, wanted)?);
    }
    Ok(found)
}

/// The part between the brackets, for the ideas and projects by number.
pub struct Inserts {
    pub ideas: HashMap<i64, String>,
    pub projects: HashMap<i64, String>,
}

pub fn inserts(conn: &Connection) -> AppResult<Inserts> {
    let all = |prefix: &str, all: Vec<Titled>| {
        let one = |t: Titled| (t.id, insert(prefix, &t.added, &t.title));
        all.into_iter().map(one).collect()
    };
    Ok(Inserts {
        ideas: all("idea", ideas(conn)?),
        projects: all("project", projects(conn)?),
    })
}

pub(super) fn insert(prefix: &str, reference: &str, label: &str) -> String {
    format!("{prefix}:{reference}|{}", as_label(label))
}

/// Links to these papers and Zotero items, in this order, each paper once.
pub fn links_to(conn: &Connection, keys: &[String], ids: &[i64]) -> AppResult<Vec<PaperLink>> {
    let place = |p: &PaperRef| {
        let by_id = ids.iter().position(|id| p.id == Some(*id));
        let is_item = |key: &String| p.is(&format!("{ZOTERO}{key}"));
        by_id.or_else(|| Some(ids.len() + keys.iter().position(is_item)?))
    };
    let all = papers(conn)?.into_iter();
    let mut wanted: Vec<_> = all.filter_map(|p| Some((place(&p)?, p))).collect();
    wanted.sort_by_key(|(place, _)| *place);
    Ok(wanted
        .into_iter()
        .map(|(_, p)| PaperLink {
            insert: insert("paper", &p.reference(), &p.label()),
            title: match p.title.is_empty() {
                true => "Untitled".into(), // a file without details in Zotero
                false => p.title,
            },
        })
        .collect())
}

/// Without the signs that would end the link.
fn as_label(title: &str) -> String {
    let plain = title.replace('[', "(").replace(']', ")").replace('|', "/");
    plain.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Where a reference leads; None when `target` is not one, but a note.
pub fn follow(conn: &Connection, target: &str) -> AppResult<Option<LinkTarget>> {
    let target = target.split('|').next().unwrap_or(target).trim();
    let find = |all: Vec<Titled>, key: &str| all.into_iter().find(|t| t.added == key);
    let found = if let Some(key) = target.strip_prefix("idea:") {
        find(ideas(conn)?, key).map(|idea| LinkTarget::Idea { id: idea.id })
    } else if let Some(key) = target.strip_prefix("project:") {
        find(projects(conn)?, key).map(|project| LinkTarget::Project { id: project.id })
    } else if let Some(reference) = target.strip_prefix("paper:") {
        let mut all = papers(conn)?.into_iter();
        all.find(|p| p.is(reference)).map(|paper| paper.target())
    } else if let Some(key) = target.strip_prefix("run:") {
        run_refs::find(conn, key)?.map(|id| LinkTarget::Run { id })
    } else {
        return Ok(None);
    };
    Ok(Some(found.unwrap_or(LinkTarget::Gone)))
}

/// Tells the references that lead to `goal`, an idea, project, paper or run.
/// None does when it is gone, or when it is a file: those have no reference.
pub fn leads_to(conn: &Connection, goal: &LinkTarget) -> AppResult<impl Fn(&str) -> bool> {
    let added = |all: Vec<Titled>, id: i64| all.into_iter().find(|t| t.id == id).map(|t| t.added);
    let mut exact = None; // the whole reference
    let mut paper = None;
    let mut keys = HashSet::new(); // that cite it
    match goal {
        LinkTarget::Idea { id } => {
            exact = added(ideas(conn)?, *id).map(|key| format!("idea:{key}"));
        }
        LinkTarget::Project { id } => {
            exact = added(projects(conn)?, *id).map(|key| format!("project:{key}"));
        }
        LinkTarget::Paper { id } => {
            paper = papers(conn)?.into_iter().find(|p| p.id == Some(*id));
        }
        LinkTarget::ZoteroItem { key } => {
            let reference = format!("{ZOTERO}{key}");
            paper = papers(conn)?.into_iter().find(|p| p.is(&reference));
        }
        LinkTarget::Run { id } => {
            exact = run_refs::key_of(conn, *id)?.map(|key| format!("run:{key}"));
        }
        LinkTarget::Note { .. }
        | LinkTarget::File { .. }
        | LinkTarget::Missing { .. }
        | LinkTarget::Gone => {}
    }
    if paper.is_some() {
        keys = Library::load(conn)?.keys_of(goal);
    }
    Ok(move |target: &str| {
        let target = target.trim();
        if let Some(key) = target.strip_prefix(CITE) {
            return keys.contains(key);
        }
        exact.as_deref() == Some(target)
            || paper.as_ref().is_some_and(|p| {
                target
                    .strip_prefix("paper:")
                    .is_some_and(|reference| p.is(reference))
            })
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    fn library() -> Connection {
        let conn = open_in_memory();
        conn.execute_batch(
            "INSERT INTO ideas (id, title, created_at, updated_at) VALUES
                 (1, 'Pseudo labels [draft]', '2026-12-27T10:15:02.123456+00:00', 'u');
             INSERT INTO projects (id, name, created_at, updated_at) VALUES
                 (1, 'Thesis', '2026-11-03T17:00:00.007+08:00', 'u');
             INSERT INTO papers (id, title, authors, year, doi, arxiv_id, created_at, updated_at) VALUES
                 (1, 'Deep learning', 'Yann LeCun
Yoshua Bengio', 2015, '10.1038/nature14539', NULL, '2026-12-01T00:00:00Z', 'u'),
                 (2, 'By hand', '', NULL, NULL, NULL, '2026-12-02T00:00:00Z', 'u');
             INSERT INTO zotero_items (key, title, authors, year, venue, kind, arxiv_id, url, summary, added_at) VALUES
                 ('ABCD2345', 'Attention Is All You Need', 'Ashish Vaswani', 2017, '', 'misc', '1706.03762', '', '', 'a');",
        )
        .unwrap();
        conn
    }

    fn inserted(conn: &Connection, search: &str) -> String {
        let all = suggest(conn, search).unwrap();
        assert_eq!(all.len(), 1, "{search}");
        all[0].insert.clone()
    }

    #[test]
    fn what_is_offered_leads_back() {
        let conn = library();
        let cases = [
            (
                "PSEUDO",
                "idea:20261227-101502-123|Pseudo labels (draft)",
                LinkTarget::Idea { id: 1 },
            ),
            (
                "thesis",
                "project:20261103-090000-007|Thesis",
                LinkTarget::Project { id: 1 },
            ),
            (
                "lecun deep",
                "paper:10.1038/nature14539|LeCun 2015, Deep learning",
                LinkTarget::Paper { id: 1 },
            ),
            (
                "by hand",
                "paper:20261202-000000-000|By hand",
                LinkTarget::Paper { id: 2 },
            ),
            (
                "vaswani",
                "paper:arXiv:1706.03762|Vaswani 2017, Attention Is All You Need",
                LinkTarget::ZoteroItem {
                    key: "ABCD2345".into(),
                },
            ),
        ];
        for (search, insert, target) in cases {
            assert_eq!(inserted(&conn, search), insert);
            let written = insert.split('|').next().unwrap();
            assert!(leads_to(&conn, &target).unwrap()(written));
            assert!(!leads_to(&conn, &target).unwrap()("paper:10.1/other"));
            assert_eq!(follow(&conn, insert).unwrap(), Some(target));
        }
        assert!(suggest(&conn, " ").unwrap().is_empty());
    }

    #[test]
    fn a_rename_changes_nothing_and_a_new_one_is_not_the_old_one() {
        let conn = library();
        let link = inserted(&conn, "pseudo");
        conn.execute("UPDATE ideas SET title = 'Other'", [])
            .unwrap();
        assert_eq!(
            follow(&conn, &link).unwrap(),
            Some(LinkTarget::Idea { id: 1 })
        );
        // SQLite gives the number 1 again.
        conn.execute_batch(
            "DELETE FROM ideas;
             INSERT INTO ideas (title, created_at, updated_at) VALUES ('New', '2027-01-01T00:00:00Z', 'u');",
        )
        .unwrap();
        assert_eq!(follow(&conn, &link).unwrap(), Some(LinkTarget::Gone));
        assert_eq!(follow(&conn, "Some note").unwrap(), None);
    }
}
