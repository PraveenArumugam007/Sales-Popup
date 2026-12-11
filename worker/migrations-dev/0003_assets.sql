-- Images a merchant uploaded. An image is created only after its bytes were verified.

CREATE TABLE assets (
  id           TEXT PRIMARY KEY,
  store_id     TEXT NOT NULL REFERENCES store_settings (store_id),
  object_key   TEXT NOT NULL UNIQUE,
  filename     TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size         INTEGER NOT NULL,
  width        INTEGER,
  height       INTEGER,
  sha256       TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  deleted_at   TEXT,
  purged       INTEGER NOT NULL DEFAULT 0 CHECK (purged IN (0, 1))
);
CREATE UNIQUE INDEX assets_store_content ON assets (store_id, sha256) WHERE deleted_at IS NULL;
CREATE INDEX assets_unpurged ON assets (deleted_at) WHERE deleted_at IS NOT NULL AND purged = 0;

-- One upload in progress. A presigned URL can only write pending_key, never the key of an image.
CREATE TABLE uploads (
  id             TEXT PRIMARY KEY,
  store_id       TEXT NOT NULL REFERENCES store_settings (store_id),
  status         TEXT NOT NULL CHECK (status IN ('pending', 'verifying', 'stored', 'failed')),
  filename       TEXT NOT NULL,
  content_type   TEXT NOT NULL,
  size           INTEGER NOT NULL,
  pending_key    TEXT NOT NULL UNIQUE,
  asset_id       TEXT REFERENCES assets (id),
  failure        TEXT,
  url_expires_at TEXT NOT NULL,
  claimed_at     TEXT,
  created_at     TEXT NOT NULL,
  cleaned        INTEGER NOT NULL DEFAULT 0 CHECK (cleaned IN (0, 1))
);
CREATE INDEX uploads_open ON uploads (store_id, status);
CREATE INDEX uploads_uncleaned ON uploads (url_expires_at) WHERE cleaned = 0;
