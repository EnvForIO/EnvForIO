//! Templates: ordinary notes in one folder, with `{{fields}}` that a new
//! note made from them has filled in.
//!
//! - `mod.rs`    which notes are templates, and the lines at the top that say
//!   what a new note is called and where it goes
//! - `fields.rs` the fields and what stands in them
//! - `fill.rs`   a template's text with its fields filled
//! - `escape.rs` a value in the middle of Markdown, YAML or a link
//! - `names.rs`  a value as the name of a file or folder
//! - `days.rs`   "tomorrow" at the end of a to-do, and `{{date:YYYY}}`
//! - `about.rs`  the one thing a note is about, by the link in it
//! - `start.rs`  the first empty part of a new note
//! - `first/`    the templates EnvForIO brings along

pub mod about;
mod days;
mod escape;
pub mod fields;
mod fill;
pub mod names;
mod start;

use std::sync::LazyLock;

use regex::Regex;
use serde::Deserialize;

use super::places::folded;

pub use escape::{in_text, link_label};
pub use fill::{fill, fill_name};
pub use start::first_empty;

pub const FOLDER: &str = "Templates";
/// Obsidian's setting for its own templates, from the top of the vault.
pub const OBSIDIAN_SETTINGS: &str = ".obsidian/templates.json";

/// Those EnvForIO brings along, by name.
pub const FIRST: [(&str, &str); 4] = [
    ("Experiment", include_str!("first/Experiment.md")),
    ("Paper", include_str!("first/Paper.md")),
    ("Idea", include_str!("first/Idea.md")),
    ("Group meeting", include_str!("first/Group meeting.md")),
];

// ---------------------------------------------------------------------------
// Which notes are templates

/// The folder in use. Kept here, as the start of a day is in `domain::day`,
/// so that `is_template` needs nothing but the path.
mod in_use {
    #[cfg(not(test))]
    static IN_USE: std::sync::RwLock<Option<String>> = std::sync::RwLock::new(None);
    // Tests run side by side, each with a notes folder of its own.
    #[cfg(test)]
    thread_local! {
        static IN_USE: std::cell::RefCell<Option<String>> = const { std::cell::RefCell::new(None) };
    }

    #[cfg(not(test))]
    pub fn set(folder: Option<String>) {
        *IN_USE.write().unwrap_or_else(|e| e.into_inner()) = folder;
    }
    #[cfg(not(test))]
    pub fn read<T>(with: impl FnOnce(Option<&str>) -> T) -> T {
        with(IN_USE.read().unwrap_or_else(|e| e.into_inner()).as_deref())
    }
    #[cfg(test)]
    pub fn set(folder: Option<String>) {
        IN_USE.with(|now| *now.borrow_mut() = folder);
    }
    #[cfg(test)]
    pub fn read<T>(with: impl FnOnce(Option<&str>) -> T) -> T {
        IN_USE.with(|now| with(now.borrow().as_deref()))
    }
}

/// Takes the folder Obsidian has set up in this vault, else `Templates`.
/// `settings` is the text of `OBSIDIAN_SETTINGS`, if there is one.
pub fn use_settings(settings: Option<&str>) {
    #[derive(Deserialize)]
    struct Settings {
        folder: Option<String>,
    }
    let found: Option<Settings> = settings.and_then(|json| serde_json::from_str(json).ok());
    let folder = found.and_then(|found| found.folder).unwrap_or_default();
    let folder = folder.trim().trim_matches('/');
    let is_inside = |part: &str| !part.is_empty() && !part.starts_with('.') && !part.contains('\\');
    // The top of the vault would make every note a template.
    let is_folder = folder.split('/').all(is_inside);
    in_use::set(is_folder.then(|| folder.to_string()));
}

/// Where the templates are.
pub fn folder() -> String {
    in_use::read(|folder| folder.unwrap_or(FOLDER).to_string())
}

/// Whether the note at `path` is a template. Its links and to-dos are those
/// of notes to come, and count nowhere.
pub fn is_template(path: &str) -> bool {
    in_use::read(|folder| {
        let folder = folder.unwrap_or(FOLDER);
        if !folder.is_ascii() {
            return is_within(path, folder);
        }
        // The usual one, and quick: it is asked of every note.
        let (path, folder) = (path.as_bytes(), folder.as_bytes());
        let end = folder.len();
        path.get(end) == Some(&b'/') && path[..end].eq_ignore_ascii_case(folder)
    })
}

fn is_within(path: &str, folder: &str) -> bool {
    let (path, folder) = (folded(path), folded(folder));
    path.strip_prefix(&folder)
        .is_some_and(|rest| rest.starts_with('/'))
}

// ---------------------------------------------------------------------------
// The lines at the top

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Template {
    /// What a new note is called; None: by its title.
    pub name: Option<String>,
    /// Where it goes, "" for the top; None: the template does not say.
    pub folder: Option<String>,
    /// All the rest, which is what is copied.
    pub body: String,
}

