//! The texts and the highlights of the papers, brought into the index of
//! sentences (`service::find`). Part of a sync, so only after a click. The
//! first one reads every text, the next ones only what is new; one that is
//! interrupted keeps what it has read, and the next goes on from there.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::ops::DerefMut;

use rusqlite::Connection;
use tauri::async_runtime::spawn;

use super::fetch;
use crate::domain::day::now_timestamp;
use crate::domain::find::pdf::{drop_title, pieces, Piece};
use crate::entity::found::TextsRead;
use crate::entity::zotero::ZoteroState;
use crate::errors::AppResult;
use crate::service::find::index::{Index, Marked};

const AT_ONCE: usize = 8; // texts asked for; Zotero answers in about 20 ms

struct Item {
    key: String,
    title: String,
    work: String,
    pdf_key: Option<String>,
    library: i64,
}

fn items(conn: &Connection) -> AppResult<Vec<Item>> {
    let mut stmt = conn.prepare(
        "SELECT z.key, coalesce(z.work, z.key), z.pdf_key, z.library, z.title FROM zotero_items z
           JOIN zotero_libraries l ON l.id = z.library ORDER BY l.position, l.id, z.key",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Item {
            key: r.get(0)?,
            work: r.get(1)?,
            pdf_key: r.get(2)?,
            library: r.get(3)?,
            title: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// What went wrong: Zotero, or our own file.
enum Stop {
    Zotero(ZoteroState),
    Index(crate::errors::AppError),
    Disconnected,
}

impl From<ZoteroState> for Stop {
    fn from(state: ZoteroState) -> Self {
        Self::Zotero(state)
    }
}

impl From<crate::errors::AppError> for Stop {
    fn from(e: crate::errors::AppError) -> Self {
        Self::Index(e)
    }
}

/// Whether the index now has all there is. That Zotero stopped answering is
/// no error: the library itself has been read. `goes_on`: false once the
/// user has disconnected.
pub async fn update<C: DerefMut<Target = Connection>>(
    lock: impl Fn() -> C,
    index: &Index,
    base: &str,
    server_id: &str,
    goes_on: impl Fn() -> bool,
    tell: impl Fn(TextsRead),
) -> AppResult<bool> {
    let items = items(&lock())?;
    let update = Update {
        index,
        base,
        server_id,
        goes_on: &goes_on,
        tell,
    };
    let done = update.run(&items).await;
    if !goes_on() {
        index.clear(); // also of what came in since
        return Ok(false);
    }
    match done {
        Ok(()) => Ok(true),
        Err(Stop::Index(e)) => Err(e),
        Err(Stop::Zotero(state)) => {
            log::warn!("not all texts read: {state:?}");
            Ok(false)
        }
        Err(Stop::Disconnected) => Ok(false),
    }
}

struct Update<'a, G, T> {
    index: &'a Index,
    base: &'a str,
    server_id: &'a str,
    goes_on: G,
    tell: T,
}

/// A text to read, of the first copy of a paper that has one.
struct Wanted {
    pdf_key: String,
    item_key: String,
    title: String,
    library: i64,
    version: i64,
}

impl<G: Fn() -> bool, T: Fn(TextsRead)> Update<'_, G, T> {
    async fn run(&self, items: &[Item]) -> Result<(), Stop> {
        let client = fetch::client()?;
        self.index.use_for(self.server_id)?;
        let mut libraries: Vec<i64> = items.iter().map(|i| i.library).collect();
        libraries.dedup(); // they come library by library
        if libraries.is_empty() {
            libraries.push(0);
        }
        let mut versions: BTreeMap<String, i64> = BTreeMap::new();
        for library in &libraries {
            match fetch::text_versions(&client, self.base, *library, self.server_id).await {
                Ok(of) => versions.extend(of),
                Err(state) if *library == 0 || state == ZoteroState::Unreachable => {
                    return Err(state.into());
                }
                // One group that cannot be read does not spoil the rest.
                Err(_) => {
                    let of_group = format!("{library}/");
                    let known = self.index.versions()?.into_iter();
                    versions.extend(known.filter(|(key, _)| key.starts_with(&of_group)));
                }
            }
        }

        // One text for each paper, whatever the number of its copies.
        let mut works = HashSet::new();
        let mut wanted = Vec::new();
        for item in items {
            let Some(pdf_key) = &item.pdf_key else {
                continue;
            };
            let Some(version) = versions.get(pdf_key) else {
                continue;
            };
            if works.insert(&item.work) {
                wanted.push(Wanted {
                    pdf_key: pdf_key.clone(),
                    item_key: item.key.clone(),
                    title: item.title.clone(),
                    library: item.library,
                    version: *version,
                });
            }
        }
        self.index
            .keep_only(&wanted.iter().map(|w| w.pdf_key.as_str()).collect())?;
        let known = self.index.versions()?;
        wanted.retain(|w| known.get(&w.pdf_key) != Some(&w.version));
        self.read_highlights(&client, items, &libraries).await?;
        self.read_texts(&client, &wanted).await?;
        self.index.set_read(&now_timestamp())?;
        Ok(())
    }

    async fn read_texts(&self, client: &reqwest::Client, wanted: &[Wanted]) -> Result<(), Stop> {
        let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
        let total = count(wanted.len());
        for (i, some) in wanted.chunks(AT_ONCE).enumerate() {
            if !(self.goes_on)() {
                return Err(Stop::Disconnected);
            }
            (self.tell)(TextsRead {
                done: count(i * AT_ONCE),
                total,
            });
            let mut asked = Vec::new();
            for w in some {
                let (client, base) = (client.clone(), self.base.to_string());
                let (library, key) = (w.library, w.pdf_key.clone());
                asked.push(spawn(async move {
                    let text = fetch::text(&client, &base, library, &key).await?;
                    let pieces = text.map(|t| pieces(&t.content, t.pages));
                    Ok::<Vec<Piece>, ZoteroState>(pieces.unwrap_or_default())
                }));
            }
            for (w, task) in some.iter().zip(asked) {
                let mut pieces = task.await.map_err(|_| ZoteroState::Unexpected)??;
                drop_title(&mut pieces, &w.title);
                // Also one without a word: it need not be asked for again.
                self.index
                    .put(&w.pdf_key, &w.item_key, w.version, &pieces)?;
            }
        }
        Ok(())
    }

    /// All of a library's at once, when something in it has changed.
    async fn read_highlights(
        &self,
        client: &reqwest::Client,
        items: &[Item],
        libraries: &[i64],
    ) -> Result<(), Stop> {
        self.index.keep_libraries(libraries)?;
        let of_pdf: HashMap<&str, &str> = items
            .iter()
            .filter_map(|i| Some((i.pdf_key.as_deref()?, i.key.as_str())))
            .collect();
        let known: HashSet<&str> = items.iter().map(|i| i.key.as_str()).collect();
        let mut owner = None;
        for &library in libraries {
            let before = self.index.highlights_version(library)?;
            let answer = match fetch::highlights(client, self.base, library, before).await {
                Ok(Some(answer)) => answer,
                Err(state) if library == 0 || state == ZoteroState::Unreachable => {
                    return Err(state.into());
                }
                Ok(None) | Err(_) => continue, // nothing new, or a group as above
            };
            if library == 0 {
                owner = answer.owner;
            } else if owner.is_none() && answer.highlights.iter().any(|h| h.by.is_some()) {
                owner = fetch::owner(client, self.base).await?;
            }
            // A paper can have more than one PDF: whose is it?
            let mut parents: HashMap<String, Option<String>> = HashMap::new();
            let mut marked = Vec::new();
            for h in answer.highlights {
                let pdf_key = fetch::in_library(library, &h.attachment);
                let item_key = match of_pdf.get(pdf_key.as_str()) {
                    Some(item) => Some((*item).to_string()),
                    None => {
                        if !parents.contains_key(&pdf_key) {
                            let parent =
                                fetch::parent(client, self.base, library, &h.attachment).await?;
                            parents.insert(pdf_key.clone(), parent);
                        }
                        parents[&pdf_key].clone()
                    }
                };
                let Some(item_key) = item_key.filter(|k| known.contains(k.as_str())) else {
                    continue; // in the bin, or on nothing the Library shows
                };
                marked.push(Marked {
                    key: h.key,
                    library,
                    pdf_key,
                    item_key,
                    text: h.text,
                    comment: h.comment,
                    page_label: h.page_label,
                    page: h.page,
                    at: h.at,
                    is_mine: library == 0 || (h.by.is_some() && h.by == owner),
                });
            }
            if !(self.goes_on)() {
                return Err(Stop::Disconnected);
            }
            self.index
                .put_highlights(library, answer.version, &marked)?;
        }
        Ok(())
    }
}
