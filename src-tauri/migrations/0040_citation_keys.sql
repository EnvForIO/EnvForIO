-- 0040: the citation keys of papers (2026-12-30), as written in notes: @key.
-- Remembered, because they cannot be worked out again: a key that EnvForIO
-- made stays when the author's name is corrected, and an old key of Zotero
-- still finds its paper. Rows are only added, never changed into another
-- paper's or removed, not by a sync, a disconnect or an undo.
--
-- No foreign keys: a sync replaces all items of Zotero. A row belongs to the
-- paper with its zotero_key, else its DOI, else its arXiv id, else the one
-- added to EnvForIO at that moment. See service/citations.

CREATE TABLE citation_keys (
    id         INTEGER PRIMARY KEY,
    key        TEXT    NOT NULL,
    is_made    INTEGER NOT NULL,   -- 1 = given by EnvForIO, 0 = seen in Zotero
    zotero_key TEXT,
    doi        TEXT,
    arxiv_id   TEXT,
    added      TEXT                -- papers.created_at
);

-- One paper for each made key, and BibTeX takes "Li2020" and "li2020" as one.
CREATE UNIQUE INDEX citation_keys_made ON citation_keys (key COLLATE NOCASE) WHERE is_made = 1;
-- Zotero can give two papers the same key, in two libraries for example.
CREATE UNIQUE INDEX citation_keys_seen ON citation_keys (key, zotero_key) WHERE is_made = 0;

INSERT INTO citation_keys (key, is_made, zotero_key, doi, arxiv_id)
    SELECT citation_key, 0, key, doi, arxiv_id FROM zotero_items
     WHERE citation_key <> '' ORDER BY added_at, key;

-- Those of the authors whose name is one piece, one per line: "World Health
-- Organization" has no family name. Zotero's next sync reads everything once
-- more to fill it in; version 0 means "whatever it is", as in 0026.
ALTER TABLE zotero_items ADD COLUMN whole_names TEXT NOT NULL DEFAULT '';
ALTER TABLE papers ADD COLUMN whole_names TEXT NOT NULL DEFAULT '';
UPDATE zotero_libraries SET version = 0;
