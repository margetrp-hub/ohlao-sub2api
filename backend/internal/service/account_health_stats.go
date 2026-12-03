package service

import (
	"context"
	"encoding/json"
)

// Request keys follow resolveUsageBillingRequestID (client:/local:). Key scope
// includes account and API key: a reused client id must not mix different users.
// Final provider failures win over a partial-usage bill. Recovered attempts have
// final status <400 and are deliberately excluded. We do not interpret a manual
// ops "resolved" flag as a successful request.
// WS bills use response IDs while terminal errors use the ingress ID; until a
// durable outcome link exists, no WS bill is a proven success. WS activity marks
// the account's entire window incomplete rather than inventing an error rate.
const accountHealthWindowSQL = `
WITH usage_requests AS (
  SELECT account_id, api_key_id, COALESCE(NULLIF(BTRIM(request_id), ''), 'usage:' || id::text) AS request_id,
         AVG(duration_ms) AS avg_ms
  FROM usage_logs
  WHERE created_at >= NOW() - make_interval(mins => $1)
    AND account_id > 0
    AND NOT COALESCE(openai_ws_mode, FALSE) AND COALESCE(request_type, 0) <> 3
  GROUP BY account_id, api_key_id, COALESCE(NULLIF(BTRIM(request_id), ''), 'usage:' || id::text)
), failures AS (
  SELECT DISTINCT account_id, api_key_id,
    CASE WHEN NULLIF(BTRIM(client_request_id), '') IS NOT NULL THEN 'client:' || BTRIM(client_request_id)
         WHEN NULLIF(BTRIM(request_id), '') IS NOT NULL THEN 'local:' || BTRIM(request_id)
         ELSE 'error:' || id::text END AS request_key,
    request_id AS raw_request_id
  FROM ops_error_logs
  WHERE created_at >= NOW() - make_interval(mins => $1)
    AND account_id > 0
    AND NOT COALESCE(is_business_limited, FALSE)
    AND NOT COALESCE(is_count_tokens, FALSE)
    AND error_owner = 'provider'
    AND error_phase IN ('upstream', 'network', 'account_auth')
    AND (status_code >= 500 OR status_code IN (401, 403, 429))
    AND COALESCE(error_type, '') NOT IN ('client_disconnect', 'request_cancelled', 'context_canceled', 'cyber_policy')
), failed_requests AS (
  SELECT account_id, api_key_id, request_key, MIN(raw_request_id) AS raw_request_id
  FROM failures GROUP BY account_id, api_key_id, request_key
), successes AS (
  SELECT u.* FROM usage_requests u
  WHERE NOT EXISTS (
    SELECT 1 FROM failed_requests f
    WHERE f.account_id = u.account_id AND f.api_key_id IS NOT DISTINCT FROM u.api_key_id
      AND (f.request_key = u.request_id OR f.raw_request_id = u.request_id)
  )
), success_stats AS (
  SELECT account_id, COUNT(*) AS ok_count, AVG(avg_ms) AS avg_ms
  FROM successes GROUP BY account_id
), failure_stats AS (
  SELECT account_id, COUNT(*) AS err_count
  FROM failed_requests GROUP BY account_id
), ws_activity AS (
  SELECT account_id FROM usage_logs
  WHERE created_at >= NOW() - make_interval(mins => $1) AND account_id > 0
    AND (COALESCE(openai_ws_mode, FALSE) OR request_type = 3)
  UNION ALL
  SELECT account_id FROM ops_error_logs
  WHERE created_at >= NOW() - make_interval(mins => $1) AND account_id > 0 AND request_type = 3
), ws_stats AS (
  SELECT account_id, COUNT(*) AS sample_count FROM ws_activity GROUP BY account_id
)
SELECT a.id, COALESCE(a.name, ''), COALESCE(a.platform, ''),
  COALESCE(u.ok_count, 0), u.avg_ms, COALESCE(e.err_count, 0),
  a.temp_unschedulable_until, a.temp_unschedulable_reason,
  a.status, a.schedulable, a.rate_limit_reset_at, a.overload_until,
  a.expires_at, a.auto_pause_on_expired, a.type, COALESCE(a.extra, '{}'::jsonb), COALESCE(w.sample_count, 0)
FROM accounts a
LEFT JOIN success_stats u ON u.account_id = a.id
LEFT JOIN failure_stats e ON e.account_id = a.id
LEFT JOIN ws_stats w ON w.account_id = a.id
WHERE a.deleted_at IS NULL
ORDER BY a.id`

func (s *AccountHealthService) queryWindowStats(ctx context.Context, windowMinutes int) ([]accountHealthRow, error) {
	rows, err := s.db.QueryContext(ctx, accountHealthWindowSQL, windowMinutes)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []accountHealthRow{}
	for rows.Next() {
		var r accountHealthRow
		var extra []byte
		if err := rows.Scan(&r.id, &r.name, &r.platform, &r.ok, &r.avgMs, &r.err,
			&r.until, &r.reason, &r.status, &r.schedulable, &r.rateLimit, &r.overload,
			&r.expires, &r.autoPause, &r.accountType, &extra, &r.wsSamples); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(extra, &r.extra); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
