-- Templates a merchant made. A form made from one is a copy, so changing or deleting a template never changes a form.

CREATE TABLE templates (
  id         TEXT PRIMARY KEY,
  store_id   TEXT NOT NULL REFERENCES store_settings (store_id),
  name       TEXT NOT NULL,
  name_key   TEXT NOT NULL,
  version    INTEGER NOT NULL DEFAULT 1,
  definition TEXT NOT NULL CHECK (json_valid(definition)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE UNIQUE INDEX templates_store_name ON templates (store_id, name_key) WHERE deleted_at IS NULL;
