# Keyboard Shortcuts

## Shortcuts and Where They Are Handled

| Shortcut           | Action                            | Handled in                                                                          |
| ------------------ | --------------------------------- | ----------------------------------------------------------------------------------- |
| Ctrl + `,`         | Open Preferences                  | `src/hooks/use-keyboard-shortcuts.ts`, called from `useMainWindowEventListeners.ts` |
| Ctrl + `1` / `2`   | Toggle left / right sidebar       | `src/hooks/use-keyboard-shortcuts.ts`                                               |
| Ctrl + J           | Today's note                      | `src/hooks/use-keyboard-shortcuts.ts`                                               |
| Ctrl + K           | Command palette                   | `src/components/command-palette/CommandPalette.tsx`                                 |
| Alt + Left / Right | Back / forward, also mouse 4 / 5  | `src/hooks/use-history-keys.ts`, called from `MainWindow.tsx`                       |
| Ctrl + Z           | Undo the last task change         | `src/hooks/use-undo-shortcut.ts`, called from `MainWindow.tsx`                      |
| Alt + T            | Go to the messages                | sonner itself; Escape there in `src/components/NoticeClock.tsx`                     |
| Ctrl + Shift + `.` | Quick pane, from any app (global) | Rust, `src-tauri/src/commands/quick_pane.rs`                                        |

Pages have keys of their own: Notes answers Ctrl+N, Ctrl+Shift+N, Ctrl+Shift+F and Ctrl+Shift+E (`src/pages/notes/NotesPage.tsx`) and the tree's keys (`useTreeKeys.ts`); Ctrl+Alt+Left and Right and Escape for the notes side by side are in `row/use-row-keys.ts`, where Escape listens last on the window and leaves alone whatever was used before (`preventDefault`), an open menu, a field and an input method; task rows have theirs in `src/pages/tasks/useRowKeys.ts`, only while the row itself has the focus, and those that pick several in `usePicking.ts`. Ctrl+F, Ctrl+H, F3 and Ctrl+Shift+O reach the note in use from anywhere on the page (`outline/use-long-note-keys.ts`); in the text the editor has the first three itself (`note-editor/find/index.ts`). Escape there closes, in this order, a list of suggestions, the search, a selection, and then the note. The note editor's others are in `src/components/note-editor/links.ts`, `folding/commands.ts`, `LinkPreview.tsx` and `footnotes/point.ts`.

The in-window handlers check `e.metaKey || e.ctrlKey`, so the same code would answer Cmd on macOS.

Ctrl+Z is skipped while focus is in an input, textarea or contenteditable, so typing keeps its normal undo.

The quick-pane shortcut is system-wide, registered with `tauri-plugin-global-shortcut`. The default is `CommandOrControl+Shift+.` (`DEFAULT_QUICK_PANE_SHORTCUT` in `src-tauri/src/types.rs`); users change it in Preferences > General. See [quick-panes.md](./quick-panes.md).

## The List in Preferences

Preferences > Keyboard shortcuts shows `SHORTCUTS` in `src/lib/shortcuts.ts`. It is only a list: add every new key there, in the group of its page (or a new group), and in the user guide's tables.

## Adding an In-Window Shortcut

Add a `case` to the `switch` in `use-keyboard-shortcuts.ts`. Call `e.preventDefault()` and read the store with `getState()`:

```typescript
case '2': {
  e.preventDefault()
  const { page, rightSidebarVisible, setRightSidebarVisible } =
    useUIStore.getState()
  if (hasTasks(page) || rightSidebarVisible)
    setRightSidebarVisible(!rightSidebarVisible)
  break
}
```

If the action also has a command, set its `shortcut` display text (see [command-system.md](./command-system.md)). Shortcuts use plain `keydown` listeners on `document`, not a hotkey library.
