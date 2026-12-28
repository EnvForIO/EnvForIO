-- Calendars from an imported .ics file, what an event says besides its title
-- and place, time taken by meetings, and tasks made from events.

-- A calendar from a file has its name here (NULL: a subscription, or before
-- 0031) and the file's events in `source`, as the file itself may be gone.
-- Its `url` is 'file:' and a random number, as the column must be unique.
ALTER TABLE calendars ADD COLUMN file_name TEXT;
ALTER TABLE calendars ADD COLUMN source TEXT;
ALTER TABLE calendars ADD COLUMN read_on TEXT; -- the day its dates were last worked out
-- Its events take their time off the day's available time.
ALTER TABLE calendars ADD COLUMN is_busy INTEGER NOT NULL DEFAULT 0;

-- What is the same on every date of an event, once per event.
CREATE TABLE calendar_details (
    id          INTEGER PRIMARY KEY,
    calendar_id INTEGER NOT NULL REFERENCES calendars (id) ON DELETE CASCADE,
    description TEXT    NOT NULL DEFAULT '',
    organizer   TEXT    NOT NULL DEFAULT '',
    meeting     TEXT,                       -- where to join online
    page        TEXT,                       -- the event's web page
    zone        TEXT                        -- it was written in, 'Europe/London' or '+08:00'
);
CREATE INDEX calendar_details_calendar ON calendar_details (calendar_id);

ALTER TABLE calendar_events ADD COLUMN details_id INTEGER
    REFERENCES calendar_details (id) ON DELETE CASCADE;
ALTER TABLE calendar_events ADD COLUMN key TEXT NOT NULL DEFAULT ''; -- the same date in a newer file
ALTER TABLE calendar_events ADD COLUMN is_free INTEGER NOT NULL DEFAULT 0; -- "Show as: free"
CREATE INDEX calendar_events_calendar ON calendar_events (calendar_id);
CREATE INDEX calendar_events_details ON calendar_events (details_id);

-- The event (calendar_events.key) a task was made from.
ALTER TABLE tasks ADD COLUMN event_key TEXT;
CREATE INDEX tasks_event_key ON tasks (event_key) WHERE event_key IS NOT NULL;
