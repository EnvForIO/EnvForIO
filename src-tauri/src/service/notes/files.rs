//! Reading and writing in the notes folder. Every path from the frontend or
//! from a link passes `inside`; nothing else here follows a symbolic link.
//!
//! Notable rules:
//! - a new file is written under another name, flushed to the disk and then
//!   renamed, so there is never half of one
//! - only `swap::replace` puts something in place of a file; all here refuse

use std::fs::{self, File, Metadata, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{Duration, SystemTime};

use super::clock;
use super::swap::{clear_left, is_busy, is_swap_folder};
use crate::domain::notes::join;
use crate::errors::{AppError, AppResult};

const TEMPORARY: (&str, &str) = (".envforio-save-", ".tmp");
const TEMPORARY_LEFT_AFTER: Duration = Duration::from_secs(3600);
/// More than this is not a folder of notes, but a whole drive.
const MOST_FILES: usize = 200_000;
pub const ASSETS: &str = "assets";

/// What says, without reading a file, that it changed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Stat {
    pub modified: Option<SystemTime>,
    pub size: u64,
}

impl Stat {
    pub fn of(meta: &Metadata) -> Self {
        Self {
            modified: meta.modified().ok(),
            size: meta.len(),
        }
    }

    /// Whether the file may change once more without this changing: clocks
    /// of file systems tick slowly (Git calls such a file racy).
    pub fn is_fresh(&self) -> bool {
        let age = self.modified.and_then(clock::age);
        age.is_none_or(|age| age < Duration::from_secs(1))
    }
}

/// What was to be done with a file.
#[derive(Clone, Copy)]
pub enum Doing {
    Read,
    Open,
    Create,
    Save,
    Rename,
    Write,
    Relink,
}

pub fn failed(doing: Doing, path: &str, e: &io::Error) -> AppError {
    let error = AppError::refused(match doing {
        Doing::Read => "error.file.read",
        Doing::Open => "error.file.open",
        Doing::Create => "error.file.create",
        Doing::Save => "error.file.save",
        Doing::Rename => "error.file.rename",
        Doing::Write => "error.file.write",
        Doing::Relink => "error.file.relink",
    })
    .with("path", path);
    match e.kind() {
        io::ErrorKind::PermissionDenied => error.with_words("why", "error.why.inUse"),
        io::ErrorKind::NotFound => error.with_words("why", "error.why.gone"),
        io::ErrorKind::AlreadyExists => error.with_words("why", "error.why.nameUsed"),
        io::ErrorKind::StorageFull => error.with_words("why", "error.why.diskFull"),
        _ => error.with("why", e), // in the system's words
    }
}

// ---------------------------------------------------------------------------
// Paths

/// The full path of `path` in the notes folder `root`, which is canonical.
/// Fails for one that could be outside of it: "..", a drive, or a part that
/// is a symbolic link or (on Windows) a junction.
pub fn inside(root: &Path, path: &str) -> AppResult<PathBuf> {
    let mut full = root.to_path_buf();
    for part in path.split('/') {
        // `:` also names a hidden stream of a file on Windows.
        let odd = part.is_empty() || part == "." || part == "..";
        if odd || (cfg!(windows) && part.contains(['\\', ':'])) || part.contains('\0') {
            return Err(AppError::refused("error.notes.outside").with("path", path));
        }
        full.push(part); // the whole path stays verbatim, also a long one
        if fs::symlink_metadata(&full).is_ok_and(|meta| meta.file_type().is_symlink()) {
            return Err(AppError::refused("error.notes.leadsOut").with("path", path));
        }
    }
    Ok(full)
}

/// A path as people write it: without the `\\?\` that `canonicalize` adds
/// on Windows.
pub fn shown(path: &Path) -> String {
    let text = path.to_string_lossy();
    if let Some(share) = text.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{share}");
    }
    text.strip_prefix(r"\\?\").unwrap_or(&text).to_string()
}

// ---------------------------------------------------------------------------
// Listing

#[derive(Debug, Default)]
pub struct Listing {
    pub folders: Vec<String>,
    pub notes: Vec<(String, Stat)>,
    pub files: Vec<String>, // all others, so images and links to them are found
    /// Other programs' texts that a crash, or a program that would not let
    /// go of a file, had left in a swap folder. Notes of their own now.
    pub surfaced: Vec<String>,
}

