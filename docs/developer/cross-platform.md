# Cross-Platform

EnvForIO is released for Windows only. The code still has macOS and Linux branches; Linux is used for development (WSL) and CI checks, and macOS code is neither built nor tested. Build and release steps are in [releases.md](./releases.md).

## Window Config

Tauri merges `src-tauri/tauri.<platform>.conf.json` over `tauri.conf.json` with JSON Merge Patch. Arrays are replaced whole, so a platform file must repeat the full `windows` entry, not just the changed keys.

| File                      | Main window                                                                     |
| ------------------------- | ------------------------------------------------------------------------------- |
| `tauri.conf.json`         | Native decorations (the base, used on Linux)                                    |
| `tauri.windows.conf.json` | `decorations: false`, `transparent: true`, `shadow: true`; bundle target `nsis` |
| `tauri.linux.conf.json`   | Native decorations                                                              |
| `tauri.macos.conf.json`   | Frameless with vibrancy (not built)                                             |

## Title Bar

The sidebar and the page's top bar (`Sidebar.tsx` and `AppBar.tsx` in `src/components/layout/`) reach the window's top edge together; `usePlatform()` puts the window's buttons in:

| Platform | Layout                                                                               |
| -------- | ------------------------------------------------------------------------------------ |
| Windows  | `WindowsWindowControls` at the end of the top bar                                    |
| Linux    | None: native decorations are above the whole window                                  |
| macOS    | `MacOSWindowControls` at the top of the sidebar, whose folded rail is wider for them |

Both move the window through `data-tauri-drag-region`. It counts only on the element under the pointer, so whatever fills the bar without being a control needs it too. On Windows, snap layouts open with Win+Z or by dragging to the top edge; the menu on hovering the maximise button is not there, as in every window that draws its own buttons.

## Detecting the Platform

- **Frontend:** `usePlatform()`, `useIsWindows()`, etc. and `getPlatform()` in `src/hooks/use-platform.ts` (uses `@tauri-apps/plugin-os`). Current users: `AppBar`, `Sidebar` and `useSquareCornersEffect`.
- **Rust:** `#[cfg(target_os = "windows")]`, `#[cfg(desktop)]`. Prefer compile-time checks.
