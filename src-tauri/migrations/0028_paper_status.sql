-- 0028: a paper can be without a reading status (2026-12-28). Before, one
-- that was only linked to an idea, or had notes, counted as "to read".
ALTER TABLE papers ADD COLUMN reading TEXT; -- see entity::paper::ReadingStatus, NULL = none
UPDATE papers SET reading = status;
ALTER TABLE papers DROP COLUMN status;
ALTER TABLE papers RENAME COLUMN reading TO status;
