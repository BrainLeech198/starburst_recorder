PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS cloud_accounts (
  id TEXT PRIMARY KEY,
  phone_key TEXT NOT NULL UNIQUE CHECK (length(phone_key) = 64),
  created_at INTEGER NOT NULL,
  last_authenticated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS otp_challenges (
  id TEXT PRIMARY KEY,
  phone_key TEXT NOT NULL CHECK (length(phone_key) = 64),
  code_digest TEXT NOT NULL CHECK (length(code_digest) = 64),
  request_ip_key TEXT NOT NULL CHECK (length(request_ip_key) = 64),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
  consumed_at INTEGER
);

CREATE INDEX IF NOT EXISTS otp_challenges_phone_created_idx
ON otp_challenges (phone_key, created_at DESC);

CREATE INDEX IF NOT EXISTS otp_challenges_ip_created_idx
ON otp_challenges (request_ip_key, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS otp_challenges_one_active_phone_idx
ON otp_challenges (phone_key) WHERE consumed_at IS NULL;

-- Enforce limits inside the same write transaction as challenge creation so
-- concurrent requests cannot race past the application-side pre-checks.
CREATE TRIGGER IF NOT EXISTS otp_challenges_rate_limit_before_insert
BEFORE INSERT ON otp_challenges
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM otp_challenges
    WHERE phone_key = NEW.phone_key
      AND created_at > NEW.created_at - 60000
  ) THEN RAISE(ABORT, 'otp_phone_resend_limited') END;

  SELECT CASE WHEN (
    SELECT COUNT(*) FROM otp_challenges
    WHERE phone_key = NEW.phone_key
      AND created_at >= NEW.created_at - 3600000
  ) >= 5 THEN RAISE(ABORT, 'otp_phone_rate_limited') END;

  SELECT CASE WHEN (
    SELECT COUNT(*) FROM otp_challenges
    WHERE request_ip_key = NEW.request_ip_key
      AND created_at >= NEW.created_at - 3600000
  ) >= 20 THEN RAISE(ABORT, 'otp_ip_rate_limited') END;
END;

CREATE TABLE IF NOT EXISTS cloud_devices (
  account_id TEXT NOT NULL REFERENCES cloud_accounts(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('web', 'android', 'desktop', 'unknown')),
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER,
  PRIMARY KEY (account_id, device_id)
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  FOREIGN KEY (account_id, device_id)
    REFERENCES cloud_devices (account_id, device_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS auth_sessions_account_device_idx
ON auth_sessions (account_id, device_id, expires_at);

CREATE INDEX IF NOT EXISTS auth_sessions_expiry_idx
ON auth_sessions (expires_at, revoked_at);
