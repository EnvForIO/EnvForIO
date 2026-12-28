-- 0024: what a job was to test and what it showed (2026-12-27). The job
-- keeps its record when its idea is deleted. A job no longer followed
-- (alerts off, machine removed) stays when the user wrote something on it.

ALTER TABLE jobs ADD COLUMN aim TEXT NOT NULL DEFAULT '';
ALTER TABLE jobs ADD COLUMN result TEXT NOT NULL DEFAULT '';
ALTER TABLE jobs ADD COLUMN outcome TEXT
    CHECK (outcome IN ('Worked', 'Failed', 'Unclear')); -- see entity::job::Outcome
ALTER TABLE jobs ADD COLUMN link TEXT NOT NULL DEFAULT ''; -- its page on W&B, say
ALTER TABLE jobs ADD COLUMN idea_id INTEGER REFERENCES ideas (id) ON DELETE SET NULL;
ALTER TABLE jobs ADD COLUMN followed INTEGER NOT NULL DEFAULT 1;
CREATE INDEX jobs_idea_id ON jobs (idea_id);
