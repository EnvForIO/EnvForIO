-- Which step sent a date that the user had added is told since 0035. Before
-- that a step ticked it with its own day: where the two agree, it was that one.
UPDATE submission_dates AS d SET done_by = (
    SELECT max(e.id) FROM submission_events e
     WHERE e.submission_id = d.submission_id AND e.date = d.done_on
       AND e.what = iif(d.kind = 'Reply', 'ReplySent', 'RevisionSent'))
 WHERE kind IN ('Reply', 'Revise') AND done_on IS NOT NULL
   AND done_by IS NULL AND taken_by IS NULL;
-- One step sends one thing.
UPDATE submission_dates AS d SET done_by = NULL
 WHERE done_by IS NOT NULL AND EXISTS (SELECT 1 FROM submission_dates o
        WHERE o.done_by = d.done_by AND o.kind = d.kind AND o.id > d.id);
