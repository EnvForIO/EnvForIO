//! Putting a new text in place of a file without ever losing what another
//! program wrote.
//!
//! On Windows the file is written in place, as VS Code does (its
//! diskFileSystemProvider.ts), so it keeps its creation date, attributes,
//! rights, extra streams and hard links, and is never missing for a moment.
//! Unlike there, it is opened so that nobody else can write until we are
//! done, and is read again under that lock: what we replace is what we knew.
//! A crash in the middle could leave half a text, so both texts are kept in
//! the app data folder until the write is done (`saving.rs`).
//!
//! Elsewhere no such lock exists. There the new text is written to a folder
//! of its own beside the file (`.envforio-save-...`), then the two change
//! places in one step of the system. That gives the old file into our hands
//! *after* the swap: only then is it certain what it held. If that is not
//! what we read before, another program was faster, and its text becomes a
//! note beside this one. The folder's name says which contents are ours, so
//! what a crash leaves behind is put in order by the next look (`clear`):
//! nothing is deleted that is not known to be the old or the new text. A file
//! with hard links is written in place there too.

use std::cell::Cell;
use std::collections::HashSet;
use std::fs::{self, File, Metadata, OpenOptions};
use std::io::{self, Read, Seek, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{LazyLock, Mutex, PoisonError};
use std::time::Duration;

use chrono::Local;
use sysinfo::{Pid, ProcessesToUpdate, System};

use super::clock;
use super::files::{rename_new, sync_folder};
use super::saving;
use crate::domain::notes::name::of_version;
use crate::domain::notes::note_name;
use crate::domain::notes::text::version;

const SAVE: &str = ".envforio-save-";
const OLD: &str = "old"; // the folder in it for the file that was replaced
const ATTEMPTS: u32 = 6;
const PAUSE: Duration = Duration::from_millis(50);

/// The swap folders this process works with now.
static IN_USE: Mutex<Option<HashSet<PathBuf>>> = Mutex::new(None);

/// When this process began, so that a later one with its number is not it.
static BEGAN: LazyLock<u64> = LazyLock::new(|| began(std::process::id()).unwrap_or(0));

#[derive(Debug, PartialEq, Eq)]
pub enum Swapped {
    Done,
    /// The file holds something else by now; nothing was written.
    Changed,
    /// Done, but another program had just changed the file. Its text is now
    /// in the file of this name beside it. Not on Windows, see above.
    #[cfg_attr(windows, allow(dead_code))]
    Displaced(String),
}

/// What a test does as another program in the last moment before a swap.
#[cfg(test)]
type Meanwhile = Box<dyn FnMut(&Path)>;
#[cfg(test)]
thread_local! {
    pub static BEFORE_SWAP: std::cell::RefCell<Option<Meanwhile>> =
        const { std::cell::RefCell::new(None) };
}

/// Puts `bytes` in the file at `path`, which held `old` when it was read.
/// `safety` is the folder for what must survive a crash.
pub fn replace(path: &Path, old: &[u8], bytes: &[u8], safety: &Path) -> io::Result<Swapped> {
    let swapped = replace_now(path, old, bytes, safety);
    #[cfg(test)]
    if swapped
        .as_ref()
        .is_ok_and(|swapped| *swapped != Swapped::Changed)
    {
        clock::wrote(path);
    }
    swapped
}

fn replace_now(path: &Path, old: &[u8], bytes: &[u8], safety: &Path) -> io::Result<Swapped> {
    let meta = fs::metadata(path)?;
    if meta.permissions().readonly() {
        // Linux would replace it all the same.
        return Err(io::Error::other("the file is read-only"));
    }
    if cfg!(windows) || links_to(&meta) > 1 {
        return in_place(path, old, bytes, safety);
    }
    let room = Room::make(path, old, bytes, &meta)?;
    let result = patiently(path, old, || {
        exchange(path, &room.new, &room.old)?;
        // On the disk before what is left of the old text goes.
        sync_folder(path)?;
        Ok(Swapped::Done)
    });
    let displaced = room.clear();
    match (result, displaced) {
        (Ok(Swapped::Done), Some(name)) => Ok(Swapped::Displaced(name)),
        (result, _) => result,
    }
}

/// With both texts on record until the file holds a whole one again.
pub fn in_place(path: &Path, old: &[u8], bytes: &[u8], safety: &Path) -> io::Result<Swapped> {
    saving::begin(safety, path, old, bytes)?;
    let is_whole = Cell::new(true);
    let result = patiently(path, old, || {
        write_in_place(path, old, bytes).map_err(|failed| {
            is_whole.set(failed.is_whole);
            match failed.is_whole {
                true => failed.error,
                // Of no kind that is tried again: the file is no longer `old`,
                // and would be taken for another program's.
                false => io::Error::other(failed.error),
            }
        })
    });
    if is_whole.get() {
        saving::end(safety, path);
    }
    result
}

/// Tries `write` again for a moment while another program has the file. Each
/// time only if the file still holds `old`: whoever had it may have written.
fn patiently(
    path: &Path,
    old: &[u8],
    write: impl Fn() -> io::Result<Swapped>,
) -> io::Result<Swapped> {
    let mut last = io::ErrorKind::ResourceBusy.into();
    for attempt in 0..ATTEMPTS {
        if attempt > 0 {
            clock::sleep(PAUSE); // a virus scanner, or another editor saving
        }
        let result = match fs::read(path) {
            Ok(now) if now == old => {
                #[cfg(test)]
                BEFORE_SWAP.with_borrow_mut(|hook| hook.as_mut().map(|hook| hook(path)));
                write()
            }
            Ok(_) => return Ok(Swapped::Changed),
            Err(e) => Err(e),
        };
        match result {
            Err(e) if is_busy(&e) => last = e,
            result => return result,
        }
    }
    Err(last)
}

pub fn is_busy(e: &io::Error) -> bool {
    e.kind() == io::ErrorKind::PermissionDenied
        // Windows: sharing and lock violation.
        || (cfg!(windows) && matches!(e.raw_os_error(), Some(32 | 33)))
}

/// A write in place that did not work.
pub struct Failed {
    pub error: io::Error,
    /// The file holds the old text, all of it, and that is flushed.
    pub is_whole: bool,
}

impl From<io::Error> for Failed {
    fn from(error: io::Error) -> Self {
        Self {
            error,
            is_whole: true, // nothing was written yet
        }
    }
}

/// Over the old text, without emptying the file first: a program that reads
/// it now must not take it for an empty one. When it fails halfway, the old
/// text is put back.
pub fn write_in_place(path: &Path, old: &[u8], bytes: &[u8]) -> Result<Swapped, Failed> {
    let mut options = OpenOptions::new();
    options.read(true).write(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.share_mode(1); // others may read meanwhile, not write or delete
    }
    let mut file = options.open(path)?;
    let mut now = Vec::new();
    file.read_to_end(&mut now)?;
    if now != old {
        return Ok(Swapped::Changed);
    }
    match put(&mut file, bytes, false) {
        Ok(()) => Ok(Swapped::Done),
        Err(error) => {
            log::warn!("a note could not be written to its end: {error}");
            // Its room on the disk is still its own, also when that is full.
            let is_whole = put(&mut file, old, true).is_ok();
            Err(Failed { error, is_whole })
        }
    }
}

fn put(file: &mut File, bytes: &[u8], is_putting_back: bool) -> io::Result<()> {
    file.rewind()?;
    #[cfg(test)]
    if let Some((after, _)) = FAIL_AFTER
        .get()
        .filter(|(_, both)| *both || !is_putting_back)
    {
        file.write_all(&bytes[..after.min(bytes.len())])?;
        return Err(io::ErrorKind::StorageFull.into());
    }
    let _ = is_putting_back;
    file.write_all(bytes)?;
    file.set_len(bytes.len() as u64)?;
    file.sync_all()
}

// For tests: every write stops after so many bytes; with `true` also the
// one that puts the old text back.
#[cfg(test)]
thread_local! {
    pub static FAIL_AFTER: Cell<Option<(usize, bool)>> = const { Cell::new(None) };
}

// ---------------------------------------------------------------------------
// The swap folder

struct Room {
    folder: PathBuf,
    new: PathBuf, // under the file's own name, to know it again
    old: PathBuf,
}

impl Room {
    fn make(path: &Path, old: &[u8], bytes: &[u8], meta: &Metadata) -> io::Result<Self> {
        static COUNT: AtomicU32 = AtomicU32::new(0);
        let count = COUNT.fetch_add(1, Ordering::Relaxed);
        let (pid, began) = (std::process::id(), *BEGAN);
        let (before, after) = (version(old), version(bytes));
        let folder = path.with_file_name(format!(
            "{SAVE}{pid}-{began}-{count}-{before:016x}-{after:016x}"
        ));
        let name = path.file_name().unwrap_or_default();
        let room = Self {
            new: folder.join(name),
            old: folder.join(OLD).join(name),
            folder,
        };
        in_use(|all| all.insert(room.folder.clone()));
        let write = || -> io::Result<()> {
            fs::create_dir_all(room.folder.join(OLD))?;
            let mut file = File::create_new(&room.new)?;
            file.write_all(bytes)?;
            file.set_permissions(meta.permissions())?;
            file.sync_all()
        };
        match write() {
            Ok(()) => Ok(room),
            Err(e) => {
                let _ = fs::remove_file(&room.new); // half of a text we still have
                room.clear();
                Err(e)
            }
        }
    }

    /// Returns the name another program's text got, if there was one.
    fn clear(self) -> Option<String> {
        let result = clear(&self.folder);
        in_use(|all| all.remove(&self.folder));
        result.unwrap_or_else(|e| {
            // Someone holds it, or it cannot be written: the next look goes on.
            log::warn!("a swap folder stays for now: {e}");
            None
        })
    }
}

fn in_use<T>(work: impl FnOnce(&mut HashSet<PathBuf>) -> T) -> T {
    let mut all = IN_USE.lock().unwrap_or_else(PoisonError::into_inner);
    work(all.get_or_insert_default())
}

fn began(pid: u32) -> Option<u64> {
    let pid = Pid::from_u32(pid);
    let mut system = System::new().ok()?;
    system.refresh_processes(ProcessesToUpdate::Some(&[pid]), true);
    system.process(pid).map(|process| process.start_time())
}

pub fn is_swap_folder(name: &str) -> bool {
    name.starts_with(SAVE)
}

/// Puts a folder in order that a crash, or a program that held the file,
/// left behind. Returns the name of a text that was not ours.
pub fn clear_left(folder: &Path) -> io::Result<Option<String>> {
    let name = folder.file_name().unwrap_or_default().to_string_lossy();
    let mut parts = name.split('-').skip(2);
    let pid = parts.next().and_then(|pid| pid.parse().ok());
    let begun = parts.next().and_then(|at| at.parse::<u64>().ok());
    let (Some(pid), Some(begun)) = (pid, begun) else {
        return Ok(None); // not by us after all
    };
    if pid == std::process::id() && begun == *BEGAN {
        if in_use(|all| all.contains(folder)) {
            return Ok(None);
        }
    } else if began(pid) == Some(begun) {
        return Ok(None); // another EnvForIO is at it
    }
    clear(folder)
}

fn clear(folder: &Path) -> io::Result<Option<String>> {
    let name = folder.file_name().unwrap_or_default().to_string_lossy();
    let known: Vec<u64> = name
        .rsplit('-')
        .take(2)
        .filter_map(|part| u64::from_str_radix(part, 16).ok())
        .collect(); // new, old
    let beside = folder.parent().unwrap_or(folder);
    let first = |folder: &Path| -> io::Result<Option<PathBuf>> {
        for entry in fs::read_dir(folder)? {
            let entry = entry?;
            if entry.file_type()?.is_file() {
                return Ok(Some(entry.path()));
            }
        }
        Ok(None)
    };
    let new = first(folder)?;
    let old = match first(&folder.join(OLD)) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => None,
        found => found?,
    };
    let mut displaced = None;
    for file in [&old, &new].into_iter().flatten() {
        let target = beside.join(file.file_name().unwrap_or_default());
        let is_there = fs::symlink_metadata(&target).is_ok();
        // Both still here: cut off between two steps, the file is missing.
        if !is_there && old.is_some() && new.is_some() {
            rename_new(file, &target)?;
            continue;
        }
        let held = version(&fs::read(file)?);
        // Emptied by a program about to write it: nothing to keep.
        let is_known = known.contains(&held) || held == version(b"");
        if is_known {
            fs::remove_file(file)?;
        } else {
            displaced = Some(keep(file, beside, |to| rename_new(file, to))?);
        }
    }
    let _ = fs::remove_dir(folder.join(OLD));
    fs::remove_dir(folder)?;
    Ok(displaced)
}

