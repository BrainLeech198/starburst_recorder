ALTER TABLE snapshot_uploads ADD COLUMN replaced_at INTEGER;
ALTER TABLE snapshot_uploads ADD COLUMN trash_until INTEGER;
ALTER TABLE snapshot_uploads ADD COLUMN purged_at INTEGER;

CREATE TABLE snapshot_recovery_slots (
  account_id TEXT NOT NULL REFERENCES cloud_accounts(id) ON DELETE CASCADE,
  slot TEXT NOT NULL CHECK (slot IN (
    'instant',
    'manual',
    'scheduled-today-00',
    'scheduled-today-12',
    'scheduled-yesterday-12',
    'scheduled-two-days-12',
    'scheduled-three-days-12'
  )),
  snapshot_id TEXT NOT NULL UNIQUE REFERENCES snapshot_uploads(id),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, slot)
);

-- Keep the newest existing snapshot for each slot active when upgrading a local pilot.
INSERT INTO snapshot_recovery_slots (account_id, slot, snapshot_id, updated_at)
SELECT account_id, slot, id, completed_at
FROM (
  SELECT account_id, slot, id, completed_at,
         ROW_NUMBER() OVER (PARTITION BY account_id, slot ORDER BY completed_at DESC, id DESC) AS slot_rank
  FROM snapshot_uploads
  WHERE status = 'completed'
)
WHERE slot_rank = 1;

UPDATE snapshot_uploads
SET replaced_at = completed_at, trash_until = completed_at + 2592000000
WHERE status = 'completed'
  AND id NOT IN (SELECT snapshot_id FROM snapshot_recovery_slots);

CREATE TRIGGER snapshot_upload_rotate_recovery_slot
AFTER UPDATE OF status ON snapshot_uploads
WHEN OLD.status != 'completed' AND NEW.status = 'completed'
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

CREATE TRIGGER snapshot_upload_purge_storage_guard
BEFORE UPDATE OF purged_at ON snapshot_uploads
WHEN OLD.purged_at IS NULL AND NEW.purged_at IS NOT NULL
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM account_storage_usage
    WHERE singleton = 1 AND stored_bytes >= OLD.expected_bytes
  ) THEN RAISE(ABORT, 'QUOTA_STORAGE_STATE_INVALID') END;
END;

CREATE TRIGGER snapshot_upload_release_purged_storage
AFTER UPDATE OF purged_at ON snapshot_uploads
WHEN OLD.purged_at IS NULL AND NEW.purged_at IS NOT NULL
BEGIN
  UPDATE account_storage_usage
  SET stored_bytes = stored_bytes - OLD.expected_bytes
  WHERE singleton = 1;
END;
