-- Separate transaction: installing the bridge must not hold an INSERT-blocking
-- usage_logs DDL lock while this historical scan runs. Ordinary traffic continues.
-- This is a retained-history baseline, NOT reconstruction of already deleted logs.
INSERT INTO user_consumption_entries (user_id, api_key_id, request_id, amount, consumed_at, source)
SELECT user_id, api_key_id, COALESCE(NULLIF(request_id, ''), 'retained-log:' || id::text),
       actual_cost, created_at, 'retained_usage'
FROM usage_logs WHERE actual_cost > 0
ORDER BY id
ON CONFLICT (api_key_id, request_id) DO NOTHING;

UPDATE user_consumption_state SET
    history_from = COALESCE(history_from, (SELECT MIN(created_at) FROM usage_logs), started_at),
    backfilled_at = COALESCE(backfilled_at, NOW())
WHERE id = 1;
