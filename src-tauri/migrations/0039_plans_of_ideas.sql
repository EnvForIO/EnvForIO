-- 0039: a plan holds the paper's idea in its project (2026-12-30). An idea is
-- where the newest plan that holds it says; with none, where a hand put it.
-- So deleting a plan's step is enough to know where the idea goes.

-- Of a step 'Planned': the idea it holds. NULL: none, for the idea was in that
-- project already, or the step is from before this version.
ALTER TABLE submission_events ADD COLUMN idea_id INTEGER REFERENCES ideas (id) ON DELETE SET NULL;
CREATE INDEX submission_events_idea_id ON submission_events (idea_id);

-- Where a hand had put it, while plans hold it. A move by hand ends them: steps
-- up to `home_step` hold it no longer.
ALTER TABLE ideas ADD COLUMN home_id INTEGER REFERENCES projects (id) ON DELETE SET NULL;
ALTER TABLE ideas ADD COLUMN home_step INTEGER NOT NULL DEFAULT 0;

-- The user deleted a plan of this paper: where its idea is by hand is no plan
-- of it either, until the idea is moved by hand or the paper is of another.
ALTER TABLE submissions ADD COLUMN is_plan_deleted INTEGER NOT NULL DEFAULT 0;
