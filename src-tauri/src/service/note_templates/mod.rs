//! Notes made from templates, and the notes of runs, papers and ideas.
//!
//! - `things.rs` what is said of a run, a paper or an idea
//! - what a template is and how it is filled: `domain::notes::templates`
//!
//! Notable rules:
//! - EnvForIO's own templates are written when the user picks one of them or
//!   asks to change them, never before. Until then their text is used from
//!   the program, so that "Write a note" on a run works in any folder
//! - a note is of a run when its link says so (`templates::about`). One that
//!   is there is never changed
//! - what the run showed when the note was written is kept in `settings`, so
//!   that only a change since is offered for it
//!
//! Nothing here holds the database while it calls the notes.

mod things;

use std::collections::HashSet;
use std::sync::{Mutex, PoisonError};

use chrono::{Local, NaiveDateTime};
use rusqlite::Connection;

use super::notes::Notes;
use super::settings::{get, put};
use crate::domain::day::{month_day, today};
use crate::domain::notes::name::unused;
use crate::domain::notes::places::folded;
use crate::domain::notes::templates::fields::{blank, kind_of, names_in, Kind, Value, Values};
use crate::domain::notes::templates::{
    self, about::made_about, fill, fill_name, first_empty, in_text, is_template, names, Template,
    FIRST,
};
use crate::domain::notes::{join, note_name};
use crate::entity::note_template::{
    NoteDraft, NoteTemplate, NoteTemplates, TemplateKind, TemplatedNote, WrittenNote,
};
use crate::errors::{AppError, AppResult};

pub use things::{choices, read, Thing};

/// Now, on the day EnvForIO has.
pub fn now() -> NaiveDateTime {
    let now = Local::now().naive_local();
    let day = today().parse().unwrap_or(now.date());
    day.and_time(now.time())
}

// ---------------------------------------------------------------------------
// The templates

fn first_path(name: &str) -> String {
    join(&templates::folder(), &format!("{name}.md"))
}

fn described(path: String, text: &str, is_first: bool, at: NaiveDateTime) -> NoteTemplate {
    let template = templates::read(text);
    let named = template.name.as_deref().filter(|name| !needs_title(name));
    NoteTemplate {
        name: note_name(&path).to_string(),
        kind: kind_of(text).map(|kind| match kind {
            Kind::Run => TemplateKind::Run,
            Kind::Paper => TemplateKind::Paper,
            Kind::Idea => TemplateKind::Idea,
        }),
        note_name: named.map(|name| names::file_name(&fill_name(name, &blank(at), at))),
        is_first,
        path,
    }
}

/// Those in the folder. EnvForIO's own are offered with them while none of
/// them is there: one deleted later stays away.
pub fn list(notes: &Notes) -> NoteTemplates {
    let at = now();
    let there = notes.templates();
    let has = |name: &str| {
        let path = folded(&first_path(name));
        there.iter().any(|(there, _)| folded(there) == path)
    };
    let first = match FIRST.iter().any(|(name, _)| has(name)) {
        true => &[][..],
        false => &FIRST,
    };
    let first = first
        .iter()
        .map(|(name, text)| described(first_path(name), text, true, at));
    let ours = there
        .iter()
        .map(|(path, text)| described(path.clone(), text, false, at));
    NoteTemplates {
        templates: ours.chain(first).collect(),
        folder: templates::folder(),
    }
}

/// Writes EnvForIO's own templates, where there is none of that name.
pub fn write_first(notes: &Notes) -> AppResult<NoteTemplates> {
    notes.templates(); // where they are
    for (name, text) in FIRST {
        notes.start_with(&first_path(name), text)?;
    }
    Ok(list(notes))
}

/// The text and the form of a template, or of one that is only offered.
fn text_of(notes: &Notes, path: &str) -> AppResult<(String, String)> {
    let first = || {
        let own = FIRST.iter().find(|(name, _)| first_path(name) == path);
        own.map(|(_, text)| (text.to_string(), String::new()))
    };
    let gone = || AppError::refused("error.notes.gone").with("path", path);
    notes.template(path).or_else(first).ok_or_else(gone)
}

