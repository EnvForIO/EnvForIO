//! The notes and what they link to, as dots and lines. Made anew each time
//! from the notes in memory; the names of ideas, papers, projects and runs
//! come from the database. Nothing of it is kept.
//!
//! - links to files that are not notes (images, PDFs) are left out
//! - so are links to an idea, paper, project or run that was deleted
//! - so are templates: what is in them is said of notes to come
//! - a note that is not there yet is one dot, whoever links to it

use std::collections::{BTreeMap, BTreeSet, HashMap};

use rusqlite::Connection;

use super::query::missing;
use super::{refs, Notes};
use crate::domain::notes::links::{Kind, Link};
use crate::domain::notes::places::folded;
use crate::domain::notes::templates::is_template;
use crate::domain::notes::{note_name, without_md};
use crate::entity::note::{GraphNode, LinkTarget, NotesGraph};
use crate::errors::AppResult;

/// What Obsidian opens beside notes: a link to one that is not there is a
/// lost file, not a note to write.
const FILES: &str = "avif bmp gif jpeg jpg png svg webp flac m4a mp3 ogg wav 3gp mkv mov mp4 \
                     ogv webm pdf canvas base csv docx pptx py txt xlsx zip";

/// The notes and their links, before anything is known of the database.
pub struct Web {
    notes: Vec<String>,        // paths
    links: Vec<(usize, Goal)>, // from the note at this place
}

enum Goal {
    Note(usize),
    Reference(String), // see `refs`
    Missing { key: String, path: String },
}

/// What a link to nothing would be called, or None when no note was meant.
fn note_meant(link: &Link) -> Option<&str> {
    let name = match (without_md(&link.target), &link.kind) {
        (Some(name), _) => name,
        (None, Kind::Wiki) => &link.target,
        (None, Kind::Markdown { .. }) => return None, // a folder, a file
        (None, Kind::Cite) => return None,
    };
    let ending = name.rsplit_once('.').map(|(_, end)| end.to_lowercase());
    let is_file = ending.is_some_and(|end| FILES.split(' ').any(|file| file == end));
    (!is_file && !note_name(name).trim().is_empty()).then_some(name)
}

impl Notes {
    pub fn web(&self) -> Web {
        let state = self.state();
        let Some(folder) = &state.folder else {
            return Web {
                notes: Vec::new(),
                links: Vec::new(),
            };
        };
        let places = folder.places();
        let notes = || folder.notes.iter().filter(|(path, _)| !is_template(path));
        let at: HashMap<&str, usize> = notes().map(|(path, _)| path.as_str()).zip(0..).collect();
        let mut links = Vec::new();
        for (i, (from, entry)) in notes().enumerate() {
            for link in entry.body.iter().flat_map(|body| &body.links) {
                if link.kind == Kind::Cite {
                    links.push((i, Goal::Reference(refs::cited(&link.target))));
                } else if link.kind == Kind::Wiki && refs::is_reference(&link.target) {
                    links.push((i, Goal::Reference(link.target.clone())));
                } else if let Some(path) = places.resolve(from, link) {
                    // Else a file that is there.
                    links.extend(at.get(path).map(|to| (i, Goal::Note(*to))));
                } else if let Some(name) = note_meant(link) {
                    let key = folded(name);
                    let path = missing(from, &link.target);
                    links.push((i, Goal::Missing { key, path }));
                }
            }
        }
        Web {
            notes: notes().map(|(path, _)| path.clone()).collect(),
            links,
        }
    }
}

/// Everything found so far; a thing linked to twice is there once.
struct Dots {
    nodes: Vec<GraphNode>,
    at: BTreeMap<String, usize>, // by id
}

impl Dots {
    fn place(&mut self, id: String, name: &str, target: LinkTarget) -> usize {
        *self.at.entry(id.clone()).or_insert_with(|| {
            self.nodes.push(GraphNode {
                id,
                name: name.to_string(),
                target,
            });
            self.nodes.len() - 1
        })
    }
}

/// `web` with the names of all that is in the database.
pub fn graph(conn: &Connection, web: Web) -> AppResult<NotesGraph> {
    let references = web.links.iter().filter_map(|(_, goal)| match goal {
        Goal::Reference(target) => Some(target.as_str()),
        _ => None,
    });
    let known = refs::named(conn, &references.collect::<BTreeSet<_>>())?;

    let mut dots = Dots {
        nodes: Vec::with_capacity(web.notes.len()),
        at: BTreeMap::new(),
    };
    for path in web.notes {
        let id = format!("note:{path}");
        let name = note_name(&path).to_string();
        dots.place(id, &name, LinkTarget::Note { path });
    }
    let mut links = BTreeSet::new(); // each once, however often it is written
    for (from, goal) in web.links {
        let to = match goal {
            Goal::Note(to) => to,
            Goal::Missing { key, path } => {
                let name = note_name(&path).to_string();
                dots.place(
                    format!("missing:{key}"),
                    &name,
                    LinkTarget::Missing { path },
                )
            }
            Goal::Reference(target) => match known.get(&target) {
                Some((target, name)) => dots.place(id_of(target), name, target.clone()),
                None => continue, // deleted
            },
        };
        if to != from {
            links.insert((from, to));
        }
    }
    let place = |i: usize| u32::try_from(i).unwrap_or(u32::MAX);
    Ok(NotesGraph {
        nodes: dots.nodes,
        links: links.iter().map(|l| [place(l.0), place(l.1)]).collect(),
    })
}

/// The same for every way to write a link to it.
fn id_of(target: &LinkTarget) -> String {
    match target {
        LinkTarget::Idea { id } => format!("idea:{id}"),
        LinkTarget::Project { id } => format!("project:{id}"),
        LinkTarget::Paper { id } => format!("paper:{id}"),
        LinkTarget::Run { id } => format!("run:{id}"),
        LinkTarget::ZoteroItem { key } => format!("zotero:{key}"),
        LinkTarget::Note { path } | LinkTarget::File { path } | LinkTarget::Missing { path } => {
            path.clone()
        }
        LinkTarget::Gone => String::new(),
    }
}
