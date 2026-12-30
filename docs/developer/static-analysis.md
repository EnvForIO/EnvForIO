# Static Analysis

`npm run check:all` must pass before a commit; CI runs it on Linux (`.github/workflows/ci.yml`). `npm run fix:all` fixes what can be fixed automatically (ESLint, Prettier, cargo fmt, Clippy).

| Tool       | Checks                              | Command                  | In `check:all` | Config                             |
| ---------- | ----------------------------------- | ------------------------ | -------------- | ---------------------------------- |
| TypeScript | Types                               | `npm run typecheck`      | Yes            | `tsconfig.json`                    |
| ESLint     | TS/React rules, React Compiler rule | `npm run lint`           | Yes            | `eslint.config.js`                 |
| ast-grep   | Architecture rules                  | `npm run ast:lint`       | Yes            | `sgconfig.yml`, `.ast-grep/rules/` |
| Prettier   | Formatting                          | `npm run format:check`   | Yes            | `prettier.config.js`               |
| cargo fmt  | Rust formatting                     | `npm run rust:fmt:check` | Yes            |                                    |
| Clippy     | Rust lints (`-D warnings`)          | `npm run rust:clippy`    | Yes            |                                    |
| Vitest     | Frontend tests                      | `npm run test:run`       | Yes            | `vitest.config.ts`                 |
| cargo test | Rust tests                          | `npm run rust:test`      | Yes            |                                    |
| knip       | Unused files, exports, dependencies | `npm run knip`           | No             | `knip.json`                        |
| jscpd      | Duplicated code                     | `npm run jscpd`          | No             | `.jscpd.json`                      |

**Objects in a text**: `local/only-words` (`scripts/eslint/only-words.js`) refuses an object as a value of `t(...)` or `<Trans values>`, which would read "[object Object]". An `AppError` goes through `errorText`, a `Said` through `saidText`. Do not spread a new type over an old one with a generic (`{ ...told, problem: text }`): TypeScript then still thinks it is both. Say the return type.

## Rust Minimum Version

`npm run rust:version:check` compares the root package's `rust-version` with the requirements declared by every package returned by `cargo metadata --locked`. It checks the locked graph across platforms, including build and development dependencies, without changing `Cargo.lock`. Cargo may download missing dependency metadata on the first run.

The check runs in `npm run check:all`, before compilation, so the Linux CI job also catches dependency updates that exceed the declared minimum. `npm run test:scripts` runs the checker's regression tests using Node's built-in test runner and is also part of `check:all`.

When a dependency needs a newer Rust version, either raise `rust-version` in [src-tauri/Cargo.toml](../../src-tauri/Cargo.toml) or select compatible dependencies. This field is the single source of truth for the minimum version; README and contributing instructions link to it instead of repeating the number.

This is a metadata consistency check, not proof that the app compiles with the minimum toolchain: dependencies may omit their Rust requirements, and application code can use newer language features. Verify compilation with that toolchain when changing the minimum.

## Rust Version

`rust-toolchain.toml` pins the exact Rust version, and rustup reads it for local builds, CI and releases. A new stable Rust can add or tighten Clippy lints, and with `-D warnings` that would fail CI on code nobody changed.

To move to a newer Rust, change `channel` in that file, run `npm run check:all`, fix what Clippy reports, and commit both together.

## ast-grep Rules

| Rule                                  | Enforces                                                |
| ------------------------------------- | ------------------------------------------------------- |
| `zustand/no-destructure.yml`          | Select from a store (`use…Store`), don't destructure it |
| `architecture/hooks-in-hooks-dir.yml` | No `use*` hooks exported from `src/lib/`                |
| `architecture/no-store-in-lib.yml`    | `src/lib/` reads stores only with `getState()`          |
| `architecture/dates-in-day-label.yml` | Days, times and numbers are written in one place        |

Each rule has a twin for the other file type (`no-destructure-ts.yml`, `hooks-in-hooks-dir-tsx.yml`, `no-store-in-lib-tsx.yml`, `dates-in-day-label-ts.yml`), because a rule only sees files of its own language.

To add one, see [writing-ast-grep-rules.md](./writing-ast-grep-rules.md).

## React Compiler

The compiler runs at build time (`vite.config.ts`) and memoizes for you, so don't add `useMemo`, `useCallback` or `React.memo` by hand. The rules of `eslint-plugin-react-hooks` report code that breaks what the compiler relies on.

## knip and jscpd

Run them now and then, not on every commit. The `cleanup` skill (`.claude/skills/cleanup/`, `/cleanup` in Claude Code) walks through their findings.
