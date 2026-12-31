//! The files an export writes, and how: each first under another name beside
//! its place, and only when all are complete do they take their places. So a
//! failure leaves no half file, and what was there before stays.

use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};

use crate::errors::AppError;

/// The name of the .bib file of `name`: BibTeX takes a space for the end of
/// it, and LaTeX some other signs for something else.
pub fn bib_name(name: &str) -> String {
    let odd = |c: char| c.is_whitespace() || ",#%{}~\\\"$^&'".contains(c);
    name.replace(odd, "-")
}

/// How a file in `folder` writes the way to `file`: from there, with `/`; the
/// whole path when they are on different drives.
pub fn way_to(folder: &Path, file: &Path) -> String {
    let (from, to): (Vec<Component>, Vec<Component>) =
        (folder.components().collect(), file.components().collect());
    let same = from.iter().zip(&to).take_while(|(a, b)| a == b).count();
    let is_drive_only = |parts: &[Component]| {
        let is_start = |part: &Component| matches!(part, Component::Prefix(_) | Component::RootDir);
        parts.iter().all(is_start)
    };
    let parts: Vec<String> = match is_drive_only(&to[..same]) && cfg!(windows) && same == 0 {
        true => return file.to_string_lossy().replace('\\', "/"),
        false => {
            let up = from[same..].iter().map(|_| "..".to_string());
            let down = to[same..].iter();
            up.chain(down.map(|part| part.as_os_str().to_string_lossy().into_owned()))
                .collect()
        }
    };
    parts.join("/")
}

/// Writes all `files` or none. `may_replace` looks at a path and what is there
/// just before that is replaced.
pub fn write_all(
    files: &[(PathBuf, Vec<u8>)],
    may_replace: impl Fn(&Path, &[u8]) -> bool,
) -> Result<(), AppError> {
    // Renaming would replace it on Linux, and say "in use" on Windows.
    let is_locked = |path: &Path| fs::metadata(path).is_ok_and(|m| m.permissions().readonly());
    if let Some((path, _)) = files.iter().find(|(p, _)| p.is_file() && is_locked(p)) {
        return Err(AppError::refused("error.noteExport.readOnly").with("file", name_of(path)));
    }
    let mut ready: Vec<Waiting> = Vec::new();
    for (path, bytes) in files {
        // Dropped with an error, the ones before it are gone again.
        ready.push(Waiting::write(path, bytes).map_err(|e| cannot_write(path, &e))?);
    }
    // What a later one may still need to be put back.
    let mut before: Vec<(&PathBuf, Option<Vec<u8>>)> = Vec::new();
    for (waiting, (path, _)) in ready.iter().zip(files) {
        let old = match fs::read(path) {
            Ok(old) => Some(old),
            Err(e) if e.kind() == io::ErrorKind::NotFound => None,
            Err(e) => {
                put_back(before);
                return Err(cannot_replace(path, &e));
            }
        };
        if old.as_ref().is_some_and(|old| !may_replace(path, old)) {
            put_back(before);
            return Err(AppError::refused("error.noteExport.taken").with("file", name_of(path)));
        }
        if let Err(e) = fs::rename(&waiting.path, path) {
            put_back(before);
            return Err(cannot_replace(path, &e));
        }
        before.push((path, old));
    }
    Ok(())
}

fn put_back(files: Vec<(&PathBuf, Option<Vec<u8>>)>) {
    for (path, old) in files {
        let result = match old {
            Some(old) => Waiting::write(path, &old).and_then(|w| fs::rename(&w.path, path)),
            None => fs::remove_file(path),
        };
        if let Err(e) = result {
            log::error!("an export could not be taken back: {e}");
        }
    }
}

/// A complete file under a name of its own; gone when dropped, unless it has
/// taken its place.
struct Waiting {
    path: PathBuf,
}

impl Waiting {
    fn write(target: &Path, bytes: &[u8]) -> io::Result<Self> {
        static COUNT: AtomicU32 = AtomicU32::new(0);
        let count = COUNT.fetch_add(1, Ordering::Relaxed);
        let name = format!(".envforio-export-{}-{count}.tmp", std::process::id());
        let path = target.with_file_name(name);
        let mut file = File::create_new(&path)?;
        let waiting = Self { path };
        file.write_all(bytes)?;
        file.sync_all()?;
        Ok(waiting)
    }
}

impl Drop for Waiting {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path); // not there when all went well
    }
}

fn name_of(path: &Path) -> String {
    let name = path.file_name().unwrap_or_default();
    name.to_string_lossy().into_owned()
}

/// Nothing could be written into its folder.
fn cannot_write(path: &Path, e: &io::Error) -> AppError {
    let folder = path.parent().unwrap_or(path).to_string_lossy();
    match e.kind() {
        io::ErrorKind::StorageFull => AppError::refused("error.noteExport.full"),
        io::ErrorKind::PermissionDenied => {
            AppError::refused("error.noteExport.folderLocked").with("folder", folder)
        }
        io::ErrorKind::NotFound | io::ErrorKind::NotADirectory => {
            AppError::refused("error.noteExport.noFolder").with("folder", folder)
        }
        _ => AppError::refused("error.file.write")
            .with("path", name_of(path))
            .with("why", e),
    }
}

