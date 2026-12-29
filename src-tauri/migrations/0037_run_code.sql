-- 0037: the code a run was started from (2026-12-29): what Git said of the
-- folder it runs in when EnvForIO first read it, which can be later than its
-- start. Written once, all together; NULL: no Git there, or not read.

ALTER TABLE jobs ADD COLUMN code_folder TEXT;     -- the repository's, on the machine
ALTER TABLE jobs ADD COLUMN code_commit TEXT;     -- in full
ALTER TABLE jobs ADD COLUMN code_branch TEXT;     -- NULL: none checked out
ALTER TABLE jobs ADD COLUMN code_changed INTEGER; -- tracked files not committed; NULL: Git did not tell
ALTER TABLE jobs ADD COLUMN code_read_at INTEGER; -- Unix milliseconds
