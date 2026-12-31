# External APIs

EnvForIO makes a few unauthenticated web lookups, all from Rust with `reqwest`. The frontend never calls the network itself.

| Lookup                                      | Code                                         |
| ------------------------------------------- | -------------------------------------------- |
| Paper metadata (Crossref, arXiv)            | `src-tauri/src/service/papers/fetch.rs`      |
| Conference deadlines (ccfddl)               | `src-tauri/src/service/conferences/fetch.rs` |
| Subscribed calendars (ICS)                  | `src-tauri/src/service/calendars/fetch.rs`   |
| RSS/Atom feeds                              | `src-tauri/src/service/feeds/fetch.rs`       |
| Latest GitHub release (opt-in update check) | `src-tauri/src/service/updates.rs`           |
| Zotero on the same computer                 | `src-tauri/src/service/zotero/fetch.rs`      |

`reqwest` uses `native-tls` (SChannel on Windows, so no C crypto library is needed) and `system-proxy` (the OS proxy settings).

## Shared Client

Use `src-tauri/src/service/net.rs`; don't build a client yourself.

- `net::client()`: a `reqwest::Client` with a generic `EnvForIO/<version> (desktop research app)` user agent (no user details) and a 40-second timeout.
- `net::network`: maps a `reqwest::Error` to `AppError::Network` and logs it without the URL (a calendar link can carry a private token, and logs may be attached to bug reports).

```rust
// src-tauri/src/service/conferences/fetch.rs
pub async fn download() -> AppResult<String> {
    client()?
        .get(URL)
        .send()
        .await
        .map_err(network)?
        .error_for_status()
        .map_err(network)?
        .text()
        .await
        .map_err(network)
}
```

## Rules

- The command in `src-tauri/src/api/` is `async` and returns `AppResult<T>`.
- Don't hold `state.db()` across an `.await`: read what you need, fetch, then lock again to write. See `add_paper` in `src-tauri/src/api/papers.rs`.
- Save fetched data to SQLite, so the app keeps working offline with what it last downloaded.
- In the UI, a failed lookup is an error with `type === 'Network'`. See [error-handling.md](./error-handling.md).

## Zotero

`src-tauri/src/service/zotero/` reads the user's library from Zotero 10 on the same computer ([local API](https://www.zotero.org/support/dev/web_api/v3/local_api), `http://127.0.0.1:23119`). The commands are in `src-tauri/src/api/zotero.rs`, the page in `src/pages/papers/` (`ZoteroLibrary.tsx`).

- **Only on a click**: Zotero is asked by `refresh_zotero` and nothing else, and that runs only when the user clicks Connect or Sync (or picks "Sync with Zotero" in Ctrl+K). Not at start-up, on opening the Library, on focus or on a timer; `zotero_status` tells only what the last sync left. Tests in `service/zotero/tests.rs` and `ZoteroLibrary.test.tsx` hold this.
- **Read only**: only GET, no key. Never Zotero's database file.
- **Libraries**: My Library (`/users/0`), then each group in `/users/0/groups` (`/groups/<id>`). Each has its own version. A group that cannot be read keeps its last copy and is named in `ZoteroStatus.behind`; one the user left is dropped.
- **Keys** are unique only within a library. Everywhere in EnvForIO (tables, `papers.zotero_key`, notes, frontend) a key in a group is `<group>/<key>`; a bare one is in My Library.
- **A paper in several libraries**: `zotero_items.work` is the first item with the same DOI or arXiv id, My Library first. Lists of everything show that one, a library's list its own copy, and all of them have the one paper in `papers`.
- **Files without details** (a PDF, EPUB or saved page without a parent) are items with a `file_type`. They match by key only, also as the PDF of the item Zotero makes for them later, and are left out of BibTeX. Loose notes are not read.
- **Numbers** are Zotero's: a collection counts only what is directly in it, unless "Show items from subcollections" is on.
- **Client**: `net::local_client()`, without proxy or redirects. Zotero drops requests that look like a browser's (a `Mozilla/` user agent or an `Origin` header), so the frontend cannot make them.
- **Sync**: `refresh_zotero` asks each library for its collections with `If-Modified-Since-Version`. A 304 with our version and `Zotero-Server-ID` means nothing changed; anything else reads that library again and replaces its rows, all in one transaction. If My Library cannot be read, everything stays as it was.
- **Texts and highlights** (`texts.rs`): after reading the libraries a sync asks `fulltext?since=0` of each which attachments have a text, and reads those whose version is new, eight at a time, one for each paper whatever the number of its copies. Form feeds end pages; they are trusted only when their number is Zotero's `indexedPages`. Highlights come from `items?itemType=annotation`, all of a library when its version changed. In a group only those whose `createdByUser` is the owner of My Library count as the user's. All of it goes to `sentences.db` (see [Data persistence](./data-persistence.md)). `zotero-texts-read` tells how far it is. What was read before Zotero stopped answering stays, and the next sync goes on from there.
- **Opening a place** (`place_link`): `zotero://open-pdf/library/items/<key>?page=<n>&annotation=<key>`, with `groups/<id>` for a group. A Zotero that does not know a parameter opens the file. NOTE: built after Zotero's documentation; not yet tried in every version.
- **Who cites whom** (`citations.rs`, `domain/library_map`): once the texts are in, and one of them or a title changed, it looks for the titles and arXiv ids of the library in each and keeps the pairs (`zotero_citations`). A failure leaves the pairs of the last time.
- **What changed**: a sync compares the copy before and after (`changes.rs`) and returns the counts the page shows.
- **Failures are a status**: Zotero being closed, switched off or too slow comes back as `ZoteroStatus.state`, not as an error.
- **The `zotero_*` tables are a copy** that can be dropped and read again. The user's own part is in `papers`, matched through `papers.zotero_key`, then the DOI, then the arXiv id. A paper is never deleted by a sync. An item gets a row in `papers` only through `keep_zotero_item`, called before it is linked to an idea or given a status or notes.
- **Matched papers** take all their details (title, authors, year, venue, kind, DOI, arXiv id, address, abstract) from Zotero at each refresh, so edits to them in EnvForIO do not last. What is empty in Zotero is kept. If the DOI or arXiv id belongs to another paper here, none of the details are taken.
- **BibTeX** (`bibtex.rs`) uses the key the notes cite the paper by (`service/citations`): the item's own in Zotero if it has one.
- **Logs** hold no titles and no keys.
- **Trying it without Zotero**: `node scripts/fake-zotero.js` serves a made-up library. Build with `--features test-zotero` and set `ENVFORIO_TEST_ZOTERO` to its address. Such a build never asks the real Zotero and opens no `zotero://` link; a normal build ignores the variable.

## Background Refresh

The body of a calendar is read in pieces and given up beyond 30 MB (`service/calendars/fetch.rs`). An answer that is no calendar, a sign-in page for example, leaves the old events.

`src-tauri/src/desktop/refresh.rs` refreshes calendars every hour and feeds every 3 hours on a background thread, then emits `calendars-changed` / `feeds-changed`. Pages refetch with `useInvalidateOn(event, queryKey)` (`src/hooks/useInvalidateOn.ts`).
