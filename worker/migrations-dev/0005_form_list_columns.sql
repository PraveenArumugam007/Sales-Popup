-- Server-side paging of the forms list: the status tabs and the type filter work in SQL, so what they need is kept
-- in columns next to the design. Written by the repository on every insert and update (from the definition);
-- the rows that exist already are filled below.
--   category  newsletter / notification / spin (a wheel on the subscribe page) / multistep (step pages), as
--             categoryOf() in shared/src/forms/models/form.models.ts
--   start_at, end_at  trigger.startAt / endAt in UTC, as toISOString() writes them (YYYY-MM-DDTHH:MM:SS.SSSZ), so
--             they compare as text with the current time; NULL when the form has none.

ALTER TABLE forms ADD COLUMN category TEXT NOT NULL DEFAULT 'newsletter' CHECK (category IN ('newsletter', 'notification', 'spin', 'multistep'));
ALTER TABLE forms ADD COLUMN start_at TEXT;
ALTER TABLE forms ADD COLUMN end_at TEXT;

UPDATE forms SET
  category = CASE
    WHEN type = 'notification' THEN 'notification'
    WHEN EXISTS (SELECT 1 FROM json_each(definition, '$.design.subscribe') WHERE json_extract(value, '$.kind') = 'wheel') THEN 'spin'
    WHEN EXISTS (SELECT 1 FROM json_each(definition, '$.design.subscribe') WHERE json_extract(value, '$.kind') = 'step') THEN 'multistep'
    ELSE 'newsletter'
  END,
  start_at = strftime('%Y-%m-%dT%H:%M:%fZ', json_extract(definition, '$.trigger.startAt')),
  end_at = strftime('%Y-%m-%dT%H:%M:%fZ', json_extract(definition, '$.trigger.endAt'));

CREATE INDEX forms_store_category ON forms (store_id, category) WHERE deleted_at IS NULL;
