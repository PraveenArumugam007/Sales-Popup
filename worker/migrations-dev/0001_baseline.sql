-- Sales Popup plugin: baseline schema (Cloudflare D1 / SQLite). Timestamps are ISO-8601 UTC text, ids are UUID text.

CREATE TABLE store_settings (
  store_id   TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- name_key is the lower-cased name, unique per store.
CREATE TABLE forms (
  id         TEXT PRIMARY KEY,
  store_id   TEXT NOT NULL REFERENCES store_settings (store_id),
  name       TEXT NOT NULL,
  name_key   TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('newsletter', 'notification')),
  enabled    INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  version    INTEGER NOT NULL DEFAULT 1,
  definition TEXT NOT NULL CHECK (json_valid(definition)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE UNIQUE INDEX forms_store_name ON forms (store_id, name_key) WHERE deleted_at IS NULL;
CREATE INDEX forms_store_enabled ON forms (store_id, enabled) WHERE deleted_at IS NULL;

-- client_id is made by the browser, so a retry is the same submission. consent_text is the wording agreed to.
CREATE TABLE submissions (
  id           TEXT PRIMARY KEY,
  store_id     TEXT NOT NULL,
  form_id      TEXT NOT NULL REFERENCES forms (id),
  form_version INTEGER NOT NULL,
  client_id    TEXT NOT NULL,
  email        TEXT NOT NULL,
  email_key    TEXT NOT NULL,
  fields       TEXT NOT NULL CHECK (json_valid(fields)),
  consent      INTEGER NOT NULL CHECK (consent IN (0, 1)),
  consent_text TEXT NOT NULL,
  page_path    TEXT NOT NULL,
  device       TEXT NOT NULL,
  created_at   TEXT NOT NULL
);
CREATE UNIQUE INDEX submissions_client ON submissions (form_id, client_id);
CREATE INDEX submissions_form_time ON submissions (form_id, created_at);
CREATE INDEX submissions_store_email ON submissions (store_id, email_key);

-- day is YYYY-MM-DD in UTC.
CREATE TABLE form_views_daily (
  form_id  TEXT NOT NULL REFERENCES forms (id),
  store_id TEXT NOT NULL,
  day      TEXT NOT NULL,
  views    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (form_id, day)
);
CREATE INDEX form_views_store_day ON form_views_daily (store_id, day);
