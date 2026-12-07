ALTER TABLE snapshot_uploads ADD COLUMN purging_at INTEGER;
ALTER TABLE cloud_change_batches ADD COLUMN purging_at INTEGER;

-- A recovery point is a lightweight reference to one complete ZIP baseline and
-- a contiguous revision interval of change ZIPs. It never stores user records.
CREATE TABLE cloud_recovery_points (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES cloud_accounts(id) ON DELETE CASCADE,
  point_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('instant', 'scheduled')),
  scheduled_at INTEGER,
  baseline_snapshot_id TEXT NOT NULL REFERENCES snapshot_uploads(id),
  source_epoch INTEGER NOT NULL CHECK (source_epoch > 0),
  base_revision INTEGER NOT NULL CHECK (base_revision >= 0),
  target_revision INTEGER NOT NULL CHECK (target_revision >= base_revision),
  captured_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (account_id, point_key),
  CHECK (
    (kind = 'instant' AND point_key = 'instant' AND scheduled_at IS NULL) OR
    (kind = 'scheduled' AND scheduled_at IS NOT NULL AND point_key = 'scheduled:' || scheduled_at)
  )
);

CREATE INDEX cloud_recovery_points_baseline_idx
ON cloud_recovery_points (account_id, baseline_snapshot_id);

CREATE INDEX cloud_recovery_points_revision_idx
ON cloud_recovery_points (account_id, source_epoch, base_revision, target_revision);

CREATE TRIGGER snapshot_upload_set_instant_recovery_point
AFTER UPDATE OF status ON snapshot_uploads
WHEN OLD.status != 'completed' AND NEW.status = 'completed' AND NEW.archive_kind = 'snapshot'
BEGIN
  INSERT INTO cloud_recovery_points (
    id, account_id, point_key, kind, scheduled_at, baseline_snapshot_id,
    source_epoch, base_revision, target_revision, captured_at, created_at
  ) VALUES (
    NEW.id, NEW.account_id, 'instant', 'instant', NULL, NEW.id,
    NEW.source_epoch, NEW.base_revision + 1, NEW.base_revision + 1,
    NEW.completed_at, NEW.completed_at
  )
  ON CONFLICT (account_id, point_key) DO UPDATE SET
    id = excluded.id,
    baseline_snapshot_id = excluded.baseline_snapshot_id,
    source_epoch = excluded.source_epoch,
    base_revision = excluded.base_revision,
    target_revision = excluded.target_revision,
    captured_at = excluded.captured_at,
    created_at = excluded.created_at;
END;

CREATE TRIGGER snapshot_upload_advance_instant_recovery_point
AFTER UPDATE OF status ON snapshot_uploads
WHEN OLD.status != 'completed' AND NEW.status = 'completed' AND NEW.archive_kind = 'changes'
BEGIN
  UPDATE cloud_recovery_points
  SET target_revision = NEW.base_revision + 1,
      captured_at = NEW.completed_at,
      created_at = NEW.completed_at
  WHERE account_id = NEW.account_id
    AND point_key = 'instant'
    AND source_epoch = NEW.source_epoch
    AND target_revision = NEW.base_revision;
END;
