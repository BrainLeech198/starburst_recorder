-- Keep the ceiling in sync with EMAIL_OTP_MAX_PER_BEIJING_DAY in auth.js.
CREATE TABLE IF NOT EXISTS email_otp_daily_quota (
  day_key TEXT PRIMARY KEY CHECK (day_key GLOB '????-??-??'),
  reserved_count INTEGER NOT NULL CHECK (reserved_count BETWEEN 1 AND 50)
);
