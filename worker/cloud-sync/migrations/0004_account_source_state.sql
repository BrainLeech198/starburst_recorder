ALTER TABLE cloud_accounts ADD COLUMN primary_device_id TEXT;
ALTER TABLE cloud_accounts ADD COLUMN source_epoch INTEGER NOT NULL DEFAULT 1 CHECK (source_epoch > 0);
ALTER TABLE cloud_accounts ADD COLUMN revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0);

-- Existing pilot accounts keep a usable source when upgrading the local test database.
UPDATE cloud_accounts
SET primary_device_id = (
  SELECT device_id FROM cloud_devices
  WHERE cloud_devices.account_id = cloud_accounts.id AND cloud_devices.revoked_at IS NULL
  ORDER BY last_seen_at DESC, first_seen_at ASC
  LIMIT 1
)
WHERE primary_device_id IS NULL;