/// All there is in `root`, without hidden folders (`.git`, `.obsidian`) and
/// without following links. Fails only when `root` itself cannot be read.
pub fn list(root: &Path) -> AppResult<Listing> {
    let mut listing = Listing::default();
    let mut waiting = vec![String::new()];
    let mut count = 0;
    while let Some(folder) = waiting.pop() {
        let full = folder
            .split('/')
            .filter(|p| !p.is_empty())
            .fold(root.to_path_buf(), |path, part| path.join(part));
        let entries = match fs::read_dir(&full) {
            Ok(entries) => entries,
            Err(e) if folder.is_empty() => return Err(failed(Doing::Read, &shown(root), &e)),
            Err(e) => {
                log::warn!("a folder of notes cannot be read: {e}");
                continue;
            }
        };
        for entry in entries.flatten() {
            count += 1;
            if count > MOST_FILES {
                return Err(AppError::refused("error.notes.tooMany"));
            }
            let Ok(name) = entry.file_name().into_string() else {
                continue; // not a name that could be written in a link
            };
            // On Windows this comes with the listing and costs nothing.
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if meta.is_dir() && is_swap_folder(&name) {
                match clear_left(&entry.path()) {
                    Ok(Some(name)) => listing.surfaced.push(join(&folder, &name)),
                    Ok(None) => {}
                    Err(e) => log::warn!("a swap folder stays for now: {e}"),
                }
                continue;
            }
            if name.starts_with(TEMPORARY.0) && name.ends_with(TEMPORARY.1) {
                remove_leftover(&entry.path(), &meta);
                continue;
            }
            let system = name.starts_with('$') || name == "System Volume Information";
            if name.starts_with('.') || system || meta.file_type().is_symlink() {
                continue;
            }
            let path = join(&folder, &name);
            let in_assets = path.split('/').any(|p| p.eq_ignore_ascii_case(ASSETS));
            if meta.is_dir() {
                waiting.push(path.clone());
                if !in_assets {
                    listing.folders.push(path);
                }
            } else if !in_assets && crate::domain::notes::without_md(&name).is_some() {
                listing.notes.push((path, Stat::of(&meta)));
            } else {
                listing.files.push(path);
            }
        }
    }
    Ok(listing)
}

/// A temporary file EnvForIO could not rename or remove because it, or
/// Windows, stopped. Not a fresh one: another EnvForIO may be writing it.
fn remove_leftover(path: &Path, meta: &Metadata) {
    let age = meta.modified().ok().and_then(clock::age);
    if meta.is_file() && age.is_some_and(|age| age > TEMPORARY_LEFT_AFTER) {
        let _ = fs::remove_file(path);
    }
}

/// Reads a file of our own that a virus scanner may hold for a moment.
pub fn read_patiently(path: &Path) -> io::Result<Vec<u8>> {
    let mut read = fs::read(path);
    for _ in 0..20 {
        if !read.as_ref().is_err_and(is_busy) {
            break;
        }
        clock::sleep(Duration::from_millis(50));
        read = fs::read(path);
    }
    read
}

/// Reads a file another program may be saving right now. VS Code first
/// empties a file and then writes it: in between it is empty, or not there
/// for programs that replace it. Waits for a second at most.
pub fn read_settled(path: &Path) -> io::Result<Vec<u8>> {
    let started = clock::now();
    loop {
        let read = fs::read(path);
        let modified = fs::metadata(path).and_then(|meta| meta.modified());
        let age = modified.ok().and_then(clock::age);
        let quiet = Duration::from_millis(match &read {
            Ok(bytes) if bytes.is_empty() => 600,
            _ => 120,
        });
        let is_settled = match &read {
            Ok(_) => age.is_none_or(|age| age > quiet),
            Err(e) if is_passing(e) => {
                clock::now().duration_since(started) > Duration::from_millis(400)
            }
            Err(_) => true,
        };
        if is_settled || clock::now().duration_since(started) > Duration::from_secs(1) {
            return read;
        }
        clock::sleep(Duration::from_millis(40));
    }
}

/// Whether it may be over in a moment: a program is replacing the file, or
/// has it for itself.
pub fn is_passing(e: &io::Error) -> bool {
    e.kind() == io::ErrorKind::NotFound || is_busy(e)
}

// ---------------------------------------------------------------------------
// Writing

/// Writes a new file. AlreadyExists when there is one.
pub fn write_new(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let temporary = write_temporary(path, bytes)?;
    let result = rename_new(&temporary, path).and_then(|()| sync_folder(path));
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    #[cfg(test)]
    clock::wrote(path);
    result
}

fn write_temporary(target: &Path, bytes: &[u8]) -> io::Result<PathBuf> {
    static COUNT: AtomicU32 = AtomicU32::new(0);
    let count = COUNT.fetch_add(1, Ordering::Relaxed);
    let name = format!(
        "{}{}-{count}{}",
        TEMPORARY.0,
        std::process::id(),
        TEMPORARY.1
    );
    let temporary = target.with_file_name(name);
    let write = || -> io::Result<()> {
        let mut options = OpenOptions::new();
        let mut file: File = options.write(true).create_new(true).open(&temporary)?;
        file.write_all(bytes)?;
        file.sync_all()
    };
    match write() {
        Ok(()) => Ok(temporary),
        Err(e) => {
            let _ = fs::remove_file(&temporary);
            Err(e)
        }
    }
}

