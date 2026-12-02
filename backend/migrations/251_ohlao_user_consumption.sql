-- Durable money facts, independent of usage_logs retention and API-key deletion.
CREATE TABLE IF NOT EXISTS user_consumption_entries (
    api_key_id BIGINT NOT NULL,
    request_id VARCHAR(255) NOT NULL,
    user_id BIGINT NOT NULL,
    amount NUMERIC(24,8) NOT NULL CHECK (amount >= 0),
    consumed_at TIMESTAMPTZ NOT NULL,
    source VARCHAR(32) NOT NULL CHECK (source IN ('billing', 'retained_usage')),
    PRIMARY KEY (api_key_id, request_id)
);
CREATE TABLE IF NOT EXISTS user_consumption_totals (
    user_id BIGINT PRIMARY KEY,
    amount NUMERIC(24,8) NOT NULL DEFAULT 0,
    first_consumed_at TIMESTAMPTZ,
    last_consumed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS user_consumption_state (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    history_from TIMESTAMPTZ,
    backfilled_at TIMESTAMPTZ
);
INSERT INTO user_consumption_state (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION ohlao_sum_consumption_entries() RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO user_consumption_totals (user_id, amount, first_consumed_at, last_consumed_at)
    SELECT user_id, SUM(amount), MIN(consumed_at), MAX(consumed_at)
    FROM new_consumption_entries WHERE amount > 0 GROUP BY user_id ORDER BY user_id
    ON CONFLICT (user_id) DO UPDATE SET
        amount = user_consumption_totals.amount + EXCLUDED.amount,
        first_consumed_at = LEAST(user_consumption_totals.first_consumed_at, EXCLUDED.first_consumed_at),
        last_consumed_at = GREATEST(user_consumption_totals.last_consumed_at, EXCLUDED.last_consumed_at);
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS ohlao_consumption_sum ON user_consumption_entries;
CREATE TRIGGER ohlao_consumption_sum AFTER INSERT ON user_consumption_entries
REFERENCING NEW TABLE AS new_consumption_entries FOR EACH STATEMENT
EXECUTE FUNCTION ohlao_sum_consumption_entries();

CREATE OR REPLACE FUNCTION ohlao_record_consumption(
    p_user BIGINT, p_key BIGINT, p_request TEXT, p_amount NUMERIC,
    p_at TIMESTAMPTZ, p_source TEXT
) RETURNS VOID AS $$
    INSERT INTO user_consumption_entries (user_id, api_key_id, request_id, amount, consumed_at, source)
    VALUES (p_user, p_key, p_request, p_amount, p_at, p_source)
    ON CONFLICT (api_key_id, request_id) DO NOTHING;
$$ LANGUAGE SQL;

-- Bridge in-flight requests from the previous binary during a rolling upgrade.
-- A committed billing claim is required; new binaries already wrote the entry
-- atomically (including a zero marker for simple mode), so this becomes a no-op.
CREATE OR REPLACE FUNCTION ohlao_capture_retained_consumption() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.actual_cost > 0 AND NEW.request_id IS NOT NULL AND
       NOT EXISTS (SELECT 1 FROM user_consumption_entries
                   WHERE api_key_id = NEW.api_key_id AND request_id = NEW.request_id) AND
       (EXISTS (SELECT 1 FROM usage_billing_dedup
                WHERE api_key_id = NEW.api_key_id AND request_id = NEW.request_id) OR
        EXISTS (SELECT 1 FROM usage_billing_dedup_archive
                WHERE api_key_id = NEW.api_key_id AND request_id = NEW.request_id)) THEN
        PERFORM ohlao_record_consumption(NEW.user_id, NEW.api_key_id, NEW.request_id,
                                        NEW.actual_cost, NEW.created_at, 'retained_usage');
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS ohlao_consumption_bridge ON usage_logs;
CREATE TRIGGER ohlao_consumption_bridge AFTER INSERT ON usage_logs
FOR EACH ROW EXECUTE FUNCTION ohlao_capture_retained_consumption();
