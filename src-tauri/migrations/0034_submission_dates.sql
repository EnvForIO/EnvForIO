-- Dates of a submission that the user adds, for as many rounds as there are,
-- and what a venue decided in its own words.

CREATE TABLE submission_dates (
    id INTEGER PRIMARY KEY,
    submission_id INTEGER NOT NULL REFERENCES submissions (id) ON DELETE CASCADE,
    -- Of what the user will have to send once the venue asks for it (a Need),
    -- known before; or Other, anything of the user's own.
    kind TEXT NOT NULL CHECK (kind IN ('Reply', 'Revise', 'SendFinal', 'Other')),
    name TEXT NOT NULL DEFAULT '', -- '' = as its kind is called; Other has one
    day TEXT NOT NULL,
    due_at INTEGER,                -- on that day, when the hour is known
    done_on TEXT,
    CHECK (kind <> 'Other' OR length(trim(name)) > 0)
);
CREATE INDEX submission_dates_of ON submission_dates (submission_id, day);

ALTER TABLE submissions ADD COLUMN decision TEXT NOT NULL DEFAULT ''; -- the last one: "Major revision"
ALTER TABLE submission_events ADD COLUMN decision TEXT NOT NULL DEFAULT '';
ALTER TABLE submission_reviews ADD COLUMN recommendation TEXT NOT NULL DEFAULT ''; -- "Weak accept"
