-- Upgrades a database made by 0001_init.sql (the frozen schema) to contacts: the same change as
-- worker/migrations-dev/0006_contacts.sql, which explains it. Applied once, by `wrangler d1 migrations apply`.
--
-- It also takes a database where a part of that change already ran by hand: a `contacts` table (empty, or filled
-- from these same submissions) is kept, and a left-over `submissions_new` (a copy of the submissions, made by this
-- change) is made again. The submissions themselves are only replaced once their copy is complete.

CREATE TABLE IF NOT EXISTS contacts (
  id             TEXT PRIMARY KEY,
  store_id       TEXT NOT NULL,
  email          TEXT NOT NULL,
  email_key      TEXT NOT NULL,
  first_name     TEXT,
  last_name      TEXT,
  phone          TEXT,
  birthday       TEXT,
  email_consent  INTEGER NOT NULL DEFAULT 0 CHECK (email_consent IN (0, 1)),
  sms_consent    INTEGER NOT NULL DEFAULT 0 CHECK (sms_consent IN (0, 1)),
  zb_customer_id TEXT,
  synced_at      TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS contacts_store_email ON contacts (store_id, email_key);

CREATE INDEX IF NOT EXISTS contacts_store_updated ON contacts (store_id, updated_at);

INSERT OR IGNORE INTO contacts
  (id, store_id, email, email_key, first_name, last_name, phone, birthday, email_consent, sms_consent, created_at, updated_at)
SELECT
  lower(substr(g.h, 1, 8) || '-' || substr(g.h, 9, 4) || '-4' || substr(g.h, 14, 3) || '-a' || substr(g.h, 18, 3) || '-' || substr(g.h, 21, 12)),
  g.store_id,
  (SELECT s.email FROM submissions s WHERE s.store_id = g.store_id AND s.email_key = g.email_key ORDER BY s.created_at DESC, s.id LIMIT 1),
  g.email_key,
  (SELECT json_extract(s.fields, '$.firstName') FROM submissions s
    WHERE s.store_id = g.store_id AND s.email_key = g.email_key AND json_extract(s.fields, '$.firstName') <> '' ORDER BY s.created_at DESC, s.id LIMIT 1),
  (SELECT json_extract(s.fields, '$.lastName') FROM submissions s
    WHERE s.store_id = g.store_id AND s.email_key = g.email_key AND json_extract(s.fields, '$.lastName') <> '' ORDER BY s.created_at DESC, s.id LIMIT 1),
  (SELECT json_extract(s.fields, '$.phone') FROM submissions s
    WHERE s.store_id = g.store_id AND s.email_key = g.email_key AND json_extract(s.fields, '$.phone') <> '' ORDER BY s.created_at DESC, s.id LIMIT 1),
  (SELECT json_extract(s.fields, '$.birthday') FROM submissions s
    WHERE s.store_id = g.store_id AND s.email_key = g.email_key AND json_extract(s.fields, '$.birthday') <> '' ORDER BY s.created_at DESC, s.id LIMIT 1),
  g.email_consent,
  g.sms_consent,
  g.first_at,
  g.last_at
FROM (
  SELECT hex(randomblob(16)) AS h, store_id, email_key, MAX(consent) AS email_consent,
         MAX(COALESCE(json_extract(fields, '$.smsConsent'), '') = 'yes') AS sms_consent, MIN(created_at) AS first_at, MAX(created_at) AS last_at
    FROM submissions GROUP BY store_id, email_key
) g;

DROP TABLE IF EXISTS submissions_new;

CREATE TABLE submissions_new (
  id           TEXT PRIMARY KEY,
  store_id     TEXT NOT NULL,
  form_id      TEXT NOT NULL REFERENCES forms (id),
  form_version INTEGER NOT NULL,
  client_id    TEXT NOT NULL,
  contact_id   TEXT NOT NULL REFERENCES contacts (id),
  fields       TEXT NOT NULL CHECK (json_valid(fields)),
  consent      INTEGER NOT NULL CHECK (consent IN (0, 1)),
  consent_text TEXT NOT NULL,
  page_path    TEXT NOT NULL,
  device       TEXT NOT NULL,
  created_at   TEXT NOT NULL
);

INSERT INTO submissions_new
  (id, store_id, form_id, form_version, client_id, contact_id, fields, consent, consent_text, page_path, device, created_at)
SELECT s.id, s.store_id, s.form_id, s.form_version, s.client_id, c.id,
       json_remove(s.fields, '$.email', '$.firstName', '$.lastName', '$.phone', '$.birthday'),
       s.consent, s.consent_text, s.page_path, s.device, s.created_at
  FROM submissions s JOIN contacts c ON c.store_id = s.store_id AND c.email_key = s.email_key;

DROP TABLE submissions;

ALTER TABLE submissions_new RENAME TO submissions;

CREATE UNIQUE INDEX submissions_client ON submissions (form_id, client_id);

CREATE INDEX submissions_form_time ON submissions (form_id, created_at);

CREATE INDEX submissions_form_contact ON submissions (form_id, contact_id, created_at);

CREATE INDEX submissions_contact ON submissions (contact_id);
