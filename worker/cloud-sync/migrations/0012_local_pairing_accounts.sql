ALTER TABLE cloud_accounts ADD COLUMN auth_source TEXT NOT NULL DEFAULT 'otp'
  CHECK (auth_source IN ('otp', 'local_pairing'));

CREATE UNIQUE INDEX IF NOT EXISTS cloud_accounts_single_local_pairing_account_idx
ON cloud_accounts (auth_source) WHERE auth_source = 'local_pairing';
