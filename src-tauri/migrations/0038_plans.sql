-- 0038: where a paper goes next is a step of its own (2026-12-29), which knows
-- the project it made. Until then it was a "LetRest" with the venue's name.
-- NULL: the project was deleted, so the paper has no plan any more.

ALTER TABLE submission_events ADD COLUMN project_id INTEGER REFERENCES projects (id) ON DELETE SET NULL;
UPDATE submission_events SET what = 'Planned' WHERE what = 'LetRest' AND detail <> '';

-- Of a paper's last plan it is the project that its idea is in.
UPDATE submission_events AS e SET project_id = (
    SELECT p.id FROM submissions s JOIN ideas i ON i.id = s.idea_id
      JOIN projects p ON p.id = i.project_id AND p.deadline > s.stage_since
     WHERE s.id = e.submission_id)
 WHERE what = 'Planned' AND id = (SELECT max(id) FROM submission_events
                                   WHERE submission_id = e.submission_id AND what = 'Planned');

-- A plan hides that the user has to choose, for as long as there is one. One
-- who let the paper rest after it has chosen.
UPDATE submissions AS s SET needs = 'ChooseNext'
 WHERE outcome = 'Rejected' AND needs IS NULL AND 'Planned' =
    (SELECT what FROM submission_events WHERE submission_id = s.id
        AND what IN ('Planned', 'LetRest', 'Rejected') ORDER BY id DESC LIMIT 1);
