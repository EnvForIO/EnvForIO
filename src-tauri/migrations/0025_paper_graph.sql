-- 0025: paper maps (2026-12-27): the papers around one paper, as last read
-- from OpenAlex, so a map opens at once and without a connection.
-- A copy that can be thrown away and read again. Nothing refers to it and it
-- refers to nothing: papers and Zotero items are matched when a map is shown.

CREATE TABLE paper_maps (
    work_id TEXT PRIMARY KEY,   -- the paper in the centre, by its OpenAlex id: W2741809807
    content TEXT NOT NULL,      -- JSON, see entity::paper_map::MapContent
    read_at TEXT NOT NULL       -- RFC 3339
);

-- Which OpenAlex paper a DOI, an arXiv id or a title is. For a title, the
-- match the user confirmed.
CREATE TABLE paper_map_names (
    name    TEXT PRIMARY KEY,   -- doi:10.1/x, arxiv:1706.03762 or title:attentionisallyouneed
    work_id TEXT NOT NULL
);
