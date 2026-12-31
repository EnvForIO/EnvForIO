//! What is in the notes folder, with every text and its links, in memory.
//!
//! Changes made by other programs are found by listing the folder again and
//! again and reading what has another time or size. That works the same on
//! every system, network drive and cloud folder, and needs no library.
//! It takes 2% of one processor at most: the slower a listing is, the less
//! often it is done.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use std::thread;
use std::time::Duration;

use super::clock;
use super::config::Written;
use super::files::{self, inside, shown, Listing, Stat};
use super::heard::{By, Heard};
use super::saving::{self, To};
use super::{News, Notes};
use crate::domain::notes::context::readable;
use crate::domain::notes::links::{self, Link};
use crate::domain::notes::places::Places;
use crate::domain::notes::properties::{self, Property};
use crate::domain::notes::tags::{self, Tag};
use crate::domain::notes::text::{decode, form, version};
use crate::domain::notes::todos::{self, Todo};
use crate::entity::note::NotesNotice;
use crate::errors::AppResult;

const LOOK_EVERY: Duration = Duration::from_secs(2); // while the page is open
const LOOK_SELDOM: Duration = Duration::from_secs(30);
const SHARE_OF_TIME: u32 = 50; // a look every 50 times as long as a listing takes
pub const LARGEST: u64 = 5_000_000; // bytes; more is not a note someone wrote
const EMPTY: u64 = 0xcbf2_9ce4_8422_2325; // the version of a file without a byte
const READERS: usize = 8; // most of the time goes to waiting for the disk

#[derive(Debug)]
pub struct Body {
    pub version: u64,
    pub text: String,
    pub form: String,         // of the file, see `form`
    readable: Option<String>, // None: no link in it, the same as `text`
    pub links: Vec<Link>,
    pub unsure: Vec<Link>, // see `Found`
    pub todos: Vec<Todo>,  // open, and with a day
    pub tags: Vec<Tag>,
    pub properties: Vec<Property>,
}

impl Body {
    /// None for a file that is not UTF-8.
    pub fn new(bytes: &[u8]) -> Option<Self> {
        let text = decode(bytes)?;
        let found = links::find(&text);
        let properties = properties::read(&text);
        let tags = tags::find(&text, &found, &properties);
        let links::Found { links, unsure } = found;
        Some(Self {
            version: version(bytes),
            form: form(bytes),
            readable: (!links.is_empty()).then(|| readable(&text, &links)),
            links,
            unsure,
            todos: todos::planned(&text),
            tags,
            properties,
            text,
        })
    }

    /// The text to search in, made once: it takes longer than the search.
    pub fn readable(&self) -> &str {
        self.readable.as_deref().unwrap_or(&self.text)
    }
}

#[derive(Clone)]
pub struct Entry {
    pub stat: Stat,
    /// None: not UTF-8, too large or not read. Listed all the same.
    pub body: Option<Arc<Body>>,
    /// No use in reading it again until `stat` changes.
    is_read: bool,
}

type Known = HashMap<String, Entry>;

pub struct Folder {
    pub root: PathBuf,   // canonical
    pub safety: PathBuf, // see `saving.rs`
    pub shown: String,   // as people write it
    pub folders: BTreeSet<String>,
    pub notes: BTreeMap<String, Entry>,
    pub files: BTreeSet<String>,
    pub is_read: bool, // the texts too, not only the names
    /// Goes up with every change EnvForIO makes, so a look that began before
    /// it is not taken for the news.
    pub revision: u64,
    places: OnceLock<Arc<Places>>,
    /// What the user must know and has not dismissed.
    pub notices: Vec<NotesNotice>,
    /// Where typing stopped, until it is in the config.
    pub written: Option<Written>,
    /// The same as `State::heard`, once it is taken into use.
    pub heard: Arc<Heard>,
    /// For tests: the program ends after so many notes of a rename.
    #[cfg(test)]
    pub dies_after: Option<usize>,
}

impl Folder {
    /// Lists the folder; the texts are read by the first `look`.
    pub fn open(path: &Path) -> AppResult<Self> {
        let root = path
            .canonicalize()
            .map_err(|e| files::failed(files::Doing::Open, &path.to_string_lossy(), &e))?;
        let mut folder = Self {
            shown: shown(&root),
            root,
            safety: PathBuf::new(), // when it is taken into use
            folders: BTreeSet::new(),
            notes: BTreeMap::new(),
            files: BTreeSet::new(),
            is_read: false,
            revision: 0,
            places: OnceLock::new(),
            notices: Vec::new(),
            written: None,
            heard: Arc::default(),
            #[cfg(test)]
            dies_after: None,
        };
        let listing = files::list(&folder.root)?;
        let notes = listing.notes.iter().map(|(path, stat)| {
            let entry = Entry {
                stat: *stat,
                body: None,
                is_read: false,
            };
            (path.clone(), entry)
        });
        folder.notes = notes.collect();
        folder.folders = listing.folders.into_iter().collect();
        folder.files = listing.files.into_iter().collect();
        folder.tell_of(listing.surfaced);
        Ok(folder)
    }

