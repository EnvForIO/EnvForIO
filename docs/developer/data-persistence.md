# Data Persistence

## What Is Stored Where

| Data                                                                                              | Store                                                                        | Code                                                                   |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Tasks, projects, plans, ideas, papers, submissions, machines, calendars, feeds, planning settings | SQLite `envio.db`                                                            | `src-tauri/src/service/`, `entity/`, `db/`                             |
| UI preferences: theme, palette, text of notes, language, shortcut, Todo Duo style, start page     | `preferences.json`                                                           | `src-tauri/src/commands/preferences.rs`, `src/services/preferences.ts` |
| The user's own CSS, and whether it is on and works                                                | `css/style.css`, `own-css.json`                                              | `src-tauri/src/service/style/`, `src/lib/own-css/`                     |
| Mini mode's cards in their own windows: place, size, pin                                          | `cards.json`                                                                 | `src-tauri/src/desktop/cards/kept.rs`                                  |
| Notes: Markdown files                                                                             | A folder the user chose                                                      | `src-tauri/src/service/notes/`                                         |
| The notes folders used, and typed text that is not in its file yet                                | `notes.json`, `note-drafts/*.json`, `note-moves/*.json`, `note-saves/*.json` | `src-tauri/src/service/notes/config.rs`                                |
| The versions of the notes                                                                         | SQLite `note-history.db`                                                     | `src-tauri/src/service/note_history/`                                  |
| Crash state from the error boundary                                                               | `recovery/*.json`                                                            | `src-tauri/src/commands/recovery.rs`, `src/lib/recovery.ts`            |