/// The folder takes files, but this one cannot be replaced: Windows says so
/// when another program has it open.
fn cannot_replace(path: &Path, e: &io::Error) -> AppError {
    let is_open = e.kind() == io::ErrorKind::PermissionDenied
        || (cfg!(windows) && matches!(e.raw_os_error(), Some(32 | 33)));
    match is_open {
        true => AppError::refused("error.noteExport.inUse").with("file", name_of(path)),
        false if path.is_dir() => {
            AppError::refused("error.noteExport.isFolder").with("file", name_of(path))
        }
        false => cannot_write(path, e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn files(folder: &Path) -> Vec<String> {
        let entries = fs::read_dir(folder).unwrap();
        let mut names: Vec<_> = entries.map(|e| name_of(&e.unwrap().path())).collect();
        names.sort();
        names
    }

    #[test]
    fn writes_all_and_replaces_what_was_there() {
        let folder = tempfile::tempdir().unwrap();
        let at = |name: &str| folder.path().join(name);
        fs::write(at("a.tex"), "old").unwrap();
        let new = [(at("a.bib"), b"b".into()), (at("a.tex"), b"new".into())];
        write_all(&new, |_, _| true).unwrap();
        assert_eq!(fs::read(at("a.tex")).unwrap(), b"new");
        assert_eq!(files(folder.path()), ["a.bib", "a.tex"]);
    }

    #[test]
    fn a_failure_leaves_everything_as_it_was() {
        let folder = tempfile::tempdir().unwrap();
        let at = |name: &str| folder.path().join(name);
        fs::write(at("a.bib"), "old").unwrap();
        fs::create_dir(at("a.tex")).unwrap(); // a file cannot take its place
        fs::write(at("a.tex/x"), "").unwrap();
        for bib in ["a.bib", "new.bib"] {
            let files = [(at(bib), b"b".to_vec()), (at("a.tex"), b"new".to_vec())];
            let e = write_all(&files, |_, _| true).unwrap_err();
            assert!(e.message().contains("a.tex"), "{e}");
        }
        assert_eq!(fs::read(at("a.bib")).unwrap(), b"old");
        assert_eq!(files(folder.path()), ["a.bib", "a.tex"]);
    }

    #[test]
    fn what_may_not_be_replaced_stays_and_so_does_all_else() {
        let folder = tempfile::tempdir().unwrap();
        let at = |name: &str| folder.path().join(name);
        fs::write(at("a.png"), "theirs").unwrap();
        fs::write(at("a.bib"), "old").unwrap();
        let new = |name: &str| (at(name), b"new".to_vec());
        let new = [new("a.bib"), new("b.png"), new("a.png"), new("a.tex")];
        let e = write_all(&new, |path, _| path != at("a.png")).unwrap_err();
        assert!(e.message().contains("a.png"), "{e}");
        assert_eq!(fs::read(at("a.png")).unwrap(), b"theirs");
        assert_eq!(fs::read(at("a.bib")).unwrap(), b"old");
        assert_eq!(files(folder.path()), ["a.bib", "a.png"]);
    }

    #[test]
    fn a_read_only_file_is_left_and_named() {
        let folder = tempfile::tempdir().unwrap();
        let (bib, tex) = (folder.path().join("a.bib"), folder.path().join("a.tex"));
        fs::write(&tex, "old").unwrap();
        let mut rights = fs::metadata(&tex).unwrap().permissions();
        rights.set_readonly(true);
        fs::set_permissions(&tex, rights).unwrap();
        let files = [(bib, b"b".to_vec()), (tex.clone(), b"new".to_vec())];
        let e = write_all(&files, |_, _| true).unwrap_err();
        assert!(e.message().contains("read-only"), "{e}");
        assert_eq!(fs::read(&tex).unwrap(), b"old");
        assert_eq!(super::tests::files(folder.path()), ["a.tex"]);
    }

    #[test]
    fn a_folder_that_is_gone() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("no/a.tex");
        let e = write_all(&[(file, Vec::new())], |_, _| true).unwrap_err();
        assert!(e.message().contains("no"), "{e}");
    }

    #[test]
    fn the_way_to_a_picture() {
        let way = |from: &str, to: &str| way_to(Path::new(from), Path::new(to));
        assert_eq!(way("/a/b", "/a/notes/x y.png"), "../notes/x y.png");
        assert_eq!(way("/a", "/a/x.png"), "x.png");
        #[cfg(windows)]
        assert_eq!(way(r"C:\a", r"D:\b\x.png"), "D:/b/x.png");
    }

    #[test]
    fn names_that_bibtex_reads() {
        assert_eq!(bib_name("Learning when to speak"), "Learning-when-to-speak");
        assert_eq!(bib_name("多智能体, 50%"), "多智能体--50-");
    }
}
