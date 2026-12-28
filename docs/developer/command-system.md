# Command System

Commands are plain objects registered once and run from the command palette (Ctrl+K). Code is in `src/lib/commands/`.

| File                               | Contents                                                    |
| ---------------------------------- | ----------------------------------------------------------- |
| `types.ts`                         | `AppCommand`, `CommandContext`                              |
| `registry.ts`                      | `registerCommands`, `getAllCommands`, `executeCommand`      |
| `match.ts`                         | How well a name matches the typed words                     |
| `index.ts`                         | `initializeCommandSystem()`, called once from `src/App.tsx` |
| `page-commands.ts`                 | The sidebar's pages and Research's tabs                     |
| `project-commands.ts`              | One command per project                                     |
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

`registerCommands` returns a function that takes the commands out again, so commands built from data register in an effect, as `use-changing-commands.ts` does for projects, the timer and the themes. Their label is the user's own text: put it in `labelValues` and use a key that only holds the value (`"commands.openProject.label": "{{name}}"`).

## Searching

`getAllCommands` keeps the commands whose name or description has every typed word, in any order, and sorts them: the exact name, names that start with the search, names with words that start with it, names that contain it, then matches that need the description.

The palette (`src/components/command-palette`) also finds things: papers, ideas, tasks, runs and notes in `use-things.ts`, the best five of each. To add a kind, return another `Group` there, with the `rankOf` of its best row: the group with the best rank comes first. `about` on a row is what the right side shows of it.

Sentences (`use-sentences.ts`, Rust in `service/find`) have the rank `SENTENCES`: always below what is found by name, as they come a moment later and must not push anything away, and above the rows that add something. Enter pressed before they are there waits for them.

## Groups

`group` sets the palette heading, translated from `commands.group.<name>`. Keys exist for `pages`, `projects`, `navigation`, `settings`, `timer`, `window`, `help` and `other`. The commands in `window-commands.ts` set no group, so they show under `other`.

## Menus

The native menu (`src/lib/menu.ts`) does not go through the registry; each item calls its handler directly. See [menus.md](./menus.md).
