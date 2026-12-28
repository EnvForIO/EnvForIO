//! Which papers of the library cite which, found in the texts of the PDFs
//! that a sync has just brought into the index (`texts`), and only when one
//! of them or a title changed.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::ops::DerefMut;

use rusqlite::{params, Connection, OptionalExtension};

use crate::domain::library_map::Finder;
use crate::errors::AppResult;
use crate::service::find::index::Index;

#[derive(Hash)]
struct Item {
    key: String,
    work: String,
    title: String,
    arxiv_id: Option<String>,
    pdf_key: Option<String>,
}

fn items(conn: &Connection) -> AppResult<Vec<Item>> {
    let mut stmt = conn.prepare(
        "SELECT key, coalesce(work, key), title, arxiv_id, pdf_key FROM zotero_items ORDER BY key",
    )?;
    let items = stmt
        .query_map([], |r| {
            Ok(Item {
                key: r.get(0)?,
                work: r.get(1)?,
                title: r.get(2)?,
                arxiv_id: r.get(3)?,
                pdf_key: r.get(4)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(items)
}

/// What the texts were when the citations were last found; None when no
/// library is connected.
fn seen(conn: &Connection) -> AppResult<Option<Option<String>>> {
    let row = conn.query_row("SELECT texts FROM zotero_state", [], |r| r.get(0));
    Ok(row.optional()?)
}

/// Brings the citations up to date with the texts of the index. The database
/// is not held meanwhile: a large library takes a second or two.
pub fn update<C: DerefMut<Target = Connection>>(
    lock: impl Fn() -> C,
    index: &Index,
) -> AppResult<()> {
    let (items, seen_texts) = {
        let db = lock();
        (items(&db)?, seen(&db)?)
    };
    let versions: BTreeMap<String, i64> = index.versions()?.into_iter().collect();
    let mut state = DefaultHasher::new();
    (&items, &versions).hash(&mut state);
    let texts = format!("{:016x}", state.finish());
    if seen_texts.is_none_or(|seen| seen.as_deref() == Some(texts.as_str())) {
        return Ok(()); // disconnected meanwhile, or nothing is new
    }

    let names = items
        .iter()
        .map(|i| (i.title.as_str(), i.arxiv_id.as_deref()));
    let finder = Finder::new(names);
    let of_pdf: HashMap<&str, &Item> = items
        .iter()
        .filter_map(|i| Some((i.pdf_key.as_deref()?, i)))
        .collect();
    let mut citations = BTreeSet::new();
    for pdf_key in versions.keys() {
        let Some(citing) = of_pdf.get(pdf_key.as_str()) else {
            continue;
        };
        let sentences = index.page(pdf_key, None)?;
        let text: Vec<&str> = sentences.iter().map(|s| s.text.as_str()).collect();
        // A paper has its own title in it, and with that any shorter title
        // that is a part of it.
        let own = finder.cited_in(&citing.title);
        for i in finder.cited_in(&text.join(" ")) {
            if !own.contains(&i) && items[i].work != citing.work {
                citations.insert((citing.key.as_str(), items[i].key.as_str()));
            }
        }
    }

    let mut db = lock();
    if seen(&db)?.is_none() {
        return Ok(()); // disconnected meanwhile
    }
    let tx = db.transaction()?;
    tx.execute("DELETE FROM zotero_citations", [])?;
    let mut add = tx.prepare("INSERT INTO zotero_citations (citing, cited) VALUES (?1, ?2)")?;
    for (citing, cited) in &citations {
        add.execute(params![citing, cited])?;
    }
    drop(add);
    tx.execute("UPDATE zotero_state SET texts = ?1", params![texts])?;
    tx.commit()?;
    Ok(())
}
