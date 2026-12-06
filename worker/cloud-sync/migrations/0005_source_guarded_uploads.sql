ALTER TABLE snapshot_uploads ADD COLUMN source_epoch INTEGER NOT NULL DEFAULT 1 CHECK (source_epoch > 0);
ALTER TABLE snapshot_uploads ADD COLUMN base_revision INTEGER NOT NULL DEFAULT 0 CHECK (base_revision >= 0);
ALTER TABLE snapshot_uploads ADD COLUMN committed_revision INTEGER;

CREATE TRIGGER snapshot_upload_source_guard_before_insert
BEFORE INSERT ON snapshot_uploads
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM cloud_accounts
    WHERE id = NEW.account_id
      AND primary_device_id = NEW.device_id
      AND source_epoch = NEW.source_epoch
      AND revision = NEW.base_revision
  ) THEN RAISE(ABORT, 'SOURCE_STATE_CHANGED') END;
END;

CREATE TRIGGER snapshot_upload_source_guard_before_complete
BEFORE UPDATE OF status ON snapshot_uploads
WHEN OLD.status != 'completed' AND NEW.status = 'completed'
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM cloud_accounts
    WHERE id = NEW.account_id
      AND primary_device_id = NEW.device_id
      AND source_epoch = NEW.source_epoch
      AND revision = NEW.base_revision
  ) THEN RAISE(ABORT, 'SOURCE_STATE_CHANGED') END;
END;

CREATE TRIGGER snapshot_upload_advance_revision_after_complete
AFTER UPDATE OF status ON snapshot_uploads
WHEN OLD.status != 'completed' AND NEW.status = 'completed'
BEGIN
  UPDATE cloud_accounts
  SET revision = revision + 1
  WHERE id = NEW.account_id
    AND primary_device_id = NEW.device_id
    AND source_epoch = NEW.source_epoch
    AND revision = NEW.base_revision;

  UPDATE snapshot_uploads
  SET committed_revision = NEW.base_revision + 1
  WHERE id = NEW.id;
END;
