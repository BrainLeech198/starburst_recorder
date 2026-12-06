ALTER TABLE cloud_accounts RENAME COLUMN phone_key TO identity_key;
ALTER TABLE cloud_accounts ADD COLUMN identity_type TEXT NOT NULL DEFAULT 'phone'
  CHECK (identity_type IN ('email', 'phone'));

ALTER TABLE otp_challenges RENAME COLUMN phone_key TO identity_key;
ALTER TABLE otp_challenges ADD COLUMN identity_type TEXT NOT NULL DEFAULT 'phone'
  CHECK (identity_type IN ('email', 'phone'));
ALTER TABLE otp_challenges ADD COLUMN purpose TEXT NOT NULL DEFAULT 'login'
  CHECK (purpose IN ('login', 'link'));
ALTER TABLE otp_challenges ADD COLUMN target_account_id TEXT;

DROP TRIGGER IF EXISTS otp_challenges_rate_limit_before_insert;
DROP INDEX IF EXISTS otp_challenges_phone_created_idx;
DROP INDEX IF EXISTS otp_challenges_one_active_phone_idx;

CREATE TABLE IF NOT EXISTS cloud_account_identities (
  account_id TEXT NOT NULL REFERENCES cloud_accounts(id) ON DELETE CASCADE,
  identity_type TEXT NOT NULL CHECK (identity_type IN ('email', 'phone')),
  identity_key TEXT NOT NULL CHECK (length(identity_key) = 64),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, identity_type, identity_key),
  UNIQUE (identity_type, identity_key),
  UNIQUE (account_id, identity_type)
);

INSERT INTO cloud_account_identities (account_id, identity_type, identity_key, created_at)
SELECT id, identity_type, identity_key, created_at FROM cloud_accounts;

CREATE INDEX IF NOT EXISTS otp_challenges_identity_created_idx
ON otp_challenges (identity_type, identity_key, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS otp_challenges_one_active_identity_idx
ON otp_challenges (identity_type, identity_key) WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS cloud_account_identities_account_idx
ON cloud_account_identities (account_id, created_at);

CREATE TRIGGER IF NOT EXISTS otp_challenges_rate_limit_before_insert
BEFORE INSERT ON otp_challenges
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM otp_challenges
    WHERE identity_type = NEW.identity_type
      AND identity_key = NEW.identity_key
      AND created_at > NEW.created_at - 60000
  ) THEN RAISE(ABORT, 'otp_identity_resend_limited') END;

  SELECT CASE WHEN (
    SELECT COUNT(*) FROM otp_challenges
    WHERE identity_type = NEW.identity_type
      AND identity_key = NEW.identity_key
      AND created_at >= NEW.created_at - 3600000
  ) >= 5 THEN RAISE(ABORT, 'otp_identity_rate_limited') END;

  SELECT CASE WHEN (
    SELECT COUNT(*) FROM otp_challenges
    WHERE request_ip_key = NEW.request_ip_key
      AND created_at >= NEW.created_at - 3600000
  ) >= 20 THEN RAISE(ABORT, 'otp_ip_rate_limited') END;
END;
