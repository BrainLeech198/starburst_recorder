ALTER TABLE snapshot_uploads
ADD COLUMN archive_kind TEXT NOT NULL DEFAULT 'snapshot'
CHECK (archive_kind IN ('snapshot', 'changes'));

CREATE TABLE cloud_change_batches (
  account_id TEXT NOT NULL REFERENCES cloud_accounts(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  upload_id TEXT NOT NULL UNIQUE REFERENCES snapshot_uploads(id),
  source_epoch INTEGER NOT NULL CHECK (source_epoch > 0),
  base_revision INTEGER NOT NULL CHECK (base_revision >= 0),
  created_at INTEGER NOT NULL,
  retired_at INTEGER,
  purged_at INTEGER,
  PRIMARY KEY (account_id, revision),
  CHECK (revision = base_revision + 1),
  CHECK (purged_at IS NULL OR retired_at IS NOT NULL)
);

CREATE INDEX cloud_change_batches_created_idx
ON cloud_change_batches (account_id, created_at DESC);

DROP TRIGGER snapshot_upload_rotate_recovery_slot;
CREATE TRIGGER snapshot_upload_rotate_recovery_slot
AFTER UPDATE OF status ON snapshot_uploads
WHEN OLD.status != 'completed' AND NEW.status = 'completed' AND NEW.archive_kind = 'snapshot'
BEGIN
  UPDATE snapshot_uploads
  SET replaced_at = NEW.completed_at,
      trash_until = NEW.completed_at + 2592000000
  WHERE id = (
    SELECT snapshot_id FROM snapshot_recovery_slots
    WHERE account_id = NEW.account_id AND slot = NEW.slot
  ) AND id != NEW.id AND replaced_at IS NULL;

  INSERT INTO snapshot_recovery_slots (account_id, slot, snapshot_id, updated_at)
  VALUES (NEW.account_id, NEW.slot, NEW.id, NEW.completed_at)
  ON CONFLICT (account_id, slot) DO UPDATE
  SET snapshot_id = excluded.snapshot_id,
      updated_at = excluded.updated_at;
END;

CREATE TRIGGER snapshot_upload_record_change_batch
AFTER UPDATE OF status ON snapshot_uploads
WHEN OLD.status != 'completed' AND NEW.status = 'completed' AND NEW.archive_kind = 'changes'
BEGIN
  INSERT INTO cloud_change_batches (
    account_id, revision, upload_id, source_epoch, base_revision, created_at
  ) VALUES (
    NEW.account_id, NEW.base_revision + 1, NEW.id,
    NEW.source_epoch, NEW.base_revision, NEW.completed_at
  );
END;

-- A completed full snapshot becomes the new recovery baseline. Older delta objects
-- are no longer needed to bring a device up to date; they can be safely purged later.
CREATE TRIGGER snapshot_upload_retire_covered_change_batches
AFTER UPDATE OF status ON snapshot_uploads
WHEN OLD.status != 'completed' AND NEW.status = 'completed' AND NEW.archive_kind = 'snapshot'
BEGIN
  UPDATE cloud_change_batches
  SET retired_at = NEW.completed_at
  WHERE account_id = NEW.account_id
    AND revision <= NEW.base_revision
    AND retired_at IS NULL;
END;