// ---------------------------------------------------------------------------
// A new note

fn needs_title(name: &str) -> bool {
    names_in(name).any(|field| field == "title")
}

struct Made {
    template: Template,
    form: String,
    values: Values,
    at: NaiveDateTime,
    folder: String,
    name: String, // "": none yet
}

impl Made {
    fn new(notes: &Notes, wish: &TemplatedNote, thing: Option<&Thing>) -> AppResult<Self> {
        let at = now();
        let (text, form) = text_of(notes, &wish.template)?;
        let template = templates::read(&text);
        let mut values = thing.map_or_else(|| blank(at), |thing| thing.values.clone());
        let typed = wish.title.trim();
        let title = match (typed, thing) {
            ("", Some(thing)) => thing.title.as_str(),
            _ => typed,
        };
        values.insert("title", Value::Text(title.to_string()));

        let pattern = template.name.as_deref().unwrap_or("{{title}}");
        let filled = || names::file_name(&fill_name(pattern, &values, at));
        let name = match needs_title(pattern) {
            true if names::file_name(title).is_empty() => String::new(),
            true => filled(),
            false if typed.is_empty() => filled(),
            false => names::file_name(typed),
        };
        let folder = match &template.folder {
            Some(folder) => names::folder_path(&fill_name(folder, &values, at)),
            None if is_template(&join(&wish.folder, "a.md")) => String::new(),
            None => wish.folder.clone(),
        };
        let mut parts = folder.split('/');
        if parts.any(|part| part.eq_ignore_ascii_case("assets")) {
            return Err(AppError::refused("error.notes.assets")); // it would not be listed
        }
        // As it is written there: on Linux `meetings` would be another one.
        let known = notes.tree().folders;
        let known = known.into_iter().find(|f| folded(f) == folded(&folder));
        Ok(Self {
            folder: known.unwrap_or(folder),
            template,
            form,
            values,
            at,
            name,
        })
    }

    fn path(&self, name: &str) -> String {
        join(&self.folder, &format!("{name}.md"))
    }

    /// The text of the note called `name`, which is its `{{title}}`.
    fn text(&self, name: &str, thing: Option<&Thing>) -> String {
        let mut values = self.values.clone();
        values.insert("title", Value::Text(name.to_string()));
        let text = fill(&self.template.body, &values, self.at);
        match thing {
            Some(thing) => made_about(text, thing.word(), &thing.insert),
            None => text,
        }
    }

    /// Writes it, under a name with a number if its own is taken.
    fn write(&self, notes: &Notes, thing: Option<&Thing>) -> AppResult<(String, String)> {
        let there = notes.tree().notes.into_iter();
        let mut taken: HashSet<String> = there.map(|path| folded(&path)).collect();
        loop {
            let name = unused(&self.name, |name| taken.contains(&folded(&self.path(name))));
            let (path, text) = (self.path(&name), self.text(&name, thing));
            match notes.start_in_form(&path, &text, &self.form)? {
                (path, None) => return Ok((path, text)),
                // Another program was faster.
                (_, Some(_)) => taken.insert(folded(&path)),
            };
        }
    }
}

fn there(notes: &Notes, path: &str) -> Option<String> {
    let mut all = notes.tree().notes.into_iter();
    all.find(|known| folded(known) == folded(path))
}

/// What `create` would make. Writes nothing.
pub fn draft(notes: &Notes, wish: &TemplatedNote, thing: Option<&Thing>) -> AppResult<NoteDraft> {
    let made = Made::new(notes, wish, thing)?;
    let its = thing.and_then(|thing| notes.note_about(&thing.leads));
    let is_its = its.is_some();
    let path = (!made.name.is_empty()).then(|| made.path(&made.name));
    let there = its.or_else(|| there(notes, path.as_ref()?));
    let text = match &there {
        Some(there) => notes
            .template(there)
            .map_or(String::new(), |(text, _)| text),
        None => made.text(&made.name, thing),
    };
    Ok(NoteDraft {
        folder: made.folder,
        path,
        there,
        is_its,
        text,
    })
}