/// Makes a note of another program's text, beside the one it was in: `make`
/// puts it at the path given.
pub fn keep(
    file: &Path,
    beside: &Path,
    make: impl Fn(&Path) -> io::Result<()>,
) -> io::Result<String> {
    let name = file.file_name().unwrap_or_default().to_string_lossy();
    let time = Local::now().format("%Y-%m-%d %H.%M").to_string();
    let mut last = io::Error::other("no name worked");
    for name in [note_name(&name), "Recovered text"] {
        let taken = |name: &str| beside.join(format!("{name}.md")).exists();
        let name = format!("{}.md", of_version(name, "other", &time, taken));
        match make(&beside.join(&name)) {
            Ok(()) => return Ok(name),
            Err(e) => last = e,
        }
    }
    Err(last)
}

/// Where the system has no swap: two renames. A crash between them leaves
/// both files in the swap folder, and `clear` puts the old one back.
fn in_two_steps(path: &Path, new: &Path, old: &Path) -> io::Result<()> {
    rename_new(path, old)?;
    rename_new(new, path).inspect_err(|_| {
        let _ = rename_new(old, path);
    })
}

// ---------------------------------------------------------------------------
// The system's part

#[cfg(unix)]
fn links_to(meta: &Metadata) -> u64 {
    std::os::unix::fs::MetadataExt::nlink(meta)
}