All of it but the notes is in the app data folder, `%APPDATA%\io.github.envforio\` on Windows. The database keeps its old name `envio.db` so data from before the rename to EnvForIO still opens.

`preferences.json` is read piece by piece (`domain/saved_preferences.rs`): a value another version wrote that is not known here costs only itself, and it and unknown settings stay in the file when another one is saved. So a new value of an enum there needs nothing more. A damaged file reads as the defaults, the main window says so, and the first save copies it to `preferences_old_<date>.json`. One that cannot be read just now (held by another program) is an error: the settings cannot be changed then, or the defaults would be written over it.

## SQLite

```
Component → hook in src/api/ → command in src-tauri/src/api/ → service → SQLite
```

- `AppState::open` (`src-tauri/src/config.rs`) runs in `setup()` before any window can call a command. It calls `db::open` (`src-tauri/src/db/mod.rs`), which turns on WAL and foreign keys and runs pending migrations, and keeps the one connection behind a `Mutex`.
- Commands reach it with `state.db()`. SQL lives only in `src-tauri/src/service/`; row types and their readers are in `src-tauri/src/entity/`.
- Changes to tasks that should be undoable go through `AppState::changing` / `AppState::creating`. They compare the tasks before and after, and undo puts back only the columns the change altered (`service/undo/edited.rs`).
- Deleting any other row undoably is one call to `AppState::removing(label, table, id, ...)`. `service/undo/removed.rs` reads from the schema's foreign keys what goes with the row, so a new table with `REFERENCES` is covered. It returns the change's id: let the command return it and pass the promise to `useDeleteAndOfferUndo`, so the toast undoes that change. For several rows of one table there is `UndoStack::remove_all`: one undo brings all back.
- A change that touches rows of other tables, or adds to them, goes through `AppState::changing_rows` (the tables that can grow are in `GROWING`, `edited.rs`); deleting rows of several tables at once through `AppState::removing_parts`. `api/submissions.rs` uses both. What such a change to a submission deletes on its way (tasks, dates) is found and undone with it: see `Before::whole`. Dates that a step took over (`taken_by`) stay as rows that no list shows, and are open again when the step is deleted. A project that a change made goes with its Undo, unless tasks were put into it since (`as_added`); deleting a project can be undone, its tasks with it. What a date and its sending are together is one command (`send_submission_date`), so that one Undo takes back both. A date from before migration 35 may not name the step that sent it (`done_by`): `own_dates::list` finds it while reading (`domain/submission/unsaid.rs`), and it is written down only when the history changes.
- An id does not identify a row for good: SQLite gives the highest id out again after a delete. `service/undo/rows.rs` compares `created_at` too. A new table whose rows can be deleted should have that column.
- Undo fails, and says why, rather than overwrite or delete what came after the change. A change that failed stays on the stack; the next Ctrl+Z goes on with the one before it.

### Migrations

- Numbered files in `src-tauri/migrations/` (`0001_initial_schema.sql`, ...), compiled in with `include_str!` and listed in order in `MIGRATIONS` in `db/mod.rs`.
- `PRAGMA user_version` records how many have run; each pending one runs once, in its own transaction.
- To change the schema, add the next numbered file and append it to `MIGRATIONS`. Never edit a migration that has shipped.

### Backups

`sentences.db`, beside the database, is an index of the papers' texts and highlights (`service/find/index.rs`, SQLite's FTS5) for finding sentences in Ctrl+K. It holds nothing that a sync cannot read again, so it is not in the backups, has no migrations, and is deleted and begun anew when it is damaged, of another version (`VERSION`) or of another Zotero. Raise `VERSION` when words or sentences are cut differently. What the user wrote is not in it: that is read from the database and the notes for each search (`service/find/written.rs`).

`reviews.db`, also beside the database, holds the words of reviews and the passages of review points (`service/submissions/texts.rs`). They are confidential, so they are never in `envio.db`, a backup, an export, the log or the title of a task. Unlike the index it cannot be made again:

- A row (`submission_reviews`, `review_points`) holds a random `key`; an edited text gets a new key. Undo puts the old key back, and a restored database can miss a text but never shows a wrong one.
- A text whose row the user deleted is deleted at the next start, when nothing can be undone any more. One whose row is missing after a restore or a lost database stays for a month, in case the row comes back.
- A damaged file is moved aside as `reviews_old_<date>.db`, told to the user once and deleted after 30 days (`aside.rs`). One that cannot be opened is an error, never "deleted".

`db/backup.rs` copies the database with `VACUUM INTO` to `backups/` next to it: daily (checked hourly by `desktop/refresh.rs`, last 14 kept; `backup::problem` tells Preferences when it fails or is late), before pending migrations run, and before a restore (last 5 each). A restore checks and migrates the copy on the side, writes it into the open connection with SQLite's backup API, then reloads every window. A timer that ran when the copy was made is stopped at that time.

### When the database does not open

`db::open` checks the file (`quick_check`, version, writable) before it changes anything and returns a `Trouble` (`db/trouble.rs`) saying what kind of problem it is. The windows are not created yet then: the main one has `"create": false` in the Tauri configs and is built by `start()` in `lib.rs`. `desktop/rescue.rs` shows native dialogs until the database opens or the user quits; `db/rescue.rs` moves the old file aside with its `-wal` and `-shm` and puts a backup in its place. Never open the database another way at start, and never delete an `envio_old_*` file.

### Tests

`db::open_in_memory()` (test-only) gives an in-memory database with the full schema, for service tests.

## Notes

Notes are the exception to "SQLite is the single source of truth": the user's files are. Nothing about them is in the database, not even an index. `service/notes/folder.rs` keeps all texts and their links in memory and builds that again at each start, so restoring a backup cannot bring back an old state. 5,000 notes are read in the background in about a second.

- **Paths** start at the notes folder and use `/`. Every one passes `files::inside`, which refuses `..`, drives, symbolic links and junctions. New names pass `domain::notes::name::check`, on every system by Windows' rules.
- **Writing** (`swap.rs`): on Windows a note is written in place, as VS Code does, so it keeps its creation date, attributes, streams and hard links. It is opened so that nobody else can write meanwhile and read again under that lock; if it holds something else than before, nothing is written and the caller merges. Both texts are in `note-saves/`, flushed, before it is touched and until the new one is flushed (`saving.rs`). A write that fails puts the old text back. As long as a record is there, the note may hold half a text, and `mend` puts a whole one back before anything reads or writes it: the old one while EnvForIO runs, the new one at the next start. To test with a disk that is full: `unshare -rm bash -c 'mount -t tmpfs -o size=256k none /mnt && ENVFORIO_SMALL_DISK=/mnt cargo test a_full_disk -- --ignored'`. Linux and macOS have no such lock: there the new text is written to a swap folder beside the note and exchanged with it in one step, and if the old file then turns out to hold something new, that becomes a note "(other version ...)". `write_new` and `rename_new` never replace anything. `domain::notes::text::encode` keeps the byte order mark and line ends.
- **Editing**: the frontend sends the whole text on every change (`edit_note`), one call at a time. It lands on the desk (`desk.rs`), which has its own lock and its own thread and never touches the notes folder: a draft is in `note-drafts/` within 150 ms even while the notes drive hangs. `editing.rs` collects it and writes the note when the typing rests for 0.7 s, or after 5 s. `save_before_exit` saves what is left, for 4 s at most. Drafts found at the next start are saved by the same rules. If the file changed since it was read, the text goes to a new note beside it.
- **Changed in two programs** (`editing.rs`, `domain/notes/merge.rs`): when only one side has something new, the other follows. When both have, they are merged by lines with the last text both knew (diffy); only when both changed the same place does the text go to a new note beside it. VS Code checks a file and then writes it: a save of ours in between is overwritten without a word, so the last save is looked at again for a second (`LastSave`). A file that was just emptied is about to be written (`read_settled`). The editor gets changes from outside as changes (`outside.ts`), so the cursor and scroll position stay.
- **Sessions**: `open_note` returns a session number. The same number again means the text on screen still holds; another one means it was changed outside, and the editor starts anew. Renames and conflicts change a session's path, which `get_note_status` tells.
- **Until screen and file agree**: a session is outdated while its file has more than the window shows. As long as that is so and nothing typed waits, the window reads the note again, once a second (`useCatchUp` in `api/notes.ts`): a read can come to nothing when it meets a new letter. It says which session it shows, so Rust never hands it the other program's text in place of its own.
- **A copy is always announced**: who writes a copy adds a `NotesNotice`. It is kept in `notes.json` until the user dismisses it, and only what was on the screen is dismissed. Never tell of a copy in the answer to a question: answers get lost.
- **Several notes at once**: the window has one session for each open note. A session is let go when the window has read its note again since, never the last one of a note, however long it was left alone. Which notes are open is written to `notes.json` by `set_open_notes`, not by opening them: a note is read again with every change outside.
- **Changes outside**: a thread (`desktop/notes.rs`) lists the folder every 2 seconds while the Notes page shows, every 30 otherwise, and at once when the window gets the focus. It spends at most 2% of its time on listing it; reading what is new and waiting for others do not count. No file watcher: those miss changes on network and cloud drives.
- **Renaming** (`relink.rs`, `domain/notes/moves.rs`) rewrites only link targets that would now lead elsewhere. pulldown-cmark says what is code, a formula, a comment or HTML; what only may be a link (`Found::unsure`) is left, and the note is named. The rename is put on record in `note-moves/` first (`record.rs`), and a start after a crash finishes it. Links are read as Obsidian reads them (`places.rs`). A session whose file got new links has them swapped into what the window still sends.
- **Versions** (`service/note_history/`) are in `note-history.db`, beside the database, and in no backup. Nothing in the notes' own code waits for it: it puts down what happened in `heard.rs` (`Looked`, `Saved`, `Moved`), in memory and without a disk, and the thread in `desktop/note_history.rs` takes it from there.
  - `recorder.rs` decides, without a disk, when a text becomes a version: 60 s after the last change, after 10 minutes of typing on, and at once when somebody else goes on with it. `store.rs` stores that in one transaction. If it cannot, the jobs wait in memory and are tried again; the user is told once (`take_trouble`).
  - When two writers take turns (`take_turns`), a text becomes a version only if the last such version is a minute old, or if a line of it is neither in the text that comes next nor in one of the last eight (`domain/notes/holds.rs`: a line is held when one stretch was typed into it, between words: a value or a word that became another one is not). The version that comes then is by `Both`. A text that waits is looked for again at each later change (`owes`), also by the same writer, and a version is made before its words go. `random_turns_lose_no_line` tries it.
  - **Turned off** (`turn_note_history`): an empty file `note-history_off` beside it says so, not the database, as restoring a backup would turn it on again without a word. The recorder still follows renames and deletions, with `adds: false`, but puts no text down, only a hash of what a note has (`notes.now`), so that it is known again when another program renames it. Nothing gets too old, and the limit of 200 MB deletes nothing; `size` says how many go when it is turned on (`too_old`). Only `keep` before a restore still adds, as restoring must never lose text. Drafts, merging and "your version" copies are in `service/notes/` and know nothing of the history. Turned on again, notes with a history get a version `WhileOff` of what they have.
  - What EnvForIO saved last to a note is in `saved` (a hash, no text) until it is in a version. So when EnvForIO is ended before that, the next start says that the text was its own, and only what differs was changed while it was closed. A normal quit and a sign-out from Windows make the waiting versions first (`save_before_exit`).
  - A note is a row in `notes`, found by its folder and path. A rename in EnvForIO moves it. One by another program shows as a note that is gone and one with the same text that came within 10 minutes; a note that comes back at the path of a gone one gets its versions back.
  - What is kept (`domain/notes/expiry.rs`): the age of a version counts from when its text was replaced, so the old text of a note nobody touched for years is there after its next change. The text of now never gets old.
  - Texts are deflated whole. Of 14,600 versions of 1,000 notes (12 MB) made in a year about 3,800 stay, in 26 MB (`CARGO_PROFILE_TEST_OPT_LEVEL=2 cargo test note_history_measured -- --ignored --nocapture`). That is little enough, and no version depends on another one.
  - A damaged file is moved aside as `note-history_old.db`, told once and deleted after a month. Deleted texts are written over (`secure_delete`), and there is no `-wal`.
  - Comparing (`domain/notes/compare/`) is all in Rust: lines, the page and the counts of the summary. The counts are stored with a version, and made anew when the one before it is gone.
  - Restoring is typing: `api/note-history.ts` first makes a version of the text of now (`keep_note_version`, which must succeed), then puts the old text into the editor (`note-editor/open-editors.ts`), so saving, merging and Ctrl+Z are the usual ones. Only for a note without an editor does `put_note_text` do it in Rust, through `Notes::open` and `Notes::edit`.
- **Panics** end the app (`panic = "abort"`), so `no_text_is_too_odd` feeds odd texts to everything that reads a note.
- **Links to other things** are `[[idea:<key>|title]]`, `[[project:<key>|title]]`, `[[paper:<DOI, arXiv:id, zotero:key or zotero:group/key or key>|title]]`, and `[[run:<when it started>-<process>|number or title]]`; the key is when it was added, as `20261227-101502-123` UTC. `service/notes/refs.rs` and `run_refs.rs` say why.
- **Images** load from `note-image://localhost/<path as written>?from=<note>` (`http://note-image.localhost` on Windows), which gives out images in the notes folder only, to the main window only.
- **Tests**: `service/notes/tests/random.rs` runs random operations and compares every byte of every file after each. `notes_random_long` does so for a minute or two, `notes_speed` measures with 5,000 notes; both are `--ignored`.

## Preferences

`AppPreferences` is in `src-tauri/src/types.rs`. `load_preferences` falls back to defaults; `save_preferences` writes to a temp file and renames it. On the frontend, `usePreferences()` and `useSavePreferences()` in `src/services/preferences.ts`; saving emits `preferences-changed`, which `usePreferencesSync()` in the Todo Duo windows listens for.

To add a preference: add the field (with a default) to `AppPreferences` and its `Default`, run `npm run rust:bindings`, then add it to the fallback object in `usePreferences()`.

The start page (`start_page`) is copied to `localStorage` whenever the preferences are read or saved, and `openStartPage()` in `src/lib/sidebar-pages.ts` opens that copy before the main window's first render. Never wait for Rust there: an answer that does not come would leave the window empty. A page added to the sidebar goes in `StartPage` (Rust) and `SIDEBAR_PAGES` (same file) to show up in the preference and the command palette.

## Recovery Files

`src/components/ErrorBoundary.tsx` calls `saveCrashState()`, which writes `recovery/crash-<timestamp>.json` through `save_emergency_data`. Filenames are checked by `validate_filename` (`types.rs`) and data is capped at 10 MB. `App.tsx` calls `cleanupOldFiles()` at startup, which removes files older than 7 days.
