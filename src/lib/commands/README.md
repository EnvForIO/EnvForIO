# Commands

The actions shown in the command palette (Ctrl+K). Each file exports an `AppCommand[]` (`types.ts`): pages, navigation, window and help commands, plus one command per project (`project-commands.ts`). `index.ts` registers them; `registry.ts` stores and runs them.

How to add one, and how commands relate to shortcuts and menus: [docs/developer/command-system.md](../../../docs/developer/command-system.md).
