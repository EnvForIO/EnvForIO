# Rust Architecture

Module layout and rules for the Tauri backend in `src-tauri/src/`.

## Modules

```
src-tauri/src/
├── main.rs          # Entry point (calls lib::run())
├── lib.rs           # Plugins, setup, window close and exit handling
├── bindings.rs      # tauri-specta command registration
├── config.rs        # AppState: database connection, undo stack, texts of reviews
├── errors.rs        # AppError / AppResult, the one command error type
├── api/             # Tauri commands, one file per resource (thin)
├── service/         # Business logic, one folder per resource; the only layer that writes SQL
├── entity/          # Row types per table and how to read them
├── domain/          # Pure computation: no database, no Tauri
├── db/              # Opening SQLite and running migrations
├── desktop/         # Tray, Todo Duo windows, cards in their own windows, monitor thread, background refresh
├── providers/       # Swappable data sources (machine monitor)
├── commands/        # Older commands: preferences, quick_pane, recovery, notifications
└── types.rs         # Preferences types, quick-pane shortcut constant
```

Requests flow `api` → `service` → `entity`/`db`, with `domain` called for rules that need no I/O.

Submissions show the split at its fullest. The rules are pure functions in `domain/submission/`: `steps.rs` (what a step does to stage, needs and dates), `dates.rs`, `venue.rs`, `reading.rs` (reviewers and scores in a pasted text). `service/submissions/` stores them and derives what follows from other rows when reading: whether a paper was sent on, whose turn it is, and the state of a point with a subtask, which is that of the task. A date the user adds (`own_dates.rs`) is of a kind the venue will ask for, or `Other`. The step that asks for it turns the open one into the submission's `due_at`, so there is one deadline in one place. A decision is kept in the venue's words on its line of the history and, the last one, on the submission; `history::change_event` keeps the two alike. The step that asked for something always holds the due date that is in force, and the steps' days follow each other (`history::check_order`). A step noted by mistake can be deleted (`again::delete`): `domain/submission/replay.rs` takes the steps left once more, before and after, and the submission gets what differs. So a new step, or a new thing that a step does, must be kept in its line of the history (`noting::keep`) and be taken again there; the test with random sequences in `tests/deleting.rs` finds what was forgotten.

## Adding a Command

1. **Logic in `service/<resource>/`.** Take a `&Connection` (or `&mut Connection` for transactions), validate with `service::validate`, return `AppResult<T>`. Real example: `service::ideas::mutation::create`. Several writes that belong together go through `db::together`, so a power cut leaves all of them or none.
2. **Thin command in `api/<resource>.rs`:**

   ```rust
   #[tauri::command]
   #[specta::specta]
   pub fn create_idea(state: State<'_, AppState>, title: String) -> AppResult<Idea> {
       mutation::create(&mut state.db(), &title)
   }
   ```

   A new file needs `pub mod <name>;` in `api/mod.rs`. Take what you need out of `state.db()` with a `let` first: a lock taken in the head of an `if let` or `match` lasts to its end, and a second one in there would wait for itself. Clippy refuses it (`significant_drop_in_scrutinee`), and `AppState::db` panics on it. `api/submissions/tests.rs` shows how to test commands with the real state.

3. **Register it** in `collect_commands![...]` in `bindings.rs`.
4. **Regenerate bindings:** `npm run rust:bindings`.

See [tauri-commands.md](./tauri-commands.md) for the TypeScript side.

## Types

- Row types live in `entity/<table>.rs`. Request and filter types live next to the service that uses them (e.g. `service::ideas::query::IdeaFilter`, `service::ideas::mutation::IdeaUpdate`).
- Anything crossing to TypeScript needs `#[derive(Type)]` (specta) plus `Serialize`/`Deserialize`. Most use `#[serde(rename_all = "camelCase")]`.

## Errors

Commands in `api/` return `AppResult<T>` (`Result<T, AppError>`, `errors.rs`). `AppError` is tagged with `type`:

| Variant                 | Use                                       |
| ----------------------- | ----------------------------------------- |
| `NotFound { what, id }` | `AppError::not_found("idea", id)`         |
| `Refused { said }`      | `AppError::refused(key)`, bad input       |
| `Network { said }`      | `service::net::network(e)`, failed lookup |
| `Database { said }`     | From `rusqlite::Error` via `?`            |

Shared input checks are in `service/validate.rs` (`clean_name`, `check_date`, `estimate_minutes`). The older commands in `commands/` still return `Result<T, String>`. See [error-handling.md](./error-handling.md).

## Platform Code

Use `#[cfg(desktop)]`, `#[cfg(target_os = "windows")]` etc. The `desktop` module is compiled only with `#[cfg(desktop)]`. macOS branches (`tauri-nspanel`, dock reopen) exist in `lib.rs` and `commands/quick_pane.rs` but are not built or tested. See [cross-platform.md](./cross-platform.md).

## Plugins

Registered in `lib.rs`. The single-instance plugin must be registered first. See [tauri-plugins.md](./tauri-plugins.md).

## Conventions

| Pattern           | Rule                                                             |
| ----------------- | ---------------------------------------------------------------- |
| Command naming    | `snake_case` (`load_preferences`)                                |
| Error returns     | `AppResult<T>` for every new command                             |
| SQL               | Bound parameters (`params![..]`), never `format!`                |
| Logging           | `log::info!`, `log::warn!`, ... (see [logging.md](./logging.md)) |
| String formatting | `format!("{variable}")`, not `format!("{}", variable)`           |

## New Resource or Table

- **New resource:** add `api/<name>.rs` and `service/<name>/`.
- **New table:** add a numbered migration in `src-tauri/migrations/`, list it in `db/mod.rs`, and add `entity/<name>.rs`. See [data-persistence.md](./data-persistence.md).
