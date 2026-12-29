-- 0033: submissions (2026-12-28). One row is one paper at one venue; what is
-- sent on after a rejection is a new row that names the last one. All of it
-- is written by the user: EnvForIO reads no submission site. Days are
-- 'YYYY-MM-DD', times Unix milliseconds.

CREATE TABLE submissions (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    venue TEXT NOT NULL CHECK (length(trim(venue)) > 0), -- "AAMAS 2027", "IEEE RA-L"
    kind TEXT NOT NULL CHECK (kind IN ('Conference', 'Journal')),
    publisher TEXT NOT NULL DEFAULT '', -- "OpenReview", "IEEE"; '' = none said
    number TEXT NOT NULL DEFAULT '',    -- as the site gives it
    site TEXT NOT NULL DEFAULT '',      -- opened in the browser
    idea_id INTEGER REFERENCES ideas (id) ON DELETE SET NULL,
    project_id INTEGER REFERENCES projects (id) ON DELETE SET NULL,
    previous_id INTEGER REFERENCES submissions (id) ON DELETE SET NULL,
    author TEXT NOT NULL DEFAULT 'First' CHECK (author IN ('First', 'Second', 'Middle', 'Last')),
    is_corresponding INTEGER NOT NULL DEFAULT 0,
    submitted_on TEXT NOT NULL,

    -- Where it is, as the user last noted it. The rules are in domain::submission.
    stage TEXT NOT NULL DEFAULT 'Submitted',
    stage_since TEXT NOT NULL, -- the day it came to this
    round INTEGER NOT NULL DEFAULT 0, -- of revision: 1 is R1
    outcome TEXT CHECK (outcome IN ('Accepted', 'Rejected', 'Withdrawn')), -- NULL = none yet
    needs TEXT,             -- what the user has to do next; NULL = nothing
    due_at INTEGER,         -- until when; NULL = not known
    with_coauthor INTEGER NOT NULL DEFAULT 0, -- someone else does it
    noted_at INTEGER NOT NULL,
    look_on TEXT,           -- look at the site again on this day
    wrote_editor_on TEXT,
    reviews_on TEXT,        -- when the venue gives out reviews
    decision_from TEXT,     -- and decisions: one day, or from one to another
    decision_to TEXT,
    reviews_in INTEGER,     -- "2 of 3 reviews in"
    reviews_of INTEGER,
    score_max REAL,         -- what the reviewers' scores are out of
    overall REAL,           -- a score of its own beside them, as ARR gives
    overall_max REAL,
    note TEXT NOT NULL DEFAULT '',
    task_id INTEGER REFERENCES tasks (id) ON DELETE SET NULL, -- "Reply to reviews, AAMAS 2027"
    created_at TEXT NOT NULL
);
CREATE INDEX submissions_idea ON submissions (idea_id);
CREATE INDEX submissions_previous ON submissions (previous_id);

-- What became of it, for the paper's page.
CREATE TABLE submission_events (
    id INTEGER PRIMARY KEY,
    submission_id INTEGER NOT NULL REFERENCES submissions (id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    what TEXT NOT NULL,             -- a Step's name
    detail TEXT NOT NULL DEFAULT '' -- never the words of a review
);
CREATE INDEX submission_events_of ON submission_events (submission_id, date);

-- The words of a review are confidential: they are in a file of their own
-- (service::submissions::texts), which backups leave out, under `key`.
CREATE TABLE submission_reviews (
    id INTEGER PRIMARY KEY,
    submission_id INTEGER NOT NULL REFERENCES submissions (id) ON DELETE CASCADE,
    key TEXT NOT NULL UNIQUE,
    round INTEGER NOT NULL DEFAULT 0,
    reviewer TEXT NOT NULL, -- "Reviewer 1"
    is_meta INTEGER NOT NULL DEFAULT 0, -- of an area chair or editor: no reviewer
    score REAL,
    score_before REAL,      -- before the reviewer changed it
    confidence REAL,
    confidence_max REAL,
    sort_order REAL NOT NULL DEFAULT 0
);
CREATE INDEX submission_reviews_of ON submission_reviews (submission_id);

-- What the user has to answer. The passage it is about is a review's words,
-- so it is in the other file, under `key`.
CREATE TABLE review_points (
    id INTEGER PRIMARY KEY,
    submission_id INTEGER NOT NULL REFERENCES submissions (id) ON DELETE CASCADE,
    review_id INTEGER REFERENCES submission_reviews (id) ON DELETE SET NULL,
    key TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL DEFAULT '', -- the user's words; '' = the passage says it
    state TEXT NOT NULL DEFAULT 'ToDo' CHECK (state IN ('ToDo', 'Done', 'WontDo')),
    reply TEXT NOT NULL DEFAULT '',
    from_venue TEXT,                -- taken along from there: "NeurIPS 2026"
    same_as INTEGER REFERENCES review_points (id) ON DELETE SET NULL,
    job_id INTEGER REFERENCES jobs (id) ON DELETE SET NULL, -- the run that answers it
    task_id INTEGER REFERENCES tasks (id) ON DELETE SET NULL, -- a subtask of the reply's task
    sort_order REAL NOT NULL DEFAULT 0
);
CREATE INDEX review_points_of ON review_points (submission_id);