    /// Puts whole texts back where a save stopped halfway (`saving.rs`).
    pub fn mend_all(&mut self, to: To) {
        for copy in saving::mend_all(&self.safety, &self.root, to) {
            self.tell_of_copy(&copy);
        }
    }

    /// The same for one note, before it is read or written. Fails when it
    /// still holds half a text.
    pub fn mend(&mut self, path: &str) -> AppResult<()> {
        let full = inside(&self.root, path)?;
        match saving::mend(&self.safety, &full, To::Old) {
            Ok(None) => Ok(()),
            Ok(Some(name)) => {
                self.tell_of_copy(&full.with_file_name(name));
                Ok(())
            }
            Err(e) => Err(files::failed(files::Doing::Save, path, &e)),
        }
    }

    fn tell_of_copy(&mut self, copy: &Path) {
        if let Ok(path) = copy.strip_prefix(&self.root) {
            self.tell_of(vec![path.to_string_lossy().replace('\\', "/")]);
        }
    }

    /// Whether a save of a note at `path`, or in it, stopped halfway.
    pub fn is_broken(&self, path: &str) -> bool {
        let Ok(full) = inside(&self.root, path) else {
            return false;
        };
        let mut broken = saving::broken(&self.safety).into_iter();
        broken.any(|file| file.starts_with(&full))
    }

    fn tell_of(&mut self, surfaced: Vec<String>) {
        for path in surfaced {
            self.tell(NotesNotice::OtherVersion { path });
        }
    }

    /// Stays until the user has dismissed it, also over a restart: no answer
    /// to a window that gets lost on the way can lose it.
    pub fn tell(&mut self, notice: NotesNotice) {
        if !self.notices.contains(&notice) {
            self.notices.push(notice);
        }
    }

    /// The same notices after what they name was renamed.
    pub fn move_notices(&mut self, moved: impl Fn(&str) -> String) {
        for notice in &mut self.notices {
            match notice {
                NotesNotice::YourVersion { path, copy } => {
                    *path = moved(path);
                    *copy = moved(copy);
                }
                NotesNotice::OtherVersion { path } => *path = moved(path),
                NotesNotice::NotRelinked { notes, .. } => {
                    notes.iter_mut().for_each(|path| *path = moved(path));
                }
            }
        }
    }

    /// Shared: whoever looks through all notes need not keep others waiting.
    pub fn places(&self) -> &Arc<Places> {
        self.places
            .get_or_init(|| Arc::new(Places::new(self.notes.keys(), self.files.iter())))
    }

    /// Looks at the folder now, for a change that must know all of it.
    /// What it finds new is `by`.
    pub fn refresh(&mut self, by: By) -> AppResult<()> {
        let listing = files::list(&self.root)?;
        let mut known: Known = self.notes.clone().into_iter().collect();
        read_new(&self.root, &listing, &mut known);
        self.revision += 1;
        self.take(listing, &known, by);
        Ok(())
    }

    /// Puts what a listing found in place. Returns whether that is news.
    fn take(&mut self, listing: Listing, known: &Known, by: By) -> bool {
        let mut news = !self.is_read || !listing.surfaced.is_empty();
        self.tell_of(listing.surfaced);
        let mut notes = BTreeMap::new();
        let broken = saving::broken(&self.safety);
        for (path, stat) in listing.notes {
            let entry = known.get(&path).cloned();
            // Half of a text of ours is not what the note says.
            let is_broken = broken.iter().any(|file| is_at(&self.root, file, &path));
            // Emptied a moment ago: a program is about to write it.
            let had_text = |entry: &&Entry| entry.body.as_ref().is_some_and(|b| b.version != EMPTY);
            if is_broken || (stat.size == 0 && stat.is_fresh()) {
                if let Some(before) = self.notes.get(&path).filter(had_text) {
                    let mut entry = before.clone();
                    entry.is_read = false;
                    notes.insert(path, entry);
                    continue;
                }
            }
            let is_read = entry.as_ref().is_some_and(|entry| entry.is_read);
            let body = entry.and_then(|entry| entry.body);
            let version = |body: &Option<Arc<Body>>| body.as_ref().map(|b| b.version);
            let before = self.notes.get(&path);
            news |= before.is_none_or(|entry| version(&entry.body) != version(&body));
            let entry = Entry {
                stat,
                body,
                is_read,
            };
            notes.insert(path, entry);
        }
        let folders = listing.folders.into_iter().collect();
        let files = listing.files.into_iter().collect();
        news |= notes.len() != self.notes.len() || folders != self.folders || files != self.files;
        if news {
            self.places = OnceLock::new();
        }
        self.notes = notes;
        self.folders = folders;
        self.files = files;
        self.is_read = true;
        if news {
            self.heard.looked(self, by);
        }
        news
    }

    /// A file that was just added and is not a note.
    pub fn add_file(&mut self, path: String) {
        self.files.insert(path);
        self.revision += 1;
        self.places = OnceLock::new();
    }

