-- 0023: the user's Zotero library, read over its local interface (2026-12-27).
-- Zotero is the source: these tables are a copy that can be thrown away and
-- read again. Nothing refers to them, so replacing them deletes nothing else.

CREATE TABLE zotero_items (
    key          TEXT PRIMARY KEY,
    title        TEXT NOT NULL,            -- '' when Zotero has none
    authors      TEXT NOT NULL,            -- as in papers: one "Given Family" per line
    year         INTEGER,
    venue        TEXT NOT NULL,
    kind         TEXT NOT NULL,            -- BibTeX entry type
    doi          TEXT,                     -- not unique: Zotero can hold a paper twice
    arxiv_id     TEXT,
    url          TEXT NOT NULL,
    summary      TEXT NOT NULL,
    citation_key TEXT,
    pdf_key      TEXT,                     -- the attachment that opens as its PDF
    added_at     TEXT NOT NULL             -- in Zotero, RFC 3339
);

CREATE TABLE zotero_collections (
    key    TEXT PRIMARY KEY,
    name   TEXT NOT NULL,
    parent TEXT                            -- NULL = at the top
);

CREATE TABLE zotero_item_collections (
    collection_key TEXT NOT NULL,
    item_key       TEXT NOT NULL,
    PRIMARY KEY (collection_key, item_key)
);

-- One row while connected to Zotero, none otherwise.
CREATE TABLE zotero_state (
    id        INTEGER PRIMARY KEY CHECK (id = 1),
    server_id TEXT    NOT NULL,            -- versions count only for this Zotero database
    version   INTEGER NOT NULL,            -- of the library when it was read
    read_at   TEXT    NOT NULL             -- last successful reading, RFC 3339
);

-- The Zotero item a paper is. Not a foreign key: the paper outlives the
-- copy above, and finds its item again after a reconnect.
ALTER TABLE papers ADD COLUMN zotero_key TEXT;
CREATE UNIQUE INDEX papers_zotero_key ON papers (zotero_key);
