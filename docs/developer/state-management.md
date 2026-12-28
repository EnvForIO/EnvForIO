# State Management

Three layers, from widest to narrowest:

| Layer          | Use for                                                                            | Where                                                 |
| -------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------- |
| TanStack Query | Anything from Rust: app data, preferences                                          | `src/api/*.ts`, `src/services/preferences.ts`         |
| Zustand        | Shared UI state that is not saved: sidebars, selection, open dialogs, current page | `src/store/ui-store.ts`, `src/store/monitor-store.ts` |
| `useState`     | State one component owns                                                           | The component                                         |

Decision: needed by more than one component? If not, `useState`. Does it come from or go to Rust? Then TanStack Query. Otherwise Zustand.

## TanStack Query

Every Tauri command is called from a hook in `src/api/<resource>.ts`, never directly from a component. Each file defines its query keys and wraps commands with `unwrapResult`:

```typescript
// src/api/ideas.ts
export const useIdeas = (filter: IdeaFilter) =>
  useQuery({
    queryKey: ideaKeys.list(filter),
    queryFn: async () => unwrapResult(await commands.listIdeas(filter)),
  })
```

Writes use `useInvalidatingMutation` (`src/api/mutation.ts`), which refetches the given keys when the mutation settles. Tasks and ideas have their own mutation helpers that also emit `tasks-changed` so other windows refetch. Text people type into an existing item (an idea, its notes, a paper) must never be lost, so it does not go through a mutation hook: the field uses `useDraft` (`src/hooks/use-draft.ts`) and the api file saves with `saveEdit` (`src/api/saves.ts`). It shows the edit in the cache at once, sends only the edited field on top of the row the database then has, one save per item at a time, and tells the user with a "Try again" button when it fails. Longer texts in the database (the notes of an idea, a paper or a task) use `MarkdownNotes` (`src/components/MarkdownNotes.tsx`), the note editor on top of `useDraft`, which also saves when the typing rests. Deleting such an item waits in the same lane (`inLane`) and then drops its queries (`forget`).

Defaults (no refetch on focus, one retry except for a row that is gone, 5-minute stale time) are in `src/lib/query-client.ts`.

## Zustand

`useUIStore` holds sidebar visibility, the selected view/project/task/page, command palette and preferences state. `useMonitorStore` holds the last minute of machine samples pushed from Rust.

## Performance Patterns

### Select, don't destructure

```typescript
// ❌ BAD: subscribes to the whole store
const { leftSidebarVisible } = useUIStore()

// ✅ GOOD: re-renders only when this value changes
const leftSidebarVisible = useUIStore(state => state.leftSidebarVisible)
```

`.ast-grep/rules/zustand/no-destructure.yml` and its `.ts` twin enforce this for every store named `use…Store` (see [writing-ast-grep-rules.md](./writing-ast-grep-rules.md)).

### `getState()` in callbacks

In event handlers, commands and async code, read the store with `getState()` instead of subscribing:

```typescript
// src/lib/commands/navigation-commands.ts
execute: () => {
  useUIStore.getState().setLeftSidebarVisible(true)
},
```

### React Compiler

The React Compiler is on (`vite.config.ts`), so don't add `useMemo`, `useCallback` or `React.memo` by hand. It does not replace the selector and `getState()` rules above.

## Sidebars

The left sidebar is always there and folds to icons (`leftSidebarVisible`); `MainWindow.tsx` renders the details pane only while it is open. Its content keeps its state in Zustand or TanStack Query, so unmounting loses nothing. If a panel ever holds state that must survive hiding (scroll position, unsaved input), hide it with CSS instead.

## Adding a Store

Create it in `src/store/` and name it `use…Store`, so the lint rules cover it. `ui-store.ts` uses the `devtools` middleware.

Code in `src/lib/` may read stores only through `getState()`, never subscribe (`.ast-grep/rules/architecture/no-store-in-lib.yml`).

## Back and Forward

`src/lib/history` watches the UI, Library and map stores and keeps the places visited: `trail.ts` has the rules, `places.ts` says what a place is, `history.ts` ties them to the stores.

- What is open or selected on a page belongs in a store, not in `useState`: only then is it still there after another page, and only then can Back bring it back.
- For a new page with things to open, add its fields to `currentPlace`, a name to `nameOf` and a check to `isThere` in `places.ts`.
- A "Back" button of a page calls `goBack()`.
