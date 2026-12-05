PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS account_storage_usage (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  stored_bytes INTEGER NOT NULL DEFAULT 0 CHECK (stored_bytes >= 0),
  reserved_bytes INTEGER NOT NULL DEFAULT 0 CHECK (reserved_bytes >= 0)
);

INSERT OR IGNORE INTO account_storage_usage (singleton, stored_bytes, reserved_bytes)
VALUES (1, 0, 0);

CREATE TABLE IF NOT EXISTS monthly_r2_operations (
  month_key TEXT PRIMARY KEY,
  class_a_used INTEGER NOT NULL DEFAULT 0 CHECK (class_a_used >= 0),
  class_b_used INTEGER NOT NULL DEFAULT 0 CHECK (class_b_used >= 0),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS snapshot_uploads (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN (
    'instant',
    'manual',
    'scheduled-today-00',
    'scheduled-today-12',
    'scheduled-yesterday-12',
    'scheduled-two-days-12',
    'scheduled-three-days-12'
  )),
  object_key TEXT NOT NULL UNIQUE,
  r2_upload_id TEXT,
  expected_bytes INTEGER NOT NULL CHECK (expected_bytes > 0),
  part_size INTEGER NOT NULL CHECK (part_size > 0),
  part_count INTEGER NOT NULL CHECK (part_count > 0),
  part_hashes_json TEXT NOT NULL,
  manifest_sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('starting', 'uploading', 'finalizing', 'aborting', 'completed', 'aborted', 'failed')),
  object_etag TEXT,
  created_at INTEGER NOT NULL,
  cleanup_after INTEGER NOT NULL,
  completed_at INTEGER
);

CREATE INDEX IF NOT EXISTS snapshot_uploads_expiry_idx
ON snapshot_uploads (status, cleanup_after);

CREATE TABLE IF NOT EXISTS snapshot_upload_parts (
  upload_id TEXT NOT NULL REFERENCES snapshot_uploads(id) ON DELETE CASCADE,
  part_number INTEGER NOT NULL CHECK (part_number > 0),
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  etag TEXT,
  status TEXT NOT NULL CHECK (status IN ('uploading', 'uploaded', 'failed')),
  lock_until INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (upload_id, part_number)
);

CREATE TRIGGER IF NOT EXISTS snapshot_upload_storage_guard
BEFORE INSERT ON snapshot_uploads
WHEN (
  SELECT stored_bytes + reserved_bytes + NEW.expected_bytes
  FROM account_storage_usage WHERE singleton = 1
) > 5368709120
BEGIN
  SELECT RAISE(ABORT, 'QUOTA_STORAGE');
END;

CREATE TRIGGER IF NOT EXISTS snapshot_upload_reserve_storage
AFTER INSERT ON snapshot_uploads
BEGIN
  UPDATE account_storage_usage
  SET reserved_bytes = reserved_bytes + NEW.expected_bytes
  WHERE singleton = 1;
END;

CREATE TRIGGER IF NOT EXISTS snapshot_upload_commit_storage
AFTER UPDATE OF status ON snapshot_uploads
WHEN OLD.status IN ('starting', 'uploading', 'finalizing') AND NEW.status = 'completed'
BEGIN
  UPDATE account_storage_usage
  SET reserved_bytes = reserved_bytes - OLD.expected_bytes,
      stored_bytes = stored_bytes + OLD.expected_bytes
  WHERE singleton = 1 AND reserved_bytes >= OLD.expected_bytes;
END;

CREATE TRIGGER IF NOT EXISTS snapshot_upload_release_storage
AFTER UPDATE OF status ON snapshot_uploads
WHEN OLD.status IN ('starting', 'uploading', 'finalizing', 'aborting') AND NEW.status IN ('aborted', 'failed')
BEGIN
  UPDATE account_storage_usage
  SET reserved_bytes = reserved_bytes - OLD.expected_bytes
  WHERE singleton = 1 AND reserved_bytes >= OLD.expected_bytes;
END;