/// Two clicks at once must not write two notes.
static WRITING: Mutex<()> = Mutex::new(());

fn opened(path: String, template: &str) -> WrittenNote {
    WrittenNote {
        path,
        is_new: false,
        template: note_name(template).to_string(),
        after: None,
        has_news: false,
    }
}

/// Makes the note, or returns the one about the same thing that is there, as
/// it is. `opens_same_name`: also one that only has the name, as `draft` told
/// the user; else the new one gets a number.
pub fn create(
    notes: &Notes,
    wish: &TemplatedNote,
    thing: Option<&Thing>,
    opens_same_name: bool,
) -> AppResult<(WrittenNote, String)> {
    let _one = WRITING.lock().unwrap_or_else(PoisonError::into_inner);
    // Also saves what was just typed in the template.
    let its = notes.note_about_now(|link| thing.is_some_and(|thing| (thing.leads)(link)))?;
    if let Some((path, text)) = its {
        return Ok((opened(path, &wish.template), text));
    }
    let made = Made::new(notes, wish, thing)?;
    if made.name.is_empty() {
        return Err(AppError::refused("error.noteName.empty"));
    }
    if opens_same_name {
        if let Some(path) = there(notes, &made.path(&made.name)) {
            let text = notes
                .template(&path)
                .map_or(String::new(), |(text, _)| text);
            return Ok((opened(path, &wish.template), text));
        }
    }
    let (path, text) = made.write(notes, thing)?;
    let note = WrittenNote {
        after: Some(first_empty(&text).to_string()),
        is_new: true,
        ..opened(path, &wish.template)
    };
    Ok((note, text))
}

/// The template a thing gets its note from: by its name in the folder, else
/// EnvForIO's own text.
pub fn wish_for(notes: &Notes, thing: &Thing) -> TemplatedNote {
    let name = match thing.kind {
        TemplateKind::Run => "Experiment",
        TemplateKind::Paper => "Paper",
        TemplateKind::Idea => "Idea",
    };
    let there = notes.templates().into_iter().map(|(path, _)| path);
    let mut there = there.filter(|path| folded(note_name(path)) == folded(name));
    TemplatedNote {
        template: there.next().unwrap_or_else(|| first_path(name)),
        title: String::new(),
        about: None,
        folder: String::new(),
    }
}

// ---------------------------------------------------------------------------
// What a run showed since

fn setting(thing: &Thing) -> String {
    format!("note_said {}", thing.reference())
}

/// The note of `thing` has what it says now.
pub fn remember(conn: &Connection, thing: &Thing) -> AppResult<()> {
    match thing.kind {
        TemplateKind::Run => put(conn, &setting(thing), &thing.said),
        _ => Ok(()),
    }
}

/// Whether what the run shows now is news to its note of `text`.
pub fn has_news(conn: &Connection, thing: &Thing, text: &str) -> AppResult<bool> {
    let said = &thing.said;
    if said.is_empty() || text.contains(&in_text(said)) || text.contains(said) {
        return Ok(false);
    }
    Ok(match get(conn, &setting(thing))? {
        Some(known) => known != *said,
        // Not written here, on another PC perhaps: then the words count.
        None => match thing.values.get("result") {
            Some(Value::Text(result)) => result.is_empty() || !text.contains(&in_text(result)),
            _ => true,
        },
    })
}

/// Adds what the run shows now below its note. Returns the note's path.
pub fn add_news(notes: &Notes, thing: &Thing) -> AppResult<String> {
    let gone = || AppError::refused("error.notes.gone").with("path", &thing.title);
    let (path, _) = notes.note_about_now(&thing.leads)?.ok_or_else(gone)?;
    let day = now().date();
    let day = month_day(day, day);
    notes.append(
        &path,
        &format!("{day}, what it showed: {}\n", in_text(&thing.said)),
    )
}

#[cfg(test)]
mod tests;
