-- 0026: Zotero's group libraries and files without details (2026-12-27).
-- A key is unique only within a library. So one in a group is written
-- "<group>/<key>", also in papers.zotero_key and in notes; a bare key is in
-- My Library, as all before this were. What was read stays shown until the
-- next sync, which reads everything: version 0 means "whatever it is".

CREATE TABLE zotero_libraries (
    id       INTEGER PRIMARY KEY,      -- the group's; 0 = My Library
    name     TEXT    NOT NULL,         -- '' for My Library
    position INTEGER NOT NULL,         -- in the list; the first one counts for a paper in several
    version  INTEGER NOT NULL,         -- when it was read; each library has its own
    read_at  TEXT                      -- last successful reading; NULL = none yet
);
INSERT INTO zotero_libraries (id, name, position, version, read_at)
    SELECT 0, '', 0, 0, read_at FROM zotero_state;

ALTER TABLE zotero_state DROP COLUMN version;
ALTER TABLE zotero_state ADD COLUMN groups_read INTEGER NOT NULL DEFAULT 0; -- 1 = the groups are known

ALTER TABLE zotero_collections ADD COLUMN library INTEGER NOT NULL DEFAULT 0;
ALTER TABLE zotero_items ADD COLUMN library INTEGER NOT NULL DEFAULT 0;
-- 'Pdf', 'Epub' or 'Snapshot' for a file without details, which is its own pdf_key.
ALTER TABLE zotero_items ADD COLUMN file_type TEXT;
-- The first item with the same DOI or arXiv id, or this one.
ALTER TABLE zotero_items ADD COLUMN work TEXT;
UPDATE zotero_items SET work = key;

CREATE INDEX zotero_items_library ON zotero_items (library);
CREATE INDEX zotero_items_work ON zotero_items (work);
CREATE INDEX zotero_item_collections_item ON zotero_item_collections (item_key);