/// Makes sure that a rename of `path` is on the disk, not only its content.
/// Windows writes that down by itself, in order.
pub fn sync_folder(path: &Path) -> io::Result<()> {
    match path.parent() {
        Some(folder) if cfg!(unix) => File::open(folder)?.sync_all(),
        _ => Ok(()),
    }
}

/// Renames a file or folder; never replaces one. A change of case only is
/// fine.
pub fn rename_new(from: &Path, to: &Path) -> io::Result<()> {
    patiently(|| rename_new_once(from, to))
}

#[cfg(windows)]
fn rename_new_once(from: &Path, to: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_WRITE_THROUGH};

    let wide = |path: &Path| -> Vec<u16> { path.as_os_str().encode_wide().chain([0]).collect() };
    let (from, to) = (wide(from), wide(to));
    // SAFETY: both are zero-terminated and live until the call returns.
    // Without MOVEFILE_REPLACE_EXISTING it fails when `to` exists.
    match unsafe { MoveFileExW(from.as_ptr(), to.as_ptr(), MOVEFILE_WRITE_THROUGH) } {
        0 => Err(io::Error::last_os_error()),
        _ => Ok(()),
    }
}

#[cfg(not(windows))]
fn rename_new_once(from: &Path, to: &Path) -> io::Result<()> {
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    {
        use rustix::fs::{renameat_with, RenameFlags, CWD};
        use rustix::io::Errno;
        match renameat_with(CWD, from, CWD, to, RenameFlags::NOREPLACE) {
            Err(Errno::INVAL | Errno::NOSYS | Errno::OPNOTSUPP) => {}
            result => return Ok(result?),
        }
    }
    // NOTE: looks first and renames then, so a file made in between would be
    // replaced. Only where the drive has no call for both.
    if fs::symlink_metadata(to).is_ok() {
        return Err(io::ErrorKind::AlreadyExists.into());
    }
    fs::rename(from, to)
}

/// Tries again for a moment: virus scanners and cloud drives on Windows hold
/// a file for some milliseconds after it changed.
fn patiently(mut work: impl FnMut() -> io::Result<()>) -> io::Result<()> {
    for _ in 0..4 {
        match work() {
            Err(e) if is_busy(&e) => {
                clock::sleep(Duration::from_millis(50));
            }
            done => return done,
        }
    }
    work()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_stay_inside() {
        let folder = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        let root = folder.path().canonicalize().unwrap();
        fs::create_dir(root.join("a")).unwrap();
        assert!(inside(&root, "a/new.md").is_ok());
        assert!(inside(&root, "笔记/很长.md").is_ok());
        for bad in [
            "",
            "..",
            "../x.md",
            "a/../../x.md",
            "/etc/passwd",
            "a//b.md",
            "./x.md",
        ] {
            assert!(inside(&root, bad).is_err(), "{bad}");
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(outside.path(), root.join("out")).unwrap();
            assert!(inside(&root, "out/x.md").is_err());
            fs::write(outside.path().join("x.md"), "x").unwrap();
            let listing = list(&root).unwrap();
            assert_eq!((listing.folders.len(), listing.notes.len()), (1, 0));
        }
        let _ = outside;
    }

    #[test]
    fn a_new_file_replaces_none() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("n.md");
        write_new(&path, b"one").unwrap();
        let again = write_new(&path, b"other").unwrap_err();
        assert_eq!(again.kind(), io::ErrorKind::AlreadyExists);
        assert_eq!(fs::read(&path).unwrap(), b"one");
        assert_eq!(fs::read_dir(folder.path()).unwrap().count(), 1);
    }

    #[test]
    fn only_old_temporary_files_are_removed() {
        let folder = tempfile::tempdir().unwrap();
        let old = folder.path().join(".envforio-save-1-1.tmp");
        let fresh = folder.path().join(".envforio-save-1-2.tmp");
        let day_ago = SystemTime::now() - Duration::from_secs(86_400);
        File::create(&old).unwrap().set_modified(day_ago).unwrap();
        File::create(&fresh).unwrap();
        let listing = list(folder.path()).unwrap();
        assert!(listing.files.is_empty() && !old.exists() && fresh.exists());
    }

    #[test]
    fn long_paths_work() {
        let folder = tempfile::tempdir().unwrap();
        let root = folder.path().canonicalize().unwrap();
        let part = "长路径".repeat(20); // 60 characters
        let deep = [part.as_str(); 6].join("/");
        let path = inside(&root, &format!("{deep}/n.md")).unwrap();
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        write_new(&path, b"x").unwrap();
        assert_eq!(list(&root).unwrap().notes[0].0, format!("{deep}/n.md"));
    }
}
