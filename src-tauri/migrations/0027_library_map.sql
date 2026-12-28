-- 0027: the paper map is made from the user's own library (2026-12-28), no
-- longer from OpenAlex.

DROP TABLE paper_maps;
DROP TABLE paper_map_names;

-- Which Zotero item cites which, found in the full texts Zotero keeps of the
-- PDFs. A copy like the other zotero_* tables: found again after a sync that
-- changed something. Keys are not references, as a sync replaces all items.
CREATE TABLE zotero_citations (
    citing TEXT NOT NULL,
    cited  TEXT NOT NULL,
    PRIMARY KEY (citing, cited)
) WITHOUT ROWID;

-- What the texts and titles were when the citations were found; NULL = never.
ALTER TABLE zotero_state ADD COLUMN texts TEXT;
