package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/lib/pq"
)

type AccountRecentRequest struct {
	ID         string    `json:"id"`
	RequestID  string    `json:"request_id"`
	Outcome    string    `json:"outcome"`
	Model      string    `json:"model"`
	StatusCode *int      `json:"status_code"`
	DurationMs *int64    `json:"duration_ms"`
	Reason     string    `json:"reason"`
	CreatedAt  time.Time `json:"created_at"`
}
type AccountRecentRequests struct {
	Items       map[int64][]AccountRecentRequest `json:"items"`
	ObservedAt  time.Time                        `json:"observed_at"`
	WindowStart time.Time                        `json:"window_start"`
	Coverage    string                           `json:"coverage"`
}

// Only the requested page of accounts is read. Each indexed lateral lookup is
// bounded. A final error supersedes a partial bill, recovered attempts are not
// failures, and an unlinked WS bill is unknown rather than a synthetic success.
const accountRecentRequestsSQL = `
SELECT a.id, COALESCE(recent.items, '[]'::jsonb)
FROM accounts a
LEFT JOIN LATERAL (
 WITH u AS MATERIALIZED (
  SELECT id, api_key_id, request_id, model, duration_ms, created_at,
   COALESCE(openai_ws_mode,false) OR COALESCE(request_type,0)=3 AS ws,
   COALESCE(NULLIF(BTRIM(request_id),''),'usage:' || id::text) AS request_key
  FROM usage_logs
  WHERE account_id=a.id AND created_at >= $2
  ORDER BY created_at DESC,id DESC LIMIT 100
 ), e AS MATERIALIZED (
  SELECT id, api_key_id, request_id, model, duration_ms, created_at, status_code,
   CASE WHEN NULLIF(BTRIM(client_request_id),'') IS NOT NULL THEN 'client:' || BTRIM(client_request_id)
        WHEN NULLIF(BTRIM(request_id),'') IS NOT NULL THEN 'local:' || BTRIM(request_id)
        ELSE 'error:' || id::text END AS request_key,
   CASE WHEN COALESCE(error_type,'') IN ('client_disconnect','request_cancelled','context_canceled') THEN 'unknown' ELSE 'error' END AS outcome,
   COALESCE(error_type,'') AS reason
  FROM ops_error_logs
  WHERE account_id=a.id AND created_at >= $2
   AND NOT COALESCE(is_business_limited,false) AND NOT COALESCE(is_count_tokens,false)
   AND status_code >= 400
  ORDER BY created_at DESC,id DESC LIMIT 100
 ), candidates AS (
  SELECT 'usage:' || u.id::text AS id,u.api_key_id,u.request_key,COALESCE(u.request_id,'') AS request_id,
   CASE WHEN u.ws THEN 'unknown' ELSE 'success' END AS outcome,COALESCE(u.model,'') AS model,
   NULL::integer AS status_code,u.duration_ms,u.created_at,CASE WHEN u.ws THEN 'ws_outcome_unlinked' ELSE '' END AS reason
  FROM u WHERE NOT EXISTS (
   SELECT 1 FROM e WHERE e.api_key_id IS NOT DISTINCT FROM u.api_key_id
    AND (e.request_key=u.request_key OR e.request_id=u.request_id)
  )
  UNION ALL
  SELECT 'error:' || e.id::text,e.api_key_id,e.request_key,COALESCE(e.request_id,''),e.outcome,COALESCE(e.model,''),e.status_code,e.duration_ms,e.created_at,e.reason FROM e
 ), unique_requests AS (
  SELECT DISTINCT ON (api_key_id,request_key) * FROM candidates
  ORDER BY api_key_id,request_key,created_at DESC,id DESC
 ), last_ten AS (
  SELECT * FROM unique_requests ORDER BY created_at DESC,id DESC LIMIT 10
 )
 SELECT jsonb_agg(jsonb_build_object('id',id,'request_id',request_id,'outcome',outcome,'model',model,
  'status_code',status_code,'duration_ms',duration_ms,'reason',reason,'created_at',created_at)
  ORDER BY created_at ASC,id ASC) AS items FROM last_ten
) recent ON true
WHERE a.id=ANY($1) AND a.deleted_at IS NULL
ORDER BY a.id`

func (s *AccountHealthService) RecentRequests(ctx context.Context, ids []int64) (*AccountRecentRequests, error) {
	if s == nil || s.db == nil {
		return nil, errors.New("account request history unavailable")
	}
	if len(ids) == 0 || len(ids) > 100 {
		return nil, fmt.Errorf("expected 1 to 100 account IDs")
	}
	for _, id := range ids {
		if id <= 0 {
			return nil, fmt.Errorf("invalid account ID")
		}
	}
	now := time.Now()
	coverage := s.telemetryObservationReason(ctx, s.currentSettings(), now)
	s.mu.RLock()
	since := s.telemetrySince
	s.mu.RUnlock()
	result := &AccountRecentRequests{Items: make(map[int64][]AccountRecentRequest), ObservedAt: now, WindowStart: now.Add(-24 * time.Hour), Coverage: coverage}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	rows, err := s.db.QueryContext(ctx, accountRecentRequestsSQL, pq.Array(ids), result.WindowStart)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id int64
		var raw []byte
		if err := rows.Scan(&id, &raw); err != nil {
			return nil, err
		}
		items := make([]AccountRecentRequest, 0)
		if err := json.Unmarshal(raw, &items); err != nil {
			return nil, err
		}
		for i := range items {
			if items[i].Outcome == "success" && (coverage != "" || items[i].CreatedAt.Before(since)) {
				items[i].Outcome = "unknown"
				items[i].Reason = "telemetry_incomplete"
			}
		}
		result.Items[id] = items
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return result, nil
}
