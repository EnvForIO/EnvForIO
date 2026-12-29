-- A step noted by mistake can be deleted (2026-12-29). The submission is then
-- worked out again from the steps left (domain::submission::replay), so each
-- keeps all that it did.

ALTER TABLE submission_events ADD COLUMN reply INTEGER; -- ReviewsOut: may the authors reply?
ALTER TABLE submission_events ADD COLUMN due_at INTEGER; -- of a step that asks: the deadline that holds; DueAt: the new one
ALTER TABLE submission_events ADD COLUMN due_was INTEGER; -- DueAt: the one before
ALTER TABLE submission_events ADD COLUMN due_given INTEGER NOT NULL DEFAULT 1; -- 0: known from before, not said with the step
ALTER TABLE submission_events ADD COLUMN dated INTEGER NOT NULL DEFAULT 1; -- 0: noted again without a day
ALTER TABLE submission_events ADD COLUMN noted_at INTEGER; -- Unix ms
ALTER TABLE submission_events ADD COLUMN look_on TEXT; -- the day to look again that it set
ALTER TABLE submission_events ADD COLUMN reviews_in INTEGER; -- RevisionSent: the counts it cleared
ALTER TABLE submission_events ADD COLUMN reviews_of INTEGER;
ALTER TABLE submission_events ADD COLUMN ended TEXT NOT NULL DEFAULT ''; -- what it ended of the reply's task, JSON

-- A date that a step took over as the deadline, or ended, stays: it is there
-- again when that step is deleted.
ALTER TABLE submission_dates ADD COLUMN taken_by INTEGER REFERENCES submission_events (id) ON DELETE SET NULL;
ALTER TABLE submission_dates ADD COLUMN done_by INTEGER REFERENCES submission_events (id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- What the older rows did, as far as they tell. `window`: the asking step
-- that a DueAt belongs to, None when another step came in between.

CREATE TEMP TABLE asking AS
SELECT d.id AS change, d.submission_id, a.id AS step, a.detail AS first
  FROM submission_events d JOIN submission_events a ON a.id = (
        SELECT max(id) FROM submission_events
         WHERE submission_id = d.submission_id AND id < d.id
           AND what IN ('WithEditor', 'InReview', 'ReviewsOut', 'ReplySent', 'RevisionAsked',
                        'RevisionSent', 'Accepted', 'Rejected', 'Withdrawn'))
 WHERE d.what = 'DueAt' AND a.what IN ('ReviewsOut', 'RevisionAsked', 'Accepted');

-- Details are local times: "2027-01-05 04:00".
UPDATE submission_events SET due_at = CAST(strftime('%s', detail, 'utc') AS INTEGER) * 1000
 WHERE what IN ('DueAt', 'ReviewsOut', 'RevisionAsked', 'Accepted') AND detail <> '';

-- Before that: the change before, else what the step said at first. Where
-- that is not known any more, deleting the change leaves the deadline.
UPDATE submission_events AS e SET due_was = (
    SELECT CASE
        WHEN p.id IS NOT NULL THEN p.due_at
        WHEN w.first <> (SELECT l.detail FROM submission_events l WHERE l.id =
                (SELECT max(change) FROM asking WHERE step = w.step))
            THEN CAST(strftime('%s', nullif(w.first, ''), 'utc') AS INTEGER) * 1000
        ELSE e.due_at END
      FROM asking w LEFT JOIN submission_events p ON p.id =
           (SELECT max(change) FROM asking WHERE step = w.step AND change < e.id)
     WHERE w.change = e.id)
 WHERE what = 'DueAt';

-- A deadline corrected before the step that asked was corrected with it.
UPDATE submission_events AS e
   SET (detail, due_at) = (SELECT l.detail, l.due_at FROM submission_events l
         WHERE l.id = (SELECT max(change) FROM asking WHERE step = e.id))
 WHERE id IN (SELECT step FROM asking);

-- The authors could reply where there was a deadline, where they did, and
-- where they still have to.
UPDATE submission_events AS e SET reply =
    detail <> ''
    OR id IN (SELECT step FROM asking)
    OR 'ReplySent' = (SELECT n.what FROM submission_events n
          WHERE n.submission_id = e.submission_id AND n.id > e.id
            AND n.what NOT IN ('NoChange', 'Coauthor', 'WroteToEditor', 'DueAt', 'ScoreChanged')
          ORDER BY n.id LIMIT 1)
    OR (EXISTS (SELECT 1 FROM submissions s WHERE s.id = e.submission_id AND s.needs = 'Reply')
        AND id = (SELECT max(id) FROM submission_events
                   WHERE submission_id = e.submission_id AND what = 'ReviewsOut'))
 WHERE what = 'ReviewsOut';

UPDATE submission_events AS e SET dated = 0
 WHERE what NOT IN ('Submitted', 'RevisionSent') AND what =
    (SELECT p.what FROM submission_events p
      WHERE p.submission_id = e.submission_id AND p.id < e.id
        AND p.what NOT IN ('NoChange', 'Coauthor', 'WroteToEditor', 'DueAt', 'ScoreChanged',
                           'FinalSent', 'LetRest')
      ORDER BY p.id DESC LIMIT 1);

-- About when: noon of its day. A round began before its first review.
UPDATE submission_events SET noted_at =
    CAST(strftime('%s', date || ' 12:00', 'utc') AS INTEGER) * 1000;
UPDATE submission_events AS e SET noted_at = coalesce(
        (SELECT CAST(min(r.sort_order) AS INTEGER) FROM submission_reviews r
          WHERE r.submission_id = e.submission_id
            AND r.round >= CAST(substr(e.detail, 2) AS INTEGER)), noted_at)
 WHERE what = 'RevisionSent' AND detail LIKE 'R_%';

-- The user's own steps are followed by a look in a month.
UPDATE submission_events SET look_on = date(date, '+1 month')
 WHERE what IN ('Submitted', 'ReplySent', 'RevisionSent', 'WroteToEditor');
UPDATE submission_events AS e SET (noted_at, look_on) =
        (SELECT s.noted_at, s.look_on FROM submissions s WHERE s.id = e.submission_id)
 WHERE what NOT IN ('Coauthor', 'DueAt', 'ScoreChanged', 'RevisionSent')
   AND id = (SELECT max(id) FROM submission_events
              WHERE submission_id = e.submission_id
                AND what NOT IN ('Coauthor', 'DueAt', 'ScoreChanged'));
UPDATE submission_events AS e SET look_on =
        (SELECT s.look_on FROM submissions s WHERE s.id = e.submission_id)
 WHERE what = 'RevisionSent'
   AND id = (SELECT max(id) FROM submission_events
              WHERE submission_id = e.submission_id
                AND what NOT IN ('Coauthor', 'DueAt', 'ScoreChanged'));

-- The reply's task was ended by the step noted on the day it was done.
UPDATE submission_events SET ended = '{"finished":true,"points":[]}'
 WHERE id IN (
    SELECT min(e.id) FROM submissions s JOIN tasks t ON t.id = s.task_id
      JOIN submission_events e ON e.submission_id = s.id
     WHERE t.done_at IS NOT NULL AND e.date = date(t.done_at, 'localtime')
       AND e.what NOT IN ('Submitted', 'NoChange', 'Coauthor', 'WroteToEditor', 'DueAt',
                          'ScoreChanged', 'RevisionAsked')
     GROUP BY s.id);

DROP TABLE asking;
