-- 0022: telling the user when their GPU jobs end (2026-12-27). Off until
-- switched on for a machine. A job is a row from the moment it is seen on
-- such a machine; ended ones stay as the record of what ran. Times are
-- Unix milliseconds.

ALTER TABLE machines ADD COLUMN alerts INTEGER NOT NULL DEFAULT 0;

CREATE TABLE jobs (
    id           INTEGER PRIMARY KEY,
    machine_kind TEXT NOT NULL,
    machine_name TEXT NOT NULL,
    pid          INTEGER NOT NULL,           -- the program its workers share
    name         TEXT NOT NULL,              -- the script, never its arguments
    gpus         TEXT NOT NULL,              -- "0,1"
    started_at   INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    missed_at    INTEGER,                    -- first reading without it
    ended_at     INTEGER,
    dismissed    INTEGER NOT NULL DEFAULT 0  -- cleared from My jobs
);
CREATE INDEX jobs_open ON jobs (machine_kind, machine_name) WHERE ended_at IS NULL;
