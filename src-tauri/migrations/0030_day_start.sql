-- 0030: the start of My Day (2026-12-28): what happened since the last work,
-- and where the user stopped. Times are Unix milliseconds. When EnvForIO was
-- used is in `settings` (service::day_start).

-- Cleared from My Day; the run still waits for its answer in Monitor.
ALTER TABLE jobs ADD COLUMN off_my_day INTEGER NOT NULL DEFAULT 0;

-- When a download last changed the round's deadline; NULL = never, or the
-- user has seen it.
ALTER TABLE conference_projects ADD COLUMN moved_at INTEGER;

-- When the reading notes were last written in, and the words before the
-- cursor then. Unknown for what was written before this.
ALTER TABLE papers ADD COLUMN notes_at INTEGER;
ALTER TABLE papers ADD COLUMN notes_last TEXT NOT NULL DEFAULT '';
