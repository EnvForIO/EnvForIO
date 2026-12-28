-- 0032: when a paper was marked as read (2026-12-28), for the week's note.
-- NULL for those read before this: their day is not known.
ALTER TABLE papers ADD COLUMN read_at TEXT; -- RFC 3339 UTC

-- A trigger, as a status is set in more than one place. A paper that comes
-- back by an undo has its own time already.
CREATE TRIGGER papers_read AFTER UPDATE OF status ON papers
WHEN new.status IS NOT old.status
BEGIN
    UPDATE papers
       SET read_at = CASE WHEN new.status = 'Read'
                          THEN strftime('%Y-%m-%dT%H:%M:%SZ', 'now') END
     WHERE id = new.id;
END;