    /// Remembers what was just written to a note.
    pub fn wrote(&mut self, path: &str, bytes: &[u8]) {
        let Ok(meta) = inside(&self.root, path).and_then(|full| {
            fs::metadata(&full).map_err(|e| files::failed(files::Doing::Read, path, &e))
        }) else {
            return; // the next look finds out
        };
        let entry = Entry {
            stat: Stat::of(&meta),
            body: Body::new(bytes).map(Arc::new),
            is_read: false, // just written: look once more
        };
        self.revision += 1;
        if self.notes.insert(path.to_string(), entry).is_none() {
            self.places = OnceLock::new();
        }
    }
}

fn is_at(root: &Path, file: &Path, path: &str) -> bool {
    let parts = path.split('/').map(std::ffi::OsStr::new);
    file.strip_prefix(root)
        .is_ok_and(|file| file.iter().eq(parts))
}

/// Reads the notes in `listing` that are not in `known` as they are now.
fn read_new(root: &Path, listing: &Listing, known: &mut Known) {
    let is_new = |(path, stat): &&(String, Stat)| {
        !known
            .get(path)
            .is_some_and(|entry| entry.stat == *stat && entry.is_read)
    };
    let new: Vec<_> = listing.notes.iter().filter(is_new).collect();
    if new.is_empty() {
        return;
    }
    let read = |(path, stat): &(String, Stat)| {
        let mut entry = Entry {
            stat: *stat,
            body: None,
            is_read: stat.size > LARGEST,
        };
        if !entry.is_read {
            if let Some(bytes) = inside(root, path).ok().and_then(|full| fs::read(full).ok()) {
                entry.body = Body::new(&bytes).map(Arc::new);
                entry.is_read = !stat.is_fresh();
            }
        }
        (path.clone(), entry)
    };
    let share = new.len().div_ceil(READERS);
    let found: Vec<(String, Entry)> = thread::scope(|scope| {
        let readers: Vec<_> = new
            .chunks(share)
            .map(|some| scope.spawn(move || some.iter().map(|note| read(note)).collect::<Vec<_>>()))
            .collect();
        readers
            .into_iter()
            .flat_map(|reader| reader.join().unwrap_or_default())
            .collect()
    });
    known.extend(found);
}

impl Notes {
    /// Looks at the folder without keeping others waiting: the lock is held
    /// only to ask what is known and to put the news in place.
    pub(super) fn look(&self) {
        // Only the listing: reading what is new is done once, and waiting for
        // others is no work.
        let mut took = Duration::ZERO;
        let news = self.look_once(&mut took);
        let mut state = self.state();
        let every = match state.page_open {
            true => LOOK_EVERY,
            false => LOOK_SELDOM,
        };
        state.look_at = clock::now() + every.max(took * SHARE_OF_TIME);
        drop(state);
        if news {
            (self.tell)(News::Changed);
        }
    }

    fn look_once(&self, took: &mut Duration) -> bool {
        let mut known = Known::new();
        for _ in 0..3 {
            let state = self.state();
            let Some(folder) = &state.folder else {
                drop(state);
                return self.open_last(took);
            };
            let (root, revision) = (folder.root.clone(), folder.revision);
            for (path, entry) in &folder.notes {
                // Read in the round before and not in the folder's own
                // knowledge yet: keep it.
                if entry.is_read || !known.contains_key(path) {
                    known.insert(path.clone(), entry.clone());
                }
            }
            drop(state);

            let started = clock::now();
            let listing = files::list(&root);
            *took = clock::now().duration_since(started);
            if let Ok(listing) = &listing {
                read_new(&root, listing, &mut known);
            }

            let mut state = self.state();
            let problem = listing.as_ref().err().cloned();
            let changed = state.problem != problem;
            let Some(folder) = state.folder.as_mut().filter(|f| f.root == root) else {
                return false; // another folder is in use now
            };
            if folder.revision != revision {
                continue; // EnvForIO itself changed something meanwhile
            }
            // Gone for now (a drive that was pulled out): keep what is known.
            let news = listing.is_ok_and(|listing| folder.take(listing, &known, By::Others));
            state.problem = problem;
            state.remember(&self.app_data);
            return news || changed;
        }
        false
    }

    /// Opens the folder of last time. Tried again when it is not there, as
    /// a drive may come back.
    fn open_last(&self, took: &mut Duration) -> bool {
        let last = self.state().config.folders.first().cloned();
        let Some(last) = last else { return false };
        let opened = Folder::open(Path::new(&last.path));
        let mut state = self.state();
        if state.folder.is_some() {
            return false; // the user was faster
        }
        match opened {
            Ok(folder) => {
                state.take(folder, &self.app_data, &self.desk); // looks again at once, for the texts
                drop(state);
                (self.tell)(News::Changed);
                self.look_once(took)
            }
            Err(e) => {
                let problem = Some(e);
                let news = state.problem != problem;
                state.problem = problem;
                news
            }
        }
    }
}