static SAID: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)^(name|folder)[ \t]*[:：][ \t]*(.*?)[ \t]*$").unwrap());

/// The end of the properties between `---` lines at the start of a text, or
/// 0 when it has none.
pub(super) fn top_end(text: &str) -> usize {
    let mut at = 0;
    for (i, line) in text.split_inclusive('\n').enumerate() {
        let said = line.trim_end();
        match i {
            0 if said != "---" => return 0,
            0 => {}
            _ if said == "---" || said == "..." => return at + line.len(),
            _ => {}
        }
        at += line.len();
    }
    0
}

/// Takes the lines `Name:` and `Folder:` off the start of `text`, and one
/// empty line after them. Both empty, they are the text of somebody's own
/// template (a form for people, say) and stay.
fn take_said<'a>(template: &mut Template, text: &'a str) -> &'a str {
    let mut found: [Option<&str>; 2] = [None, None];
    let mut rest = text;
    while let Some(line) = rest.split_inclusive('\n').next() {
        let Some(said) = SAID.captures(line.trim_end_matches('\n')) else {
            break;
        };
        let slot = &mut found[usize::from(said[1].eq_ignore_ascii_case("folder"))];
        if slot.is_some() {
            break; // said twice: the second one is text
        }
        *slot = Some(said.get(2).map_or("", |value| value.as_str()));
        rest = &rest[line.len()..];
    }
    if found.iter().flatten().all(|value| value.is_empty()) {
        return text;
    }
    let [name, folder] = found.map(|value| value.map(String::from));
    template.name = name.filter(|name| !name.is_empty());
    template.folder = folder;
    rest.strip_prefix('\n').unwrap_or(rest)
}

/// The two lines may stand before the properties or after them.
pub fn read(text: &str) -> Template {
    let mut template = Template::default();
    let rest = take_said(&mut template, text);
    let end = top_end(rest);
    if rest.len() < text.len() || end == 0 {
        template.body = rest.to_string();
        return template;
    }
    let (top, below) = rest.split_at(end);
    let blank = below.len() - below.trim_start_matches('\n').len();
    let after = take_said(&mut template, &below[blank..]);
    template.body = format!("{top}{}{after}", &below[..blank]);
    template
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_two_lines_are_read_and_not_copied() {
        let of = |text: &str| {
            let t = read(text);
            (
                t.name.unwrap_or("-".into()),
                t.folder.unwrap_or("-".into()),
                t.body,
            )
        };
        let said = |name: &str, folder: &str, body: &str| {
            (name.to_string(), folder.to_string(), body.to_string())
        };
        assert_eq!(
            of("Name: {{date}} Group meeting\nFolder: Meetings/{{year}}\n\n# {{title}}\n"),
            said(
                "{{date}} Group meeting",
                "Meetings/{{year}}",
                "# {{title}}\n"
            )
        );
        assert_eq!(
            of("folder：\nname: A\n# T\nName: B\n"),
            said("A", "", "# T\nName: B\n")
        );
        // Before or after the properties, which are copied.
        let top = "---\nname: x\ntags: [a]\n---\n";
        assert_eq!(
            of(&format!("Name: A\n{top}\n# T")),
            said("A", "-", &format!("{top}\n# T"))
        );
        assert_eq!(
            of(&format!("{top}\nName: A\n\n# T")),
            said("A", "-", &format!("{top}\n# T"))
        );
        // Somebody's own.
        for text in [
            "# T\nName: A\n",
            "Name:\nPhone:\n",
            "",
            "---\nname: x\n",
            top,
        ] {
            assert_eq!(of(text), said("-", "-", text), "{text:?}");
        }
    }

    #[test]
    fn a_template_is_what_is_in_the_folder() {
        use_settings(None);
        for path in [
            "Templates/Paper.md",
            "templates/a/b.md",
            "TEMPLATES/实验.md",
        ] {
            assert!(is_template(path), "{path}");
        }
        for path in [
            "Templates.md",
            "Templates 2/a.md",
            "a/Templates/b.md",
            "",
            "笔记笔记笔记/b.md",
        ] {
            assert!(!is_template(path), "{path}");
        }
        use_settings(Some(r#"{"folder":"/Vorlagen/Für Notizen/"}"#));
        assert_eq!(folder(), "Vorlagen/Für Notizen");
        assert!(is_template("vorlagen/fÜr notizen/a.md"));
        assert!(!is_template("Templates/a.md"));
        for odd in [
            "",
            "no json",
            "{}",
            r#"{"folder":"/"}"#,
            r#"{"folder":"../x"}"#,
        ] {
            use_settings(Some(odd));
            assert_eq!(folder(), FOLDER, "{odd}");
        }
    }

    #[test]
    fn the_first_ones_say_where_their_notes_go() {
        for (name, text) in FIRST {
            let template = read(text);
            assert!(
                template.name.is_some() && template.folder.is_some(),
                "{name}"
            );
            assert!(template.body.starts_with("# {{title}}\n"), "{name}");
        }
    }
}
