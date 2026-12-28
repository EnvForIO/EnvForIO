# Command System

Commands are plain objects registered once and run from the command palette (Ctrl+K). Code is in `src/lib/commands/`.

| File                               | Contents                                                    |
| ---------------------------------- | ----------------------------------------------------------- |
| `types.ts`                         | `AppCommand`, `CommandContext`                              |
| `registry.ts`                      | `registerCommands`, `getAllCommands`, `executeCommand`      |
| `index.ts`                         | `initializeCommandSystem()`, called once from `src/App.tsx` |
| `page-commands.ts`                 | The sidebar's pages and Research's tabs                     |
| `project-commands.ts`              | One command per project, registered by `CommandPalette`     |
| `navigation-commands.ts`           | Sidebars, preferences                                       |
| `window-commands.ts`               | Close, minimize, maximize, fullscreen                       |
| `help-commands.ts`                 | Check for updates, report a problem, open log folder        |
| `src/hooks/use-command-context.ts` | The `CommandContext` object                                 |

`CommandContext` has two actions: `openPreferences()` and `showToast(message, type?)`. Commands read and change other state with `useUIStore.getState()`.

## Example

```typescript
// src/lib/commands/navigation-commands.ts
{
  id: 'show-left-sidebar',
  labelKey: 'commands.showLeftSidebar.label',
  descriptionKey: 'commands.showLeftSidebar.description',
  icon: Sidebar,
  group: 'navigation',
  shortcut: 'CmdOrCtrl+1',
  keywords: ['sidebar', 'left', 'panel', 'show'],
  execute: () => {
    useUIStore.getState().setLeftSidebarVisible(true)
  },
  isAvailable: () => !useUIStore.getState().leftSidebarVisible,
},
```

`shortcut` is display text only. Write it with `CmdOrCtrl`; `formatShortcutForDisplay` (`src/lib/shortcut.ts`) shows it as Ctrl or ⌘ for the platform. The key itself is handled elsewhere; see [keyboard-shortcuts.md](./keyboard-shortcuts.md).

## Adding a Command

1. Add `commands.<id>.label` and `commands.<id>.description` to `locales/en.json` (keys are flat: `"commands.myAction.label": "My Action"`).
2. Add the object to the right `*-commands.ts` file, or create a new file and register it in `initializeCommandSystem()`.
3. Use `getState()` inside `execute` and `isAvailable`, never a store hook.
4. If commands need a new shared action, add it to `CommandContext` in `types.ts` and to `use-command-context.ts`.

## Commands That Change

`registerCommands` returns a function that takes the commands out again, so commands built from data register in an effect, as `CommandPalette` does for projects. Their label is the user's own text: put it in `labelValues` and use a key that only holds the value (`"commands.openProject.label": "{{name}}"`).

## Searching

`getAllCommands` keeps the commands whose name or description has every typed word, in any order, and sorts them: the exact name, names that start with the search, names with words that start with it, names that contain it, then matches that need the description.

## Groups

`group` sets the palette heading, translated from `commands.group.<name>`. Keys exist for `pages`, `projects`, `navigation`, `settings`, `window`, `help` and `other`. The commands in `window-commands.ts` set no group, so they show under `other`.

## Menus

The native menu (`src/lib/menu.ts`) does not go through the registry; each item calls its handler directly. See [menus.md](./menus.md).
