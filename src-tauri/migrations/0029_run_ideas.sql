-- 0029: the idea of a script's last run is suggested for its next one
-- (2026-12-28). A suggestion is worked out when asked for, never stored: only
-- that the user wants no idea on a run is.

ALTER TABLE jobs ADD COLUMN idea_declined INTEGER NOT NULL DEFAULT 0;
-- The runs of one script on one server account, by when they started.
CREATE INDEX jobs_script ON jobs (machine_kind, machine_name, name, started_at);