#[cfg(not(unix))]
fn links_to(_: &Metadata) -> u64 {
    1 // never asked: all are written in place
}

/// Afterwards the old file is at `new`, or at `old`.
/// NOTE: a program that still has the old file open can write to it after we
/// looked, and that is lost. Linux and macOS cannot tell us.
fn exchange(path: &Path, new: &Path, old: &Path) -> io::Result<()> {
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    {
        use rustix::fs::{renameat_with, RenameFlags, CWD};
        use rustix::io::Errno;
        match renameat_with(CWD, new, CWD, path, RenameFlags::EXCHANGE) {
            Err(Errno::INVAL | Errno::NOSYS | Errno::OPNOTSUPP) => {}
            result => return Ok(result?),
        }
    }
    in_two_steps(path, new, old)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A swap folder as an EnvForIO that is gone left it.
    fn left(new: Option<&str>, old: Option<&str>, there: Option<&str>) -> Vec<String> {
        let bench = tempfile::tempdir().unwrap();
        let (before, after) = (version(b"before"), version(b"after"));
        let folder = bench
            .path()
            .join(format!("{SAVE}999999999-1-0-{before:016x}-{after:016x}"));
        fs::create_dir_all(folder.join(OLD)).unwrap();
        let put = |path: PathBuf, text: Option<&str>| {
            if let Some(text) = text {
                fs::write(path, text).unwrap();
            }
        };
        put(folder.join("n.md"), new);
        put(folder.join(OLD).join("n.md"), old);
        put(bench.path().join("n.md"), there);
        clear_left(&folder).unwrap();
        let entries = fs::read_dir(bench.path()).unwrap();
        let text = |entry: io::Result<fs::DirEntry>| {
            let entry = entry.unwrap();
            let name = entry.file_name().to_string_lossy().into_owned();
            let text = fs::read_to_string(entry.path()).unwrap();
            format!("{}={text}", name.split(" (").next().unwrap())
        };
        let mut all: Vec<_> = entries.map(text).collect();
        all.sort();
        all
    }

    #[test]
    fn what_a_crash_leaves_is_put_in_order() {
        // Before the swap, between its steps, after it, and after it with
        // another program's text.
        assert_eq!(left(Some("after"), None, Some("before")), ["n.md=before"]);
        assert_eq!(left(Some("after"), Some("before"), None), ["n.md=before"]);
        assert_eq!(left(None, Some("before"), Some("after")), ["n.md=after"]);
        assert_eq!(left(Some("before"), None, Some("after")), ["n.md=after"]);
        assert_eq!(
            left(None, Some("theirs"), Some("after")),
            ["n.md=after", "n=theirs"]
        );
        assert_eq!(left(Some("after"), Some("theirs"), None), ["n.md=theirs"]);
        // The user deleted it since: it does not come back.
        assert!(left(None, Some("before"), None).is_empty());
    }

    #[test]
    fn a_swap_leaves_nothing_behind() {
        let bench = tempfile::tempdir().unwrap();
        let safety = tempfile::tempdir().unwrap();
        let path = bench.path().join("n.md");
        fs::write(&path, "one").unwrap();
        assert_eq!(
            replace(&path, b"one", b"two", safety.path()).unwrap(),
            Swapped::Done
        );
        assert_eq!(
            replace(&path, b"one", b"three", safety.path()).unwrap(),
            Swapped::Changed
        );
        assert_eq!(fs::read(&path).unwrap(), b"two");
        assert_eq!(fs::read_dir(bench.path()).unwrap().count(), 1);
        assert_eq!(fs::read_dir(safety.path()).unwrap().count(), 0);
    }

    /// Another program that saves as fast as it can, holding the file open
    /// for a moment each time, as editors on Windows do.
    #[cfg(windows)]
    #[test]
    fn nothing_is_lost_to_a_program_that_holds_the_file() {
        use std::os::windows::fs::OpenOptionsExt;
        let bench = tempfile::tempdir().unwrap();
        let safety = tempfile::tempdir().unwrap();
        let path = bench.path().join("n.md");
        fs::write(&path, "start").unwrap();
        let (theirs, ours) = (path.clone(), path.clone());
        let rounds = 700;
        let other = thread::spawn(move || {
            let mut closed = Vec::new(); // what the file held when it was closed
            for i in 0..rounds {
                // Every sharing mode programs use: all, no deleting, none.
                let open = OpenOptions::new()
                    .read(true)
                    .write(true)
                    .share_mode([7, 3, 0][i % 3])
                    .open(&theirs);
                let Ok(mut file) = open else {
                    thread::sleep(Duration::from_micros(200));
                    continue;
                };
                let mut read = String::new();
                file.read_to_string(&mut read).unwrap();
                thread::sleep(Duration::from_micros(300 * (i as u64 % 5)));
                let text = format!("{read}+t{i}");
                file.rewind().unwrap();
                file.write_all(text.as_bytes()).unwrap();
                file.set_len(text.len() as u64).unwrap();
                drop(file);
                closed.push(format!("+t{i}"));
                thread::sleep(Duration::from_millis(i as u64 * 7 % 23));
            }
            closed
        });
        let mut kept = Vec::new();
        let mut written = Vec::new();
        let mut i = 0;
        while !other.is_finished() {
            i += 1;
            let Ok(old) = fs::read(&ours) else { continue };
            let text = [old.as_slice(), format!("+o{i}").as_bytes()].concat();
            match replace(&ours, &old, &text, safety.path()) {
                Ok(Swapped::Done) => written.push(format!("+o{i}")),
                Ok(Swapped::Displaced(name)) => {
                    written.push(format!("+o{i}"));
                    let copy = bench.path().join(name);
                    kept.push(fs::read_to_string(&copy).unwrap());
                    fs::remove_file(copy).unwrap();
                }
                Ok(Swapped::Changed) | Err(_) => {}
            }
        }
        let closed = other.join().unwrap();
        for entry in fs::read_dir(bench.path()).unwrap() {
            let entry = entry.unwrap().path();
            if entry.is_dir() {
                clear_left(&entry).unwrap();
            }
        }
        for entry in fs::read_dir(bench.path()).unwrap() {
            kept.push(fs::read_to_string(entry.unwrap().path()).unwrap());
        }
        let marks: HashSet<&str> = kept.iter().flat_map(|text| text.split('+')).collect();
        let has = |mark: &String| marks.contains(&mark[1..]);
        println!("{} of theirs, {} of ours", closed.len(), written.len());
        assert!(closed.iter().all(has), "lost theirs");
        assert!(written.iter().all(has), "lost ours");
        assert!(closed.len() > 200 && written.len() > 100);
    }
}
