# Data Persistence

## What Is Stored Where

| Data                                                                                 | Store              | Code                                                                   |
| ------------------------------------------------------------------------------------ | ------------------ | ---------------------------------------------------------------------- |
| Tasks, projects, plans, ideas, papers, machines, calendars, feeds, planning settings | SQLite `envio.db`  | `src-tauri/src/service/`, `entity/`, `db/`                             |
| UI preferences: theme, language, shortcut, Todo Duo style, update check, start page  | `preferences.json` | `src-tauri/src/commands/preferences.rs`, `src/services/preferences.ts` |
| Crash state from the error boundary                                                  | `recovery/*.json`  | `src-tauri/src/commands/recovery.rs`, `src/lib/recovery.ts`            |

All of it is in the app data folder, `%APPDATA%\io.github.envforio\` on Windows. The database keeps its old name `envio.db` so data from before the rename to EnvForIO still opens.

## SQLite

```
Component → hook in src/api/ → command in src-tauri/src/api/ → service → SQLite
```

- `AppState::open` (`src-tauri/src/config.rs`) runs in `setup()` before any window can call a command. It calls `db::open` (`src-tauri/src/db/mod.rs`), which turns on WAL and foreign keys and runs pending migrations, and keeps the one connection behind a `Mutex`.
- Commands reach it with `state.db()`. SQL lives only in `src-tauri/src/service/`; row types and their readers are in `src-tauri/src/entity/`.
- Changes to tasks that should be undoable go through `AppState::changing` / `AppState::creating`. They compare the tasks before and after, and undo puts back only the columns the change altered (`service/undo/edited.rs`).
- Deleting any other row undoably is one call to `AppState::removing(label, table, id, ...)`. `service/undo/removed.rs` reads from the schema's foreign keys what goes with the row, so a new table with `REFERENCES` is covered. It returns the change's id: let the command return it and pass the promise to `useDeleteAndOfferUndo`, so the toast undoes that change.
- An id does not identify a row for good: SQLite gives the highest id out again after a delete. `service/undo/rows.rs` compares `created_at` too. A new table whose rows can be deleted should have that column.
- Undo fails, and says why, rather than overwrite or delete what came after the change. A change that failed stays on the stack; the next Ctrl+Z goes on with the one before it.

### Migrations

- Numbered files in `src-tauri/migrations/` (`0001_initial_schema.sql`, ...), compiled in with `include_str!` and listed in order in `MIGRATIONS` in `db/mod.rs`.
- `PRAGMA user_version` records how many have run; each pending one runs once, in its own transaction.
- To change the schema, add the next numbered file and append it to `MIGRATIONS`. Never edit a migration that has shipped.

### Backups

`db/backup.rs` copies the database with `VACUUM INTO` to `backups/` next to it: daily (checked hourly by `desktop/refresh.rs`, last 14 kept; `backup::problem` tells Preferences when it fails or is late), before pending migrations run, and before a restore (last 5 each). A restore checks and migrates the copy on the side, writes it into the open connection with SQLite's backup API, then reloads every window. A timer that ran when the copy was made is stopped at that time.

### When the database does not open

`db::open` checks the file (`quick_check`, version, writable) before it changes anything and returns a `Trouble` (`db/trouble.rs`) saying what kind of problem it is. The windows are not created yet then: the main one has `"create": false` in the Tauri configs and is built by `start()` in `lib.rs`. `desktop/rescue.rs` shows native dialogs until the database opens or the user quits; `db/rescue.rs` moves the old file aside with its `-wal` and `-shm` and puts a backup in its place. Never open the database another way at start, and never delete an `envio_old_*` file.

### Tests

`db::open_in_memory()` (test-only) gives an in-memory database with the full schema, for service tests.

## Preferences

`AppPreferences` is in `src-tauri/src/types.rs`. `load_preferences` falls back to defaults; `save_preferences` writes to a temp file and renames it. On the frontend, `usePreferences()` and `useSavePreferences()` in `src/services/preferences.ts`; saving emits `preferences-changed`, which `usePreferencesSync()` in the Todo Duo windows listens for.

To add a preference: add the field (with a default) to `AppPreferences` and its `Default`, run `npm run rust:bindings`, then add it to the fallback object in `usePreferences()`.

The start page (`start_page`) is copied to `localStorage` whenever the preferences are read or saved, and `openStartPage()` in `src/lib/sidebar-pages.ts` opens that copy before the main window's first render. Never wait for Rust there: an answer that does not come would leave the window empty. A page added to the sidebar goes in `StartPage` (Rust) and `SIDEBAR_PAGES` (same file) to show up in the preference and the command palette.

## Recovery Files

`src/components/ErrorBoundary.tsx` calls `saveCrashState()`, which writes `recovery/crash-<timestamp>.json` through `save_emergency_data`. Filenames are checked by `validate_filename` (`types.rs`) and data is capped at 10 MB. `App.tsx` calls `cleanupOldFiles()` at startup, which removes files older than 7 days.
