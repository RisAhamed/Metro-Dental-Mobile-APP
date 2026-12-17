-- Unified database migration ledger.
-- The ledger is deliberately independent of Neon branch history.
CREATE TABLE IF NOT EXISTS schema_migrations (
  version    VARCHAR(100) PRIMARY KEY,
  name       VARCHAR(200) NOT NULL,
  checksum   VARCHAR(128) NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
