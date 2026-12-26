-- ============================================================
-- MIGRATION: CLIENT PORTAL AUTHENTICATION & OTP
-- ============================================================

CREATE TABLE IF NOT EXISTS borrower_otps (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  mobile      VARCHAR(20) NOT NULL,
  code        VARCHAR(6) NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_borrower_otps_mobile ON borrower_otps(mobile);
