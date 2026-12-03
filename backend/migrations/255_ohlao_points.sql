-- A single points ledger. USD balances and lifetime consumption remain separate.
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
CREATE TABLE IF NOT EXISTS user_points_accounts (
    id VARCHAR(80) PRIMARY KEY,
    user_id BIGINT UNIQUE REFERENCES users(id),
    merged_into VARCHAR(80) REFERENCES user_points_accounts(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS user_points_identities (
    transport VARCHAR(40) NOT NULL,
    instance VARCHAR(200) NOT NULL,
    subject VARCHAR(128) NOT NULL,
    account_id VARCHAR(80) NOT NULL REFERENCES user_points_accounts(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY(transport,instance,subject)
);
CREATE INDEX IF NOT EXISTS user_points_identities_account_idx ON user_points_identities(account_id);
CREATE TABLE IF NOT EXISTS user_points_entries (
    id VARCHAR(80) PRIMARY KEY,
    account_id VARCHAR(80) NOT NULL REFERENCES user_points_accounts(id),
    type VARCHAR(40) NOT NULL,
    points BIGINT NOT NULL CHECK (points BETWEEN -9007199254740991 AND 9007199254740991),
    reference_key VARCHAR(200) NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    origin_identity JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS user_points_entries_account_idx ON user_points_entries(account_id,created_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS user_points_checkins (
    account_id VARCHAR(80) NOT NULL REFERENCES user_points_accounts(id),
    day DATE NOT NULL,
    PRIMARY KEY(account_id,day)
);
CREATE TABLE IF NOT EXISTS user_points_binding_codes (
    code_hash CHAR(64) PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_by JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS user_points_binding_codes_user_idx ON user_points_binding_codes(user_id);
CREATE TABLE IF NOT EXISTS user_points_binding_events (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    action VARCHAR(20) NOT NULL,
    identity JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Migrated/new write owner is controlled operationally. No runtime fallback to
-- an external service is allowed once the native ledger serves traffic.
CREATE TABLE IF NOT EXISTS user_points_orders (
 id VARCHAR(80) PRIMARY KEY,
 account_id VARCHAR(80) NOT NULL REFERENCES user_points_accounts(id),
 source VARCHAR(80) NOT NULL,
 external_ref VARCHAR(160) NOT NULL,
 kind VARCHAR(20) NOT NULL CHECK(kind IN ('redemption','lottery')),
 points BIGINT NOT NULL CHECK(points BETWEEN 1 AND 1000000000),
 status VARCHAR(20) NOT NULL CHECK(status IN ('reserved','committed','refunded')),
 note TEXT NOT NULL,
 resolution_note TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(source,external_ref)
);
CREATE INDEX IF NOT EXISTS user_points_orders_account_idx ON user_points_orders(account_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS user_points_migrations (
 id VARCHAR(80) PRIMARY KEY,
 snapshot_sha256 CHAR(64) NOT NULL,
 counts JSONB NOT NULL,
 legacy_evidence JSONB NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
